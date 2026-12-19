// Room: one Durable Object per chat room. It is the single source of truth (no browser is "host" any more):
// it checks logins, keeps the chat history and the shared boards (gallery, polls, tier lists, shame, drawing)
// in SQLite, tells everybody who is online, and applies moderation.
//
// Browser -> room (JSON text frames):
//   join {name, auth, dev, owner?}            msg {text, img?, reply?, to?, sp?}     edit {id, text}     del {id}
//   typing {}                                 need {coll}                            put {coll, id?, data}
//   rm {coll, id}                             vote {id, opt}                         profile {avatar?, color?, font?}
//   mod {op, name?}   op = kick | ban | unban | promote | demote | scare | clearchat | cleardraw
// Room -> browser:
//   hello {you, roster, msgs}   roster {list}   msg {m}   edit {m}   del {id}   typing {n}   cleared {}
//   docs {coll, items}   put {coll, item}   rm {coll, id}   scare {}   err {msg}   banned {}   kicked {}   bans {list}
import { DurableObject } from "cloudflare:workers";
import { clean, newId, okImg, ownerOk, limiter } from "./util.js";

const MAX_TEXT = 2000, MAX_IMG = 700_000, MAX_DOC = 400_000, KEEP_MSGS = 600, HISTORY = 120;
// How many records each board keeps, and who may add / remove: "any" = every signed-in person, "mod" = mods and owner.
const COLLS = {
  gallery: { keep: 200, add: "any" },
  polls: { keep: 100, add: "any" },
  tiers: { keep: 100, add: "any" },
  shame: { keep: 100, add: "mod", rm: "owner" },
  draw: { keep: 3000, add: "any", rm: "mod" },
};
const DEV_RE = /^[a-z0-9]{16,40}$/;
const isMod = (a) => a.role === "mod" || a.role === "owner";

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.hit = limiter();
    this.sql.exec(`CREATE TABLE IF NOT EXISTS msg (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, ts INTEGER NOT NULL,
      name TEXT NOT NULL, role TEXT NOT NULL DEFAULT '', text TEXT NOT NULL DEFAULT '', img TEXT NOT NULL DEFAULT '', reply TEXT NOT NULL DEFAULT '',
      dm TEXT NOT NULL DEFAULT '', edited INTEGER NOT NULL DEFAULT 0, sp INTEGER NOT NULL DEFAULT 0)`);
    this.sql.exec("CREATE TABLE IF NOT EXISTS doc (coll TEXT NOT NULL, id TEXT NOT NULL, ts INTEGER NOT NULL, author TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (coll, id))");
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));   // keep-alives don't wake the object
  }

  get store() { return this.env.STORE.get(this.env.STORE.idFromName("main")); }

  async fetch(request) {
    if (request.headers.get("Upgrade") !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ authed: false });
    return new Response(null, { status: 101, webSocket: client });
  }

  // ---------- helpers ----------
  out(ws, obj) { try { ws.send(JSON.stringify(obj)); } catch {} }
  online() { return this.ctx.getWebSockets().filter((s) => s.deserializeAttachment()?.authed); }
  all(obj, only) {
    const text = JSON.stringify(obj);
    for (const s of this.online()) {
      if (only && !only(s.deserializeAttachment())) continue;
      try { s.send(text); } catch {}
    }
  }
  roster() {
    const seen = new Map();
    for (const s of this.online()) {
      const a = s.deserializeAttachment();
      seen.set(a.name.toLowerCase(), { n: a.name, r: a.role, c: a.color, f: a.font, v: a.av });
    }
    return [...seen.values()];
  }
  sendRoster() { this.all({ t: "roster", list: this.roster() }); }
  byName(name) { const lc = String(name).toLowerCase(); return this.online().filter((s) => s.deserializeAttachment().name.toLowerCase() === lc); }
  msgOut(r) {
    return { id: r.id, ts: r.ts, n: r.name, r: r.role, text: r.text, img: r.img, reply: r.reply, dm: r.dm, ed: r.edited, sp: r.sp };
  }

  // ---------- socket events ----------
  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 1_500_000) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== "string") return;
    const me = ws.deserializeAttachment() || {};
    if (!me.authed) { if (m.t === "join") await this.join(ws, m); return; }
    if (this.hit("ws:" + me.id, 40, 10000)) return this.out(ws, { t: "err", msg: "Slow down a little." });
    switch (m.t) {
      case "msg": return this.message(ws, me, m);
      case "edit": return this.edit(ws, me, m);
      case "del": return this.del(ws, me, m);
      case "typing": if (!this.hit("ty:" + me.id, 1, 2000)) this.all({ t: "typing", n: me.name }, (a) => a.id !== me.id); return;
      case "need": return this.need(ws, m);
      case "put": return this.put(ws, me, m);
      case "rm": return this.rm(ws, me, m);
      case "vote": return this.vote(ws, me, m);
      case "profile": return this.profile(ws, me, m);
      case "mod": return this.mod(ws, me, m);
    }
  }
  webSocketClose(ws) { this.left(ws); }
  webSocketError(ws) { this.left(ws); }
  left(ws) {
    try { ws.serializeAttachment({ authed: false }); } catch {}   // so the roster no longer counts this socket
    try { ws.close(1000, "bye"); } catch {}
    this.sendRoster();
  }

  async join(ws, m) {
    const name = clean(m.name, 12), dev = DEV_RE.test(m.dev || "") ? m.dev : "";
    if (this.hit("join:" + (dev || name), 20, 600000)) { this.out(ws, { t: "err", msg: "Too many tries. Wait a few minutes." }); return ws.close(4008, "rate"); }
    const r = await this.store.login(name, String(m.auth || ""), dev, String(m.legacy || ""));
    if (r.err) { this.out(ws, { t: r.banned ? "banned" : "err", msg: r.err }); return ws.close(4003, "no"); }
    let role = r.role;
    if (m.owner && (await ownerOk(this.env, m.owner))) role = "owner";
    for (const old of this.byName(r.name)) { this.out(old, { t: "kicked", msg: "You signed in somewhere else." }); try { old.close(4001, "replaced"); } catch {} }
    ws.serializeAttachment({ authed: true, id: newId(), name: r.name, role, dev, av: r.av, color: r.color, font: r.font });
    const lc = r.name.toLowerCase();
    const rows = this.sql.exec("SELECT * FROM msg WHERE dm = '' OR dm = ?1 OR lower(name) = ?1 ORDER BY seq DESC LIMIT ?2", lc, HISTORY).toArray().reverse();
    this.out(ws, { t: "hello", you: { name: r.name, role }, roster: this.roster(), msgs: rows.map((x) => this.msgOut(x)) });
    this.sendRoster();
  }

  // ---------- chat ----------
  message(ws, me, m) {
    const text = clean(m.text, MAX_TEXT), img = m.img && okImg(m.img, MAX_IMG) ? m.img : "";
    if (!text && !img) return;
    if (this.hit("msg:" + me.id, 8, 10000)) return this.out(ws, { t: "err", msg: "You're sending messages too fast." });
    const to = clean(m.to, 12).toLowerCase();
    const reply = /^[\w-]{1,24}$/.test(m.reply || "") ? m.reply : "";
    const row = { id: newId(), ts: Date.now(), name: me.name, role: me.role === "member" ? "" : me.role, text, img, reply, dm: to, edited: 0, sp: m.sp ? 1 : 0 };
    this.sql.exec("INSERT INTO msg (id, ts, name, role, text, img, reply, dm, edited, sp) VALUES (?,?,?,?,?,?,?,?,?,?)", row.id, row.ts, row.name, row.role, row.text, row.img, row.reply, row.dm, 0, row.sp);
    if (!to) this.sql.exec("DELETE FROM msg WHERE dm = '' AND seq <= (SELECT MAX(seq) FROM msg WHERE dm = '') - ?", KEEP_MSGS);
    const out = { t: "msg", m: this.msgOut(row) };
    if (!to) this.all(out);
    else this.all(out, (a) => a.name.toLowerCase() === to || a.id === me.id);
  }

  canTouch(me, row) { return row && (row.name.toLowerCase() === me.name.toLowerCase() || isMod(me)); }

  edit(ws, me, m) {
    const row = this.sql.exec("SELECT * FROM msg WHERE id = ?", String(m.id)).toArray()[0];
    const text = clean(m.text, MAX_TEXT);
    if (!row || !text || row.name.toLowerCase() !== me.name.toLowerCase()) return;
    this.sql.exec("UPDATE msg SET text = ?, edited = 1 WHERE id = ?", text, row.id);
    const out = { t: "edit", m: this.msgOut({ ...row, text, edited: 1 }) };
    if (!row.dm) this.all(out); else this.all(out, (a) => a.name.toLowerCase() === row.dm || a.name.toLowerCase() === row.name.toLowerCase());
  }

  del(ws, me, m) {
    const row = this.sql.exec("SELECT * FROM msg WHERE id = ?", String(m.id)).toArray()[0];
    if (!this.canTouch(me, row)) return;
    this.sql.exec("DELETE FROM msg WHERE id = ?", row.id);
    const out = { t: "del", id: row.id };
    if (!row.dm) this.all(out); else this.all(out, (a) => a.name.toLowerCase() === row.dm || a.name.toLowerCase() === row.name.toLowerCase());
  }

  // ---------- boards ----------
  item(r) { return { id: r.id, ts: r.ts, by: r.author, d: JSON.parse(r.data) }; }

  need(ws, m) {
    const spec = COLLS[m.coll];
    if (!spec) return;
    const rows = this.sql.exec("SELECT * FROM doc WHERE coll = ? ORDER BY ts DESC LIMIT ?", m.coll, spec.keep).toArray().reverse();
    this.out(ws, { t: "docs", coll: m.coll, items: rows.map((r) => this.item(r)) });
  }

  // Keeps only the fields a record of that board should have, so nobody can stash junk or break other people's pages.
  shape(coll, d, old) {
    const s = (v, n) => clean(v, n);
    if (!d || typeof d !== "object") return null;
    switch (coll) {
      case "gallery": {
        if (!okImg(d.img, MAX_IMG)) return null;
        return { img: d.img, cap: s(d.cap, 200) };
      }
      case "polls": {
        if (old) return { ...old, closed: !!d.closed };   // an existing poll can only be closed or reopened
        const opts = (Array.isArray(d.opts) ? d.opts : []).map((o) => s(o, 80)).filter(Boolean).slice(0, 10);
        if (!s(d.q, 200) || opts.length < 2) return null;
        return { q: s(d.q, 200), multi: !!d.multi, closed: false, opts: opts.map((t) => ({ t, v: [] })) };
      }
      case "tiers": {
        const tiers = (Array.isArray(d.tiers) ? d.tiers : []).slice(0, 12).map((t) => ({
          n: s(t && t.n, 24), c: /^#[0-9a-f]{6}$/i.test(t && t.c) ? t.c : "#888888",
          items: (Array.isArray(t && t.items) ? t.items : []).slice(0, 60).map((x) => String(x).slice(0, 60000)),
        }));
        const pool = (Array.isArray(d.pool) ? d.pool : []).slice(0, 100).map((x) => String(x).slice(0, 60000));
        if (!s(d.title, 60) || !tiers.length) return null;
        return { title: s(d.title, 60), tiers, pool };
      }
      case "shame": return { title: s(d.title, 80), text: s(d.text, 1000), img: okImg(d.img, MAX_IMG) ? d.img : "" };
      case "draw": {
        const pts = (Array.isArray(d.pts) ? d.pts : []).slice(0, 600).map((n) => Math.round(+n) || 0);
        if (pts.length < 2) return null;
        return { pts, c: /^#[0-9a-f]{6}$/i.test(d.c) ? d.c : "#ffffff", w: Math.min(40, Math.max(1, +d.w || 4)), e: !!d.e };
      }
    }
    return null;
  }

  put(ws, me, m) {
    const spec = COLLS[m.coll];
    if (!spec) return;
    if (spec.add === "mod" && !isMod(me)) return this.out(ws, { t: "err", msg: "Only mods and owners can post there." });
    const id = /^[\w-]{1,24}$/.test(m.id || "") ? m.id : newId();
    const old = this.sql.exec("SELECT * FROM doc WHERE coll = ? AND id = ?", m.coll, id).toArray()[0];
    if (old && old.author.toLowerCase() !== me.name.toLowerCase() && !isMod(me)) return this.out(ws, { t: "err", msg: "That one belongs to someone else." });
    const data = this.shape(m.coll, m.data, old && JSON.parse(old.data));
    const text = data && JSON.stringify(data);
    if (!text || text.length > MAX_DOC) return this.out(ws, { t: "err", msg: "That couldn't be saved (empty or too big)." });
    if (m.coll !== "draw" && this.hit("put:" + me.id, 30, 10000)) return this.out(ws, { t: "err", msg: "Slow down a little." });
    const ts = old ? old.ts : Date.now(), author = old ? old.author : me.name;
    this.sql.exec("INSERT OR REPLACE INTO doc (coll, id, ts, author, data) VALUES (?,?,?,?,?)", m.coll, id, ts, author, text);
    this.sql.exec("DELETE FROM doc WHERE coll = ?1 AND id NOT IN (SELECT id FROM doc WHERE coll = ?1 ORDER BY ts DESC LIMIT ?2)", m.coll, spec.keep);
    this.all({ t: "put", coll: m.coll, item: { id, ts, by: author, d: data } });
  }

  rm(ws, me, m) {
    const spec = COLLS[m.coll];
    if (!spec) return;
    const row = this.sql.exec("SELECT * FROM doc WHERE coll = ? AND id = ?", m.coll, String(m.id)).toArray()[0];
    if (!row) return;
    const need = spec.rm || "author";
    const ok = need === "owner" ? me.role === "owner" : need === "mod" ? isMod(me) : row.author.toLowerCase() === me.name.toLowerCase() || isMod(me);
    if (!ok) return this.out(ws, { t: "err", msg: "You can't remove that." });
    this.sql.exec("DELETE FROM doc WHERE coll = ? AND id = ?", m.coll, row.id);
    this.all({ t: "rm", coll: m.coll, id: row.id });
  }

  vote(ws, me, m) {
    const row = this.sql.exec("SELECT * FROM doc WHERE coll = 'polls' AND id = ?", String(m.id)).toArray()[0];
    if (!row) return;
    const d = JSON.parse(row.data), i = +m.opt;
    if (d.closed || !d.opts[i]) return;
    const lc = me.name.toLowerCase(), has = d.opts[i].v.some((x) => x.toLowerCase() === lc);
    if (!d.multi) d.opts.forEach((o) => (o.v = o.v.filter((x) => x.toLowerCase() !== lc)));
    if (has) d.opts[i].v = d.opts[i].v.filter((x) => x.toLowerCase() !== lc);
    else if (d.multi || !has) d.opts[i].v.push(me.name);
    this.sql.exec("UPDATE doc SET data = ? WHERE coll = 'polls' AND id = ?", JSON.stringify(d), row.id);
    this.all({ t: "put", coll: "polls", item: { id: row.id, ts: row.ts, by: row.author, d } });
  }

  // ---------- profile and moderation ----------
  async profile(ws, me, m) {
    const p = {};
    if (typeof m.avatar === "string") p.avatar = m.avatar;
    if (typeof m.color === "string") p.color = m.color;
    if (typeof m.font === "string") p.font = m.font;
    const r = await this.store.setProfile(me.name, p);
    if (!r) return this.out(ws, { t: "err", msg: "That picture is too big or not a picture." });
    for (const s of this.byName(me.name)) s.serializeAttachment({ ...s.deserializeAttachment(), ...r });
    this.sendRoster();
  }

  async mod(ws, me, m) {
    const name = clean(m.name, 12);
    const target = this.byName(name)[0], tr = target && target.deserializeAttachment().role;
    const outranks = me.role === "owner" || (me.role === "mod" && tr !== "owner" && tr !== "mod");
    switch (m.op) {
      case "kick":
        if (!isMod(me) || !target || !outranks) return;
        for (const s of this.byName(name)) { this.out(s, { t: "kicked", msg: "You were kicked by " + me.name + "." }); try { s.close(4001, "kicked"); } catch {} }
        return this.sendRoster();
      case "ban":
        if (!isMod(me) || !name || (target && !outranks)) return;
        await this.store.ban(name);
        for (const s of this.byName(name)) { this.out(s, { t: "banned", msg: "You were banned." }); try { s.close(4003, "banned"); } catch {} }
        this.out(ws, { t: "err", msg: name + " is banned." });
        return this.sendRoster();
      case "unban":
        if (!isMod(me)) return;
        await this.store.unban(name);
        return this.out(ws, { t: "err", msg: name + " is unbanned." });
      case "promote": case "demote":
        if (me.role !== "owner" || !name) return;
        await this.store.setRole(name, m.op === "promote" ? "mod" : "member");
        for (const s of this.byName(name)) s.serializeAttachment({ ...s.deserializeAttachment(), role: m.op === "promote" ? "mod" : "member" });
        this.out(ws, { t: "err", msg: name + (m.op === "promote" ? " is now a mod." : " is no longer a mod.") });
        return this.sendRoster();
      case "scare": if (me.role === "owner") this.all({ t: "scare" }); return;
      case "clearchat":
        if (!isMod(me)) return;
        this.sql.exec("DELETE FROM msg WHERE dm = ''");
        return this.all({ t: "cleared" });
      case "cleardraw":
        if (!isMod(me)) return;
        this.sql.exec("DELETE FROM doc WHERE coll = 'draw'");
        return this.all({ t: "docs", coll: "draw", items: [] });
      case "bans":
        if (!isMod(me)) return;
        return this.out(ws, { t: "bans", list: await this.store.banList() });
    }
  }
}
