// Los Purebreds chat relay.
//
// One Durable Object per room keeps every browser connected over WebSocket.
// The first browser to connect is the "host" (the page's own host logic keeps
// running in that browser: passwords, bans, DM routing...). Everyone else talks
// to the host through this relay, so nobody needs to reach the host's network.
// If the host leaves, everyone else is dropped; the page auto-reconnects and the
// first one back becomes the new host.
//
// Frames (plain text, no JSON parsing here so big images stay cheap):
//   server -> client : "c{json}" control   | "d<payload>" data from the host
//   server -> host   : "c{json}" control   | "o<cid>" client joined | "x<cid>" client left
//                      "d<cid>\n<payload>" data from that client
//   client -> server : "<payload>"
//   host   -> server : "d<cid>\n<payload>" to one client | "k<cid>" disconnect that client
import { DurableObject } from "cloudflare:workers";

const MAX_FRAME = 1_000_000;

// Owner login. The owner's password is turned into a token in the owner's browser; the only thing kept here is
// ADMIN_VERIFIER = sha256("pbv:" + token), as a Worker secret (make it with: node tools/make-owner-key.mjs).
// Nothing about the password or the token is in the code or in the repository.
async function sha256Hex(str) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function ownerToken(pw) {                    // same derivation the owner's browser does (Workers allow at most 100000 PBKDF2 rounds)
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(pw)), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode("pbadmin-v2"), iterations: 100000 }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function ownerOk(env, token) {
  const v = String(env.ADMIN_VERIFIER || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(v) || typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) return false;
  return safeEq(await sha256Hex("pbv:" + token), v);
}
const CTL = "\u0001";                         // first character of a browser -> relay control frame (never the start of a normal JSON payload)
const DEV_RE = /^[a-z0-9]{16,40}$/;
const safeEq = (a, b) => { if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
async function ipHash(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "";
  if (!ip) return "";
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("pb-ban:" + ip));
  return [...new Uint8Array(h)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/owner-verifier") {       // the page checks owner tokens against this (a hash of a hash: it does not reveal the token)
      return new Response(String(env.ADMIN_VERIFIER || ""), { headers: { "content-type": "text/plain", "cache-control": "no-store", "access-control-allow-origin": "*" } });
    }
    if (url.pathname === "/ws") {
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("Expected a WebSocket", { status: 426 });
      }
      const room = (url.searchParams.get("room") || "main").replace(/[^\w-]/g, "").slice(0, 64) || "main";
      if (room.startsWith("__")) return new Response("No such room", { status: 404 });   // "__bans" is the ban list, not a chat room
      // Server-side bans: a banned browser (or, with BAN_BY_IP=1, network) is refused in every room, even as a would-be host.
      const dev = (url.searchParams.get("dev") || "").toLowerCase();
      let verdict = "ok";
      try { verdict = await env.ROOM.get(env.ROOM.idFromName("__bans")).gate(DEV_RE.test(dev) ? dev : "", env.BAN_BY_IP === "1" ? await ipHash(request) : ""); } catch {}
      if (verdict !== "ok") {
        const { 0: c, 1: sv } = new WebSocketPair();
        sv.accept();
        if (verdict === "banned") sv.send("c" + JSON.stringify({ k: "banned" }));
        else {
          sv.send("c" + JSON.stringify({ k: "reload" }));                      // new pages understand this one
          sv.send("c" + JSON.stringify({ k: "hello", cid: "reload", host: false }));   // old pages ignore the line above, see a room with a "host"...
          sv.send("d" + JSON.stringify({ t: "E", i: "reload", msg: "This page is out of date. Reload it (hard refresh) to keep chatting." }));   // ...and show this
        }
        sv.close(4003, verdict);
        return new Response(null, { status: 101, webSocket: c });
      }
      return env.ROOM.get(env.ROOM.idFromName(room)).fetch(request);
    }
    if (url.pathname === "/api/linkcheck") return linkCheck(request, url);
    if (url.pathname.startsWith("/api/yt/")) return ytApi(request, url, env);
    if (url.pathname === "/api/ai") return aiApi(request, env);
    if (url.pathname.startsWith("/api/google/")) return googleApi(request, url, env);
    if (url.pathname.startsWith("/api/acct/")) return env.STORE.get(env.STORE.idFromName("accounts")).fetch(request);
    if (url.pathname.startsWith("/api/bugs/")) return env.STORE.get(env.STORE.idFromName("bugs")).fetch(request);
    if (url.pathname.startsWith("/api/vm/")) return vmFile(request, url, ctx);
    if (url.pathname.startsWith("/db/")) {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
      const m = url.pathname.match(/^\/db\/rooms\/([\w-]{1,64})(?:\/|\.json$)/);
      if (!m) return new Response("not found", { status: 404, headers: CORS });
      return env.STORE.get(env.STORE.idFromName("db:" + m[1])).fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};

// ---------------------------------------------------------------------------------------------
// Linux tab (public/vm/): the emulator, its BIOS files and the Alpine disc, passed through this
// site. Only these exact files can be asked for. The page checks the disc against its checksum.
// ---------------------------------------------------------------------------------------------
const V86 = "https://cdn.jsdelivr.net/npm/v86@0.5.424/build/";
const V86_BIOS = "https://raw.githubusercontent.com/copy/v86/master/bios/";
const VM_FILES = {
  "libv86.js": [V86 + "libv86.js", "text/javascript"],
  "v86.wasm": [V86 + "v86.wasm", "application/wasm"],
  "seabios.bin": [V86_BIOS + "seabios.bin", "application/octet-stream"],
  "vgabios.bin": [V86_BIOS + "vgabios.bin", "application/octet-stream"],
  "alpine.iso": ["https://dl-cdn.alpinelinux.org/alpine/v3.24/releases/x86/alpine-virt-3.24.2-x86.iso", "application/octet-stream"],
};
async function vmFile(request, url, ctx) {
  const name = url.pathname.slice("/api/vm/".length);
  if (request.method !== "GET" || !Object.hasOwn(VM_FILES, name)) return new Response("not found", { status: 404 });
  const [source, type] = VM_FILES[name];
  const key = new Request(url.origin + url.pathname);
  const hit = await caches.default.match(key);
  if (hit) return hit;
  const r = await fetch(source);
  if (!r.ok) return new Response("could not fetch " + name, { status: 502 });
  const headers = { "Content-Type": type, "Cache-Control": "public, max-age=604800" };
  const length = r.headers.get("Content-Length");
  if (length && !r.headers.get("Content-Encoding")) headers["Content-Length"] = length;
  const out = new Response(r.body, { headers });
  ctx.waitUntil(caches.default.put(key, out.clone()).catch(() => {}));
  return out;
}

// Sends one plain email through Resend or Brevo (whichever secret is set). MAIL_FROM is the sender address.
async function sendMail(env, to, subject, text) {
  const from = String(env.MAIL_FROM || "").trim(), name = String(env.MAIL_NAME || "Purebreds").slice(0, 40);
  try {
    if (env.RESEND_API_KEY) {
      const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { authorization: "Bearer " + env.RESEND_API_KEY, "content-type": "application/json" },
        body: JSON.stringify({ from: name + " <" + from + ">", to: [to], subject, text }), signal: AbortSignal.timeout(10000) });
      return r.ok;
    }
    if (env.BREVO_API_KEY) {
      const r = await fetch("https://api.brevo.com/v3/smtp/email", { method: "POST", headers: { "api-key": env.BREVO_API_KEY, "content-type": "application/json" },
        body: JSON.stringify({ sender: { name, email: from }, to: [{ email: to }], subject, textContent: text }), signal: AbortSignal.timeout(10000) });
      return r.ok;
    }
  } catch (e) {}
  return false;
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Expose-Headers": "X-More",
};
const JSON_HEAD = { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" };

// ---------------------------------------------------------------------------------------------
// Link Checker: "is this site up?" as seen from Cloudflare (not from the school network).
// The page compares this with its own test from the visitor's network: up here + unreachable
// there = something on that network is blocking it.
//
//   GET /api/linkcheck?u=https://example.com  ->  {"up":true,"status":200,"ms":120,"host":"example.com","finalHost":"example.com"}
//
// Only public http(s) sites on port 80/443 are tried (no IP addresses, no localhost, no
// logins in the link), redirects are followed, and the page body is never read or returned.
// ---------------------------------------------------------------------------------------------
const LC_TIMEOUT = 6000;
function lcJson(obj, status = 200) { return new Response(JSON.stringify(obj), { status, headers: JSON_HEAD }); }
function lcBadHost(h) {
  h = h.toLowerCase().replace(/\.$/, "");
  if (!h.includes(".") || h.length > 253) return true;                    // "localhost", "intranet"...
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(":") || h.startsWith("[")) return true;   // IP addresses
  if (/(^|\.)(localhost|local|internal|lan|home|corp|test|invalid|example)$/.test(h)) return true;
  return false;
}
async function linkCheck(request, url) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "GET") return lcJson({ error: "GET only" }, 405);
  let target;
  try { target = new URL(url.searchParams.get("u") || ""); } catch { return lcJson({ error: "bad link" }, 400); }
  if (!/^https?:$/.test(target.protocol) || target.username || target.password || lcBadHost(target.hostname) ||
      (target.port && target.port !== "80" && target.port !== "443") || target.href.length > 2000) {
    return lcJson({ error: "that kind of link can't be checked" }, 400);
  }
  const started = Date.now();
  const tryOnce = (method) => fetch(target.href, {
    method, redirect: "follow", signal: AbortSignal.timeout(LC_TIMEOUT),
    headers: { "User-Agent": "Mozilla/5.0 (compatible; LinkChecker/1.0)", "Accept": "text/html,*/*;q=0.8" },
  });
  try {
    let r = await tryOnce("HEAD");
    if (r.status === 405 || r.status === 501 || r.status === 403 || r.status === 400) {   // some sites dislike HEAD
      try { r.body?.cancel(); } catch {}
      r = await tryOnce("GET");
    }
    try { r.body?.cancel(); } catch {}
    let finalHost = target.hostname;
    try { finalHost = new URL(r.url).hostname; } catch {}
    return lcJson({ up: true, status: r.status, ms: Date.now() - started, host: target.hostname, finalHost });
  } catch (e) {
    const timeout = e && (e.name === "TimeoutError" || e.name === "AbortError");
    return lcJson({ up: false, status: null, ms: Date.now() - started, host: target.hostname, reason: timeout ? "timeout" : "unreachable" });
  }
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // keep-alive pings are answered without waking the object
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  // ---- ban list (lives in the Room object named "__bans"; the other rooms call these over RPC) ----
  // "banned", "reload" (once anybody has been banned, a browser that sends no device ID is an old page that can't be told apart: it has to reload) or "ok"
  async gate(dev, ip) {
    const all = (await this.ctx.storage.get("bans")) || [];
    const now = Date.now(), list = all.filter((b) => !b.until || b.until > now);     // timed bans end by themselves
    if (list.length !== all.length) await this.ctx.storage.put("bans", list);
    if (list.some((b) => (dev && b.dev === dev) || (ip && b.ip === ip))) return "banned";
    if (list.length && !dev) return "reload";
    return "ok";
  }
  async addBan(rec) {
    const list = (await this.ctx.storage.get("bans")) || [];
    const until = +rec.until > Date.now() ? Math.floor(+rec.until) : 0;               // 0 = forever
    const old = rec.dev && list.find((b) => b.dev === rec.dev);
    if (old) { old.until = until; old.name = String(rec.name || old.name || "").toLowerCase().slice(0, 12); await this.ctx.storage.put("bans", list); return; }
    list.push({ dev: rec.dev || "", ip: rec.ip || "", name: String(rec.name || "").toLowerCase().slice(0, 12), ts: Date.now(), until });
    await this.ctx.storage.put("bans", list.slice(-200));
  }
  async removeBans(name) {
    const n = String(name || "").toLowerCase().slice(0, 12);
    const list = (await this.ctx.storage.get("bans")) || [];
    await this.ctx.storage.put("bans", list.filter((b) => b.name !== n));
  }

  // Owner-only frames from a browser: kick or ban whoever is hosting right now, or lift a ban.
  async control(ws, raw) {
    let o; try { o = JSON.parse(raw); } catch { return; }
    if (!o || !(await ownerOk(this.env, o.k))) return;
    const bans = this.env.ROOM.get(this.env.ROOM.idFromName("__bans"));
    const name = String(o.name || "").toLowerCase().slice(0, 12);
    if (o.op === "bandev") {                       // a normal name ban: also ban the browsers that name used (the host reports them)
      const devs = Array.isArray(o.devs) ? o.devs.filter((x) => typeof x === "string" && DEV_RE.test(x)).slice(0, 10) : [];
      for (const dv of devs) await bans.addBan({ dev: dv, name, until: o.until });
      return;
    }
    if (o.op === "unban") { if (name) await bans.removeBans(name); return; }
    if (o.op !== "kickhost" && o.op !== "banhost") return;
    const me = ws.deserializeAttachment();
    if (!me || me.host) return;                    // the host can't use this on itself
    const host = this.hostSocket(ws);
    if (!host) return;
    const h = host.deserializeAttachment() || {};
    const ban = o.op === "banhost";
    if (ban && (h.dev || h.ip)) await bans.addBan({ dev: h.dev, ip: h.ip, name, until: o.until });
    try { host.send("c" + JSON.stringify({ k: ban ? "banned" : "kicked" })); } catch {}
    this.gone(host);                               // closes the host and drops everyone; the first one back becomes the new host
  }

  async fetch(request) {
    const url = new URL(request.url);
    const d = (url.searchParams.get("dev") || "").toLowerCase();
    const dev = DEV_RE.test(d) ? d : "";
    const ip = await ipHash(request);
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    const cid = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
    const host = this.hostSocket(server);
    if (host) {
      server.serializeAttachment({ cid, host: false, dev, ip });
      server.send("c" + JSON.stringify({ k: "hello", cid, host: false }));
      host.send("o" + cid);
    } else {
      server.serializeAttachment({ cid, host: true, dev, ip });
      server.send("c" + JSON.stringify({ k: "hello", cid, host: true }));
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  hostSocket(except) {
    return this.ctx.getWebSockets().find((s) => { const a = s !== except && s.deserializeAttachment(); return a && a.host && !a.gone; });   // never a host that already left
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== "string" || message.length > MAX_FRAME) return;
    const me = ws.deserializeAttachment();
    if (!me) return;
    if (message[0] === CTL) { await this.control(ws, message.slice(1)); return; }
    if (!me.host) {
      const host = this.hostSocket(ws);
      if (host) host.send("d" + me.cid + "\n" + message);
      return;
    }
    const tag = message[0];
    if (tag === "d") {
      const nl = message.indexOf("\n");
      if (nl < 0) return;
      const target = this.byCid(message.slice(1, nl));
      if (target) target.send("d" + message.slice(nl + 1));
    } else if (tag === "k") {
      const target = this.byCid(message.slice(1));
      if (target) {
        const t = target.deserializeAttachment();
        // mark it handled so the close event that follows doesn't report it a second time
        target.serializeAttachment({ ...t, gone: true });
        try { target.close(4001, "removed"); } catch {}
        ws.send("x" + t.cid);
      }
    }
  }

  byCid(cid) {
    return this.ctx.getWebSockets().find((s) => s.deserializeAttachment()?.cid === cid);
  }

  webSocketClose(ws) { this.gone(ws); }
  webSocketError(ws) { this.gone(ws); }

  gone(ws) {
    const me = ws.deserializeAttachment();
    if (!me || me.gone) return;
    ws.serializeAttachment({ ...me, gone: true });
    if (me.host) {
      // host left: drop everyone so they reconnect and the first one back becomes host
      for (const s of this.ctx.getWebSockets()) {
        if (s !== ws) { try { s.close(1012, "host left"); } catch {} }
      }
    } else {
      const host = this.hostSocket(ws);
      if (host) { try { host.send("x" + me.cid); } catch {} }
    }
    try { ws.close(1000, "bye"); } catch {}
  }
}

// ---------------------------------------------------------------------------------------------
// Cloud storage ("mailbox") for the page. Replaces Firebase: same little REST shape the page
// already used, so nothing has to be re-learned.
//
//   GET    /db/rooms/<room>/stamp.json            -> {"m":n,"g":n,"t":n}   newest write per node (tiny, used to skip downloads)
//   GET    /db/rooms/<room>/<m|g|t>.json?orderBy="up"&startAt=N   -> { key: {up, d}, ... } or null
//   PATCH  /db/rooms/<room>/<m|g|t>.json          body { key: {up:{".sv":"timestamp"}, d:"..."} | null }
//   GET|PUT|DELETE /db/rooms/<room>/gc/<id>.json  one uploaded game's code
//   PUT|PATCH /db/rooms/<room>.json               import a Firebase export: { m:{}, g:{}, t:{}, gc:{} }
//
// Records are already encrypted by the page; the server only stores text.
// ---------------------------------------------------------------------------------------------
const MAX_D = 700_000;          // same per-record limit Firebase had
const MAX_BODY = 12_000_000;
const MAX_REPLY = 6_000_000;    // a download is split into pieces of about this size ("X-More: 1" = ask again)
const NODES = new Set(["m", "g", "t"]);

export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS rec (n TEXT NOT NULL, k TEXT NOT NULL, up INTEGER NOT NULL, d TEXT NOT NULL, PRIMARY KEY (n, k))");
    this.sql.exec("CREATE INDEX IF NOT EXISTS rec_up ON rec (n, up)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS stamp (n TEXT PRIMARY KEY, up INTEGER NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS bug (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, name TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, info TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending')");
    this.sql.exec("CREATE TABLE IF NOT EXISTS acct (email TEXT PRIMARY KEY, name TEXT NOT NULL, auth TEXT NOT NULL, made INTEGER NOT NULL, fails INTEGER NOT NULL DEFAULT 0, lock INTEGER NOT NULL DEFAULT 0)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS acct_wait (email TEXT PRIMARY KEY, name TEXT NOT NULL, auth TEXT NOT NULL, code TEXT NOT NULL, until INTEGER NOT NULL, tries INTEGER NOT NULL, sent INTEGER NOT NULL)");
  }

  last(n) {
    const r = this.sql.exec("SELECT up FROM stamp WHERE n = ?", n).toArray();
    return r.length ? r[0].up : 0;
  }
  nextUp(n) { return Math.max(Date.now(), this.last(n) + 1); }   // strictly increasing, so "anything newer than X" is exact
  bump(n, up) { this.sql.exec("INSERT INTO stamp (n, up) VALUES (?, ?) ON CONFLICT(n) DO UPDATE SET up = excluded.up", n, up); }
  out(body, status = 200, extra = {}) { return new Response(body, { status, headers: { ...JSON_HEAD, ...extra } }); }
  bad(msg) { return this.out(JSON.stringify({ error: msg }), 400); }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/acct/")) return this.acct(request, url);
    if (url.pathname.startsWith("/api/bugs/")) return this.bugs(request, url);
    const sub = url.pathname.replace(/^\/db\/rooms\/[\w-]+/, "");   // "/m.json", "/gc/abc.json", ".json", "/stamp.json"
    const method = request.method;

    if (sub === "/stamp.json" && method === "GET") {
      return this.out(JSON.stringify({ m: this.last("m"), g: this.last("g"), t: this.last("t") }));
    }

    let mm;
    if ((mm = sub.match(/^\/([mgt])\.json$/))) {
      const n = mm[1];
      if (method === "GET") return this.list(n, url);
      if (method === "PATCH" || method === "POST") return this.patch(n, await this.body(request));
      return this.out("null");
    }
    if ((mm = sub.match(/^\/gc\/([^\/]{1,200})\.json$/))) {
      let k; try { k = decodeURIComponent(mm[1]); } catch { return this.bad("bad key"); }
      if (method === "GET") {
        const r = this.sql.exec("SELECT up, d FROM rec WHERE n = 'gc' AND k = ?", k).toArray();
        return this.out(r.length ? `{"up":${r[0].up},"d":${JSON.stringify(r[0].d)}}` : "null");
      }
      if (method === "DELETE") { this.sql.exec("DELETE FROM rec WHERE n = 'gc' AND k = ?", k); return this.out("null"); }
      if (method === "PUT" || method === "PATCH") {
        const v = await this.body(request);
        if (!v || typeof v.d !== "string" || v.d.length >= MAX_D) return this.bad("record too big or invalid");
        const up = Math.max(Date.now(), this.last("gc") + 1); this.bump("gc", up);
        this.sql.exec("INSERT OR REPLACE INTO rec (n, k, up, d) VALUES ('gc', ?, ?, ?)", k, up, v.d);
        return this.out("null");
      }
    }
    if (sub === ".json" && (method === "PUT" || method === "PATCH")) {      // import a whole Firebase export
      const all = await this.body(request);
      if (!all || typeof all !== "object") return this.bad("expected an object");
      let count = 0;
      for (const n of ["m", "g", "t", "gc"]) {
        const nodeObj = all[n]; if (!nodeObj || typeof nodeObj !== "object") continue;
        const list = Object.entries(nodeObj)
          .filter(([, v]) => v && typeof v.d === "string" && v.d.length < MAX_D)
          .map(([k, v]) => [String(k).slice(0, 200), Number.isFinite(+v.up) ? Math.floor(+v.up) : Date.now(), v.d])
          .sort((a, b) => a[1] - b[1]);
        let top = this.last(n);
        for (const [k, want, d] of list) {
          const up = Math.max(want, top + 1); top = up;      // keep the original order, but never tie
          this.sql.exec("INSERT OR REPLACE INTO rec (n, k, up, d) VALUES (?, ?, ?, ?)", n, k, up, d); count++;
        }
        this.bump(n, top);
      }
      return this.out(JSON.stringify({ imported: count }));
    }
    return this.out("null", 404);
  }

  // ---- email accounts: sign-up with a 4-digit emailed code, then log in with email + password ----
  // The browser sends a value derived from the password (never the password itself); only its hash is kept here.
  /* Bug reports: everyone can read and send; only the owner (by password) can accept / deny / mark fixed / delete */
  async bugs(request, url) {
    const op = url.pathname.slice("/api/bugs/".length), J = (o, s = 200) => this.out(JSON.stringify(o), s, { "cache-control": "no-store" });
    const origin = request.headers.get("origin"); if (origin && origin !== url.origin) return J({ error: "not allowed" }, 403);
    const now = Date.now(), ip = request.headers.get("cf-connecting-ip") || "?";
    this.bugRl = this.bugRl || new Map();
    const hits = (k, win) => { const a = (this.bugRl.get(k) || []).filter(t => now - t < win); this.bugRl.set(k, a); return a; };
    if (this.bugRl.size > 2000) this.bugRl.clear();
    if (op === "list" && request.method === "GET") {
      const rows = this.sql.exec("SELECT id, at, name, title, body, info, status FROM bug ORDER BY id DESC LIMIT 200").toArray();
      return J({ items: rows });
    }
    if (request.method !== "POST") return J({ error: "method" }, 405);
    let b; try { b = await request.json(); } catch (e) { return J({ error: "Something went wrong." }, 400); }
    const clean = (s, n) => String(s || "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);
    if (op === "add") {
      const title = clean(b.title, 120), body = clean(b.body, 3000), name = clean(b.name, 24) || "Someone", info = clean(b.info, 400);
      if (title.length < 3) return J({ error: "Give the bug a short title." }, 400);
      if (body.length < 10) return J({ error: "Describe what went wrong (at least a sentence)." }, 400);
      const h = hits("add:" + ip, 3600000); if (h.length >= 5) return J({ error: "That's a lot of reports. Try again in a bit." }, 429);
      h.push(now);
      this.sql.exec("INSERT INTO bug (at, name, title, body, info) VALUES (?, ?, ?, ?, ?)", now, name, title, body, info);
      this.sql.exec("DELETE FROM bug WHERE id NOT IN (SELECT id FROM bug ORDER BY id DESC LIMIT 400)");
      return J({ ok: true });
    }
    if (op === "decide") {
      const f = hits("pw:" + ip, 900000); if (f.length >= 10) return J({ error: "Too many wrong passwords. Wait 15 minutes." }, 429);
      const sha = async s => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), x => x.toString(16).padStart(2, "0")).join("");
      if (!(await ownerOk(this.env, await ownerToken(b.pw || "")))) { f.push(now); return J({ error: "Wrong owner password." }, 403); }
      const id = +b.id | 0, act = String(b.act || "");
      if (!this.sql.exec("SELECT 1 FROM bug WHERE id = ?", id).toArray().length) return J({ error: "That report is gone." }, 404);
      if (act === "delete") this.sql.exec("DELETE FROM bug WHERE id = ?", id);
      else { const to = { accept: "accepted", deny: "denied", fixed: "fixed", reopen: "pending" }[act]; if (!to) return J({ error: "Unknown action." }, 400); this.sql.exec("UPDATE bug SET status = ? WHERE id = ?", to, id); }
      return J({ ok: true });
    }
    return J({ error: "not found" }, 404);
  }
  async acct(request, url) {
    const op = url.pathname.slice("/api/acct/".length), J = (o, s = 200) => this.out(JSON.stringify(o), s);
    if (request.method !== "POST") return J({ error: "method" }, 405);
    const origin = request.headers.get("origin"); if (origin && origin !== url.origin) return J({ error: "not allowed" }, 403);
    let b; try { b = await request.json(); } catch (e) { return J({ error: "Something went wrong." }, 400); }
    const email = String(b.email || "").trim().toLowerCase(), auth = String(b.auth || "");
    if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(email) || email.length > 254) return J({ error: "Enter a valid email address." }, 400);
    const sha = async s => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), x => x.toString(16).padStart(2, "0")).join("");
    const now = Date.now();
    if (op === "start") {
      const name = String(b.name || "").trim();
      if (!/^[\w .-]{3,12}$/.test(name)) return J({ error: "Pick a username of 3 to 12 letters, numbers, spaces, dots or dashes." }, 400);
      if (!/^[A-Za-z0-9+\/=]{20,100}$/.test(auth)) return J({ error: "Something went wrong." }, 400);
      if (this.sql.exec("SELECT 1 FROM acct WHERE email = ? OR lower(name) = lower(?)", email, name).toArray().length) return J({ error: "That email or username already has an account. Try logging in." }, 409);
      const old = this.sql.exec("SELECT sent FROM acct_wait WHERE email = ?", email).toArray()[0];
      if (old && now - old.sent < 30000) return J({ error: "Wait a few seconds before asking for another code." }, 429);
      if (!this.env.RESEND_API_KEY && !this.env.BREVO_API_KEY) return J({ error: "Email sign-up isn't set up on this site yet." }, 503);
      const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(4, "0");
      const sent = await sendMail(this.env, email, "Your Purebreds verification code", "Your code is " + code + ". It works for 10 minutes. If you didn't ask for it, ignore this email.");
      if (!sent) return J({ error: "The email couldn't be sent. Try again later." }, 502);
      this.sql.exec("INSERT OR REPLACE INTO acct_wait (email, name, auth, code, until, tries, sent) VALUES (?, ?, ?, ?, ?, 0, ?)", email, name, await sha(auth), await sha(code + ":" + email), now + 600000, now);
      return J({ ok: true });
    }
    if (op === "verify") {
      const w = this.sql.exec("SELECT * FROM acct_wait WHERE email = ?", email).toArray()[0];
      if (!w || w.until < now) return J({ error: "That code ran out. Go back and ask for a new one." }, 400);
      if (w.tries >= 5) { this.sql.exec("DELETE FROM acct_wait WHERE email = ?", email); return J({ error: "Too many wrong tries. Ask for a new code." }, 429); }
      if (await sha(String(b.code || "").trim() + ":" + email) !== w.code) { this.sql.exec("UPDATE acct_wait SET tries = tries + 1 WHERE email = ?", email); return J({ error: "That code isn't right." }, 400); }
      if (this.sql.exec("SELECT 1 FROM acct WHERE email = ? OR lower(name) = lower(?)", email, w.name).toArray().length) return J({ error: "That email or username already has an account." }, 409);
      this.sql.exec("INSERT INTO acct (email, name, auth, made) VALUES (?, ?, ?, ?)", email, w.name, w.auth, now);
      this.sql.exec("DELETE FROM acct_wait WHERE email = ?", email);
      return J({ ok: true, name: w.name });
    }
    if (op === "login") {
      const a = this.sql.exec("SELECT * FROM acct WHERE email = ?", email).toArray()[0];
      if (a && a.lock > now) return J({ error: "Too many wrong tries. Wait 10 minutes." }, 429);
      if (!a || (await sha(auth)) !== a.auth) {
        if (a) { const f = a.fails + 1; this.sql.exec("UPDATE acct SET fails = ?, lock = ? WHERE email = ?", f >= 8 ? 0 : f, f >= 8 ? now + 600000 : 0, email); }
        return J({ error: "Wrong email or password." }, 401);
      }
      this.sql.exec("UPDATE acct SET fails = 0 WHERE email = ?", email);
      return J({ ok: true, name: a.name });
    }
    return J({ error: "not found" }, 404);
  }

  async body(request) {
    const text = await request.text();
    if (text.length > MAX_BODY) return null;
    try { return JSON.parse(text); } catch { return null; }
  }

  list(n, url) {
    const startAt = Math.max(0, Number(url.searchParams.get("startAt")) || 0);
    const rows = this.sql.exec("SELECT k, up, d FROM rec WHERE n = ? AND up >= ? ORDER BY up ASC", n, startAt);
    let out = "", size = 0, first = true, more = false;
    for (const r of rows) {
      if (!first && size > MAX_REPLY) { more = true; break; }
      const piece = JSON.stringify(r.k) + `:{"up":${r.up},"d":${JSON.stringify(r.d)}}`;   // escaped, so one odd record can't break the whole download
      out += (first ? "" : ",") + piece; size += piece.length; first = false;
    }
    return this.out(first ? "null" : "{" + out + "}", 200, more ? { "X-More": "1" } : {});
  }

  patch(n, batch) {
    if (!batch || typeof batch !== "object") return this.bad("expected an object");
    const entries = Object.entries(batch);
    if (entries.length > 100) return this.bad("too many records");
    for (const [k, v] of entries) {          // all or nothing, like the old database
      if (!k || k.length > 200) return this.bad("bad key");
      if (v !== null && (typeof v !== "object" || typeof v.d !== "string" || v.d.length >= MAX_D)) return this.bad("record too big or invalid");
    }
    let up = this.nextUp(n) - 1;     // every record gets its own, strictly increasing number (no ties, so a download can be paged safely)
    this.ctx.storage.transactionSync(() => {
      for (const [k, v] of entries) {
        if (v === null) this.sql.exec("DELETE FROM rec WHERE n = ? AND k = ?", n, k);
        else this.sql.exec("INSERT OR REPLACE INTO rec (n, k, up, d) VALUES (?, ?, ?, ?)", n, k, ++up, v.d);
      }
      this.bump(n, Math.max(up, this.last(n)));
    });
    return this.out("{}");
  }
}

// ---------------------------------------------------------------------------
// PureTube: search / play YouTube videos through Invidious, proxied by the edge.
//   GET /api/yt/trending            -> { items: [...] }
//   GET /api/yt/search?q=...        -> { items: [...] }
//   GET /api/yt/music[?q=...]       -> { items: [...] }  popular music, or songs matching q
//   GET /api/yt/video?id=...        -> { title, author, len, streams: [{itag,label}], related: [...] }
//   GET /api/yt/stream?id=&itag=    -> the video bytes (Range supported), itag 18 = 360p, 22 = 720p
//   GET /api/yt/thumb?id=...        -> the thumbnail image
// Public Invidious servers come and go. Edit this list, or set an INVIDIOUS variable
// (comma separated https:// addresses) in the Worker settings to use your own.
// ---------------------------------------------------------------------------
const YT_INSTANCES = [   // the official list at https://docs.invidious.io/instances/ (checked Nov 2026)
  "https://inv.nadeko.net",
  "https://invidious.nerdvpn.de",
  "https://yt.chocolatemoo53.com",
  "https://invidious.tiekoetter.com",
];
const YT_ID = /^[\w-]{11}$/;
const YT_HEAD = { ...CORS, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

function ytJsonRes(obj, status = 200, extra) { return new Response(JSON.stringify(obj), { status, headers: { ...YT_HEAD, ...(extra || {}) } }); }
const YT_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
function ytHeaders(base, extra) { return { "user-agent": YT_UA, "accept-language": "en-US,en;q=0.9", referer: base + "/", ...(extra || {}) }; }
function ytBases(env) {
  const e = env && env.INVIDIOUS;
  const l = e ? String(e).split(",").map(s => s.trim().replace(/\/+$/, "")).filter(s => /^https:\/\/[\w.-]+(:\d+)?$/.test(s)) : [];
  return l.length ? l : YT_INSTANCES;
}
// Ask all the Invidious servers at once and take the first good answer, so a dead one costs no time.
// Good answers are remembered for 5 minutes (and total failures for 20 seconds) in this Worker instance.
const ytSeen = new Map();
async function ytJson(env, path, ms = 5000, log) {
  const key = ytBases(env).join() + path, hit = ytSeen.get(key);
  if (hit && Date.now() < hit.until) { if (!hit.data && log) log.push(...hit.log); return hit.data; }
  const errs = [], ctls = [];
  const tries = ytBases(env).map(async (base) => {
    const host = base.replace(/^https:\/\//, ""), ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
    ctls.push(ctl);
    try {
      const r = await fetch(base + path, { signal: ctl.signal, headers: ytHeaders(base, { accept: "application/json" }) });
      if (!r.ok) { errs.push(host + " " + r.status); try { await r.body?.cancel(); } catch (e) {} throw 0; }
      const j = await r.json();
      if (!j || j.error) { errs.push(host + " error"); throw 0; }
      return { j, ctl };
    } catch (e) {
      if (e !== 0) errs.push(host + " " + (e && e.name === "AbortError" ? "timed out" : e && e.name === "SyntaxError" ? "bot check" : "no reply"));
      throw e;
    } finally { clearTimeout(t); }
  });
  let data = null;
  try { const won = await Promise.any(tries); data = won.j; ctls.forEach(c => { if (c !== won.ctl) c.abort(); }); } catch (e) {}
  if (ytSeen.size > 200) ytSeen.clear();
  ytSeen.set(key, { data, log: errs.slice(), until: Date.now() + (data ? 300000 : 20000) });
  if (!data && log) log.push(...errs);
  return data;
}
function ytVid(v) {
  if (!v || typeof v.videoId !== "string" || !YT_ID.test(v.videoId)) return null;
  return { id: v.videoId, title: String(v.title || "").slice(0, 200), author: String(v.author || "").slice(0, 80),
           len: +v.lengthSeconds || 0, views: +v.viewCount || 0, live: !!v.liveNow, ch: String(v.authorId || "").slice(0, 30) };
}

function ytText(s) {
  return String(s || "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");
}
function ytFeed(xml, ch) {
  const tag = (e, n) => { const m = e.match(new RegExp("<" + n + ">([^<]*)</" + n + ">")); return m ? ytText(m[1]) : ""; };
  return xml.split("<entry>").slice(1).map(e => ({
    id: tag(e, "yt:videoId"), title: tag(e, "title").slice(0, 200), author: tag(e, "name").slice(0, 80),
    desc: tag(e, "media:description").slice(0, 3000), len: 0, views: +((e.match(/<media:statistics views="(\d+)"/) || [])[1] || 0), live: false, ch, at: Date.parse(tag(e, "published")) || 0,
  })).filter(v => YT_ID.test(v.id));
}

// Official channel pictures and banners, from the YouTube Data API. Needs a secret named YT_API_KEY on the Worker.
// One call covers up to 50 channels and costs 1 quota unit. Answers are remembered for 6 hours in this Worker instance.
const ytChans = new Map();
const ytImg = u => /^https:\/\/[\w.-]+\.(ggpht|googleusercontent)\.com\//.test(String(u || "")) ? String(u) : "";
async function ytOfficial(env, ids) {
  const now = Date.now(), want = ids.filter(id => !(ytChans.get(id)?.until > now));
  if (want.length) {
    const r = await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,brandingSettings&maxResults=50&id=" + want.join(","),
      { headers: { "x-goog-api-key": String(env.YT_API_KEY).trim() }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) { try { await r.body?.cancel(); } catch (e) {} throw new Error("YouTube API " + r.status); }
    const j = await r.json();
    if (ytChans.size > 2000) ytChans.clear();
    for (const c of j.items || []) {
      const s = c.snippet || {}, t = s.thumbnails || {}, banner = ytImg(c.brandingSettings?.image?.bannerExternalUrl);
      ytChans.set(c.id, { until: now + 21600000, data: {
        found: true, name: String(s.title || "").slice(0, 80), handle: String(s.customUrl || "").replace(/^@/, "").slice(0, 60),
        subs: +c.statistics?.subscriberCount || 0, videos: +c.statistics?.videoCount || 0, desc: String(s.description || "").slice(0, 3000),
        avatar: ytImg((t.medium || t.high || t.default || {}).url), banner: banner ? banner + "=w1280" : "", items: [],
      } });
    }
  }
  return new Map(ids.map(id => [id, ytChans.get(id)?.data]));
}

// Videos from the official API, used when the YT_API_KEY secret is set. Lists by id or chart cost 1 quota unit;
// searches are far more limited, so only searches a person typed use them. Answers are remembered to save quota.
const ytMem = new Map();
async function ytOfficialGet(env, what, params, keep = 3600000) {
  const path = what + "?" + new URLSearchParams(params), hit = ytMem.get(path);
  if (hit && hit.until > Date.now()) return hit.j;
  const r = await fetch("https://www.googleapis.com/youtube/v3/" + path, { headers: { "x-goog-api-key": String(env.YT_API_KEY).trim() }, signal: AbortSignal.timeout(6000) });
  let j = null; try { j = await r.json(); } catch (e) {}
  if (!r.ok || !j) throw new Error("YouTube API " + r.status + (j?.error?.errors?.[0]?.reason ? " " + String(j.error.errors[0].reason).slice(0, 40) : ""));
  if (ytMem.size > 300) ytMem.clear();
  ytMem.set(path, { j, until: Date.now() + keep });
  return j;
}
function ytItem(v) {
  if (!v || typeof v.id !== "string" || !YT_ID.test(v.id)) return null;
  const s = v.snippet || {}, d = String(v.contentDetails?.duration || "").match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/) || [];
  return { id: v.id, title: String(s.title || "").slice(0, 200), author: String(s.channelTitle || "").slice(0, 80),
           len: (+d[1] || 0) * 86400 + (+d[2] || 0) * 3600 + (+d[3] || 0) * 60 + (+d[4] || 0), views: +v.statistics?.viewCount || 0,
           live: s.liveBroadcastContent === "live", ch: String(s.channelId || "").slice(0, 30), at: Date.parse(s.publishedAt) || 0 };
}
const VPARTS = "snippet,contentDetails,statistics";
// Popular videos of one category. depth 0 is the first 50, depth 1 the next 50, and so on.
async function ytPopular(env, category, depth = 0) {
  let token = "";
  for (let i = 0; i <= depth; i++) {
    const p = { part: VPARTS, chart: "mostPopular", regionCode: "US", maxResults: "50", videoCategoryId: category };
    if (token) p.pageToken = token;
    const j = await ytOfficialGet(env, "videos", p);
    if (i === depth) return (j.items || []).map(ytItem).filter(Boolean);
    token = j.nextPageToken; if (!token) return [];
  }
  return [];
}
async function ytSearch(env, q, page, category) {
  let token = "", j;
  for (let i = 1; i <= page; i++) {
    const p = { part: "snippet", type: "video", maxResults: "50", regionCode: "US", safeSearch: "strict", q };
    if (category) p.videoCategoryId = category;
    if (token) p.pageToken = token;
    j = await ytOfficialGet(env, "search", p, 21600000);
    token = j.nextPageToken; if (i < page && !token) return [];
  }
  const ids = (j.items || []).map(x => x.id?.videoId).filter(x => YT_ID.test(x || ""));
  if (!ids.length) return [];
  const full = await ytOfficialGet(env, "videos", { part: VPARTS, id: ids.join(",") }, 21600000);
  return (full.items || []).map(ytItem).filter(Boolean);
}
const YT_CATS = ["20", "10", "24", "17", "23", "28", "1", "22", "26", "25", "2", "15"];

// ---- Channel pages without a YT_API_KEY: picture / banner from the public channel page, more videos from YouTube's own browse feed ----
const ytScraped = new Map();
const ytDecode = t => String(t || "").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/&amp;/g, "&");
async function ytScrapeChannel(id) {
  const hit = ytScraped.get(id);
  if (hit && hit.until > Date.now()) return hit.data;
  let data = null;
  try {
    const r = await fetch("https://www.youtube.com/channel/" + id, { headers: { "user-agent": YT_UA, "accept-language": "en-US,en;q=0.9", cookie: "CONSENT=YES+1; SOCS=CAI" }, signal: AbortSignal.timeout(7000), cf: { cacheTtl: 21600, cacheEverything: true } });
    if (r.ok) {
      const h = (await r.text()).slice(0, 2000000);
      const meta = k => { const m = h.match(new RegExp('<meta property="' + k + '" content="([^"]*)"')); return m ? ytDecode(m[1]) : ""; };
      let avatar = ytImg(meta("og:image")); if (avatar) avatar = avatar.replace(/=s\d+[^"]*$/, "=s176-c-k-c0x00ffffff-no-rj");
      const bm = h.match(/"banner":\{"imageBannerViewModel":\{"image":\{"sources":\[\{"url":"([^"]+)"/) || h.match(/"banner":\{"thumbnails":\[\{"url":"([^"]+)"/);
      let banner = bm ? ytImg(bm[1].replace(/\\u0026/g, "&")) : ""; if (banner && !/=/.test(banner)) banner += "=w1280";
      const sm = h.match(/([\d.]+)\s*([KMB]?)\s+subscribers/i), hm = h.match(/"canonicalBaseUrl":"\/@([\w.%-]+)"/);
      const name = meta("og:title");
      if (avatar || name) data = { found: true, name: name.slice(0, 80), handle: hm ? hm[1].slice(0, 60) : "", subs: sm ? Math.round(parseFloat(sm[1]) * ({ K: 1e3, M: 1e6, B: 1e9 }[sm[2].toUpperCase()] || 1)) : 0,
        videos: 0, desc: meta("og:description").slice(0, 3000), avatar, banner, items: [] };
    } else { try { await r.body?.cancel(); } catch (e) {} }
  } catch (e) {}
  if (ytScraped.size > 1000) ytScraped.clear();
  ytScraped.set(id, { until: Date.now() + (data ? 21600000 : 300000), data });
  return data;
}

const YT_CTX = { client: { clientName: "WEB", clientVersion: "2.20260105.01.00", hl: "en", gl: "US" } };
async function ytBrowse(body) {
  try {
    const r = await fetch("https://www.youtube.com/youtubei/v1/browse?prettyPrint=false", { method: "POST", signal: AbortSignal.timeout(8000),
      headers: { "content-type": "application/json", "user-agent": YT_UA, "accept-language": "en-US,en;q=0.9", origin: "https://www.youtube.com", "x-youtube-client-name": "1", "x-youtube-client-version": YT_CTX.client.clientVersion, cookie: "CONSENT=YES+1; SOCS=CAI" },
      body: JSON.stringify({ context: YT_CTX, ...body }) });
    if (!r.ok) { try { await r.body?.cancel(); } catch (e) {} return null; }
    return await r.json();
  } catch (e) { return null; }
}
const ytRuns = t => t ? String(t.simpleText || (t.runs || []).map(x => x.text).join("") || "") : "";
const YT_UNIT = { second: 1e3, minute: 6e4, hour: 36e5, day: 864e5, week: 6048e5, month: 2592e6, year: 31536e6 };
const ytAgo = (s, now) => { const m = String(s).match(/(\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago/i); return m ? now - (+m[1]) * YT_UNIT[m[2].toLowerCase()] : 0; };
const ytViews = s => { const m = String(s).replace(/,/g, "").match(/([\d.]+)\s*([KMB]?)\s+views?/i); return m ? Math.round(parseFloat(m[1]) * ({ K: 1e3, M: 1e6, B: 1e9 }[m[2].toUpperCase()] || 1)) : 0; };
function ytPlItems(list, id, short) {
  const items = [], now = Date.now(); let next = "";
  for (const x of list || []) {
    const v = x && x.playlistVideoRenderer;
    if (v && YT_ID.test(v.videoId || "")) {
      const info = (v.videoInfo && v.videoInfo.runs || []).map(r => r.text).join("");      // "1.2M views • 3 years ago"
      items.push({ id: v.videoId, title: ytRuns(v.title).slice(0, 200), author: ytRuns(v.shortBylineText).slice(0, 80), len: +v.lengthSeconds || 0, views: ytViews(info), live: false, ch: id, at: ytAgo(info, now), short });
    } else if (x && x.continuationItemRenderer) next = x.continuationItemRenderer.continuationEndpoint?.continuationCommand?.token || "";
  }
  return { items, next };
}
// One page of a channel's videos (kind "long") or Shorts (kind "short"). The token says where the last page ended: "a:" = official API, "i:" = YouTube browse feed.
async function ytChannelMore(env, id, kind, token) {
  const short = kind === "short", pl = (short ? "UUSH" : "UULF") + id.slice(2), err = [];
  if (env.YT_API_KEY && !token.startsWith("i:")) {
    try {
      const p = { part: "snippet,contentDetails", playlistId: pl, maxResults: "50" };
      if (token.startsWith("a:")) p.pageToken = token.slice(2);
      const j = await ytOfficialGet(env, "playlistItems", p, 600000);
      const ids = (j.items || []).map(x => x.contentDetails?.videoId).filter(x => YT_ID.test(x || ""));
      const full = ids.length ? await ytOfficialGet(env, "videos", { part: VPARTS, id: ids.join(",") }, 3600000) : { items: [] };
      const items = (full.items || []).map(ytItem).filter(Boolean).map(v => ({ ...v, short })), order = new Map(ids.map((x, i) => [x, i]));
      items.sort((a, b) => order.get(a.id) - order.get(b.id));
      return { items, next: j.nextPageToken ? "a:" + j.nextPageToken : "" };
    } catch (e) { err.push(String(e.message)); if (token.startsWith("a:")) return { error: err }; }
  }
  const j = token.startsWith("i:") ? await ytBrowse({ continuation: token.slice(2) }) : await ytBrowse({ browseId: "VL" + pl });
  if (!j) return { error: err.concat("YouTube browse: no reply") };
  let list = token.startsWith("i:") ? (j.onResponseReceivedActions || []).flatMap(a => a.appendContinuationItemsAction?.continuationItems || [])
    : j.contents?.twoColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents?.[0]?.itemSectionRenderer?.contents?.[0]?.playlistVideoListRenderer?.contents;
  const r = ytPlItems(list, id, short);
  return { items: r.items, next: r.next ? "i:" + r.next : "" };
}


// Timed lyrics from LRCLIB (a free, open lyrics database). Lines look like "[01:23.45] words".
const lyrCache = new Map();
function lrcParse(txt) {
  const out = [];
  for (const row of String(txt || "").split(/\r?\n/)) {
    const stamps = [...row.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!stamps.length) continue;
    const words = row.replace(/\[[^\]]*\]/g, "").replace(/<[^>]*>/g, "").trim();
    for (const m of stamps) out.push([+(((+m[1]) * 60 + (+m[2]) + (m[3] ? +("0." + m[3]) : 0)).toFixed(2)), words]);
  }
  return out.sort((a, b) => a[0] - b[0]).slice(0, 600);
}
function lyrNames(title, author) {
  let t = String(title || "").replace(/[\[(][^\])]*(official|lyric|audio|video|visuali[sz]er|hd|hq|4k|remaster|explicit|clean|mv|m\/v)[^\])]*[\])]/gi, " ").replace(/\s+/g, " ").trim();
  let a = String(author || "").replace(/\s*-\s*Topic$/i, "").replace(/VEVO$/i, "").trim();
  const m = t.match(/^(.{1,60}?)\s+[-–—]\s+(.{1,100})$/);
  if (m) { a = m[1].trim(); t = m[2].trim(); }
  t = t.replace(/\s*(ft\.?|feat\.?|featuring)\s.*$/i, "").trim();
  return { t, a };
}
async function ytLyrics(title, author, dur) {
  const { t, a } = lyrNames(title, author), key = (t + "|" + a + "|" + Math.round(dur / 3)).toLowerCase();
  const hit = lyrCache.get(key); if (hit && Date.now() - hit.at < 6 * 3600000) return hit.v;
  const H = { "user-agent": "los-purebreds-chat (https://github.com/Justin-diaz-droid/Los-Purebreds-3.0)" };
  const get = async path => { try { const r = await fetch("https://lrclib.net/api/" + path, { headers: H, signal: AbortSignal.timeout(6000) }); return r.ok ? await r.json() : null; } catch (e) { return null; } };
  let best = null;
  const near = x => !dur || !x.duration || Math.abs(x.duration - dur) <= 8;
  if (a && t) { const g = await get("get?track_name=" + encodeURIComponent(t) + "&artist_name=" + encodeURIComponent(a) + (dur ? "&duration=" + Math.round(dur) : "")); if (g && (g.syncedLyrics || g.plainLyrics)) best = g; }
  if (!best || !best.syncedLyrics) {
    const list = await get("search?q=" + encodeURIComponent((a + " " + t).trim()));
    if (Array.isArray(list)) {
      const ok = list.filter(x => x && x.syncedLyrics && near(x));
      best = ok[0] || (!best ? list.find(x => x && x.plainLyrics && near(x)) : null) || best;
    }
  }
  const v = best ? { synced: lrcParse(best.syncedLyrics), plain: String(best.plainLyrics || "").slice(0, 20000), title: String(best.trackName || t), artist: String(best.artistName || a), source: "LRCLIB" } : { synced: [], plain: "", title: t, artist: a };
  if (lyrCache.size > 300) lyrCache.clear();
  lyrCache.set(key, { at: Date.now(), v });
  return v;
}

async function ytApi(request, url, env) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "GET" && request.method !== "HEAD") return ytJsonRes({ error: "method" }, 405);
  const op = url.pathname.slice("/api/yt/".length);
  const id = url.searchParams.get("id") || "";

  if (op === "trending") {
    let why = "YouTube: no YT_API_KEY secret on the Worker";
    if (env.YT_API_KEY) {
      try { return ytJsonRes({ items: await ytPopular(env, "0") }, 200, { "cache-control": "public, max-age=300" }); }
      catch (e) { why = String(e.message); }
    }
    const log = [why], j = await ytJson(env, "/api/v1/trending?region=US", 7000, log);
    if (!Array.isArray(j)) return ytJsonRes({ error: "unavailable", tried: log }, 502);
    return ytJsonRes({ items: j.map(ytVid).filter(Boolean).slice(0, 36) }, 200, { "cache-control": "public, max-age=300" });
  }
  if (op === "more") {                          // endless Home and Trending: popular videos, one category per page
    if (!env.YT_API_KEY) return ytJsonRes({ error: "no key" }, 404);
    const n = Math.min(60, Math.max(1, parseInt(url.searchParams.get("page"), 10) || 1)) - 1;
    try {
      let items = [];                           // some categories have no chart: step on to the next one
      for (let i = 0; i < 3 && !items.length; i++) items = await ytPopular(env, YT_CATS[(n + i) % YT_CATS.length], Math.floor((n + i) / YT_CATS.length)).catch(e => { if (i === 2) throw e; return []; });
      return ytJsonRes({ items });
    } catch (e) { return ytJsonRes({ error: "unavailable", tried: [String(e.message)] }, 502); }
  }
  if (op === "search") {
    const q = (url.searchParams.get("q") || "").trim().slice(0, 120);
    if (!q) return ytJsonRes({ items: [] });
    const page = Math.min(20, Math.max(1, parseInt(url.searchParams.get("page"), 10) || 1));
    const free = !!url.searchParams.get("fb");     // a fallback for "load more": never spend the 100-unit YouTube search on it
    let why = free && env.YT_API_KEY ? "YouTube search skipped to save quota" : "YouTube: no YT_API_KEY secret on the Worker";
    if (env.YT_API_KEY && !free) {
      if (url.searchParams.get("bg")) return ytJsonRes({ items: [] });     // background suggestions don't spend search quota
      try { return ytJsonRes({ items: await ytSearch(env, q, Math.min(page, 5)) }); }
      catch (e) { why = String(e.message); }
    }
    const log = [why], j = await ytJson(env, "/api/v1/search?type=video&q=" + encodeURIComponent(q) + "&page=" + page, 7000, log);
    if (!Array.isArray(j)) return ytJsonRes({ error: "unavailable", tried: log }, 502);
    return ytJsonRes({ items: j.filter(v => v && v.type === "video").map(ytVid).filter(Boolean).slice(0, 36) });
  }
  if (op === "comments") {                      // read-only YouTube comments, 1 quota unit per page. Always 200, so the page shows the reason
    if (!YT_ID.test(id)) return ytJsonRes({ error: "bad id" }, 400);
    if (!env.YT_API_KEY) return ytJsonRes({ comments: [], why: "Comments need the YT_API_KEY secret on the Worker." });
    const token = (url.searchParams.get("token") || "").slice(0, 600);
    try {
      const j = await ytOfficialGet(env, "commentThreads", { part: "snippet,replies", videoId: id, order: "relevance", textFormat: "plainText", maxResults: "20", ...(token ? { pageToken: token } : {}) }, 300000);
      const one = c => { const s = c?.snippet || {}; return { n: String(s.authorDisplayName || "Someone").slice(0, 80), t: String(s.textDisplay || "").slice(0, 3000), likes: +s.likeCount || 0, at: Date.parse(s.publishedAt) || 0 }; };
      return ytJsonRes({ next: String(j.nextPageToken || ""), comments: (j.items || []).map(x => ({ ...one(x.snippet?.topLevelComment),
        total: +x.snippet?.totalReplyCount || 0, replies: (x.replies?.comments || []).map(one).sort((a, b) => a.at - b.at) })).filter(c => c.t) });
    } catch (e) {
      return ytJsonRes({ comments: [], why: /commentsDisabled/.test(e.message) ? "Comments are turned off for this video." : "Comments couldn't be loaded right now." });
    }
  }
  if (op === "lyrics") {                        // always 200: no match is an empty answer, not an error
    const title = (url.searchParams.get("title") || "").slice(0, 200), author = (url.searchParams.get("artist") || "").slice(0, 100);
    if (!title) return ytJsonRes({ synced: [], plain: "" });
    return ytJsonRes(await ytLyrics(title, author, Math.max(0, +url.searchParams.get("dur") || 0)), 200, { "cache-control": "public, max-age=3600" });
  }
  if (op === "music") {                         // YouTube Music tab: popular music with no q, or songs matching q
    const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
    const page = Math.min(20, Math.max(1, parseInt(url.searchParams.get("page"), 10) || 1));
    let why = "YouTube: no YT_API_KEY secret on the Worker";
    if (env.YT_API_KEY) {
      try {
        if (!q) return ytJsonRes({ items: await ytPopular(env, "10", Math.min(page - 1, 3)) }, 200, { "cache-control": "public, max-age=300" });
        return ytJsonRes({ items: await ytSearch(env, q, Math.min(page, 5), "10") });     // music category only
      } catch (e) { why = String(e.message); }
    }
    const log = [why];
    // Invidious has a music chart; for typed searches "official audio" steers results to the song uploads YouTube Music uses
    const j = await ytJson(env, q ? "/api/v1/search?type=video&q=" + encodeURIComponent(q + " official audio") + "&page=" + page : "/api/v1/trending?type=music&region=US", 7000, log);
    if (!Array.isArray(j)) return ytJsonRes({ error: "unavailable", tried: log }, 502);
    return ytJsonRes({ items: j.filter(v => v && (!v.type || v.type === "video")).map(ytVid).filter(Boolean).slice(0, 36) }, 200, q ? {} : { "cache-control": "public, max-age=300" });
  }
  if (op === "video") {
    if (!YT_ID.test(id)) return ytJsonRes({ error: "bad id" }, 400);
    if (env.YT_API_KEY) {                       // details from YouTube; the page then plays it in YouTube's own player
      try {
        const v = (await ytOfficialGet(env, "videos", { part: VPARTS, id })).items?.[0];
        if (v) { const i = ytItem(v); return ytJsonRes({ id, description: String(v.snippet?.description || "").slice(0, 5000), title: i.title, author: i.author, ch: i.ch, len: i.len, live: i.live, streams: [], related: [] }); }
      } catch (e) {}
    }
    const log = [];
    let j = await ytJson(env, "/api/v1/videos/" + id + "?fields=title,author,lengthSeconds,liveNow,formatStreams,recommendedVideos,description", 5000, log);
    if (!j || typeof j !== "object" || j.error) j = await ytJson(env, "/api/v1/videos/" + id, 5000, log);   // some servers dislike ?fields=
    if (!j || typeof j !== "object" || j.error) return ytJsonRes({ error: "unavailable", tried: log }, 502);
    const streams = (Array.isArray(j.formatStreams) ? j.formatStreams : [])
      .filter(s => s && (+s.itag === 18 || +s.itag === 22))
      .map(s => ({ itag: +s.itag, label: +s.itag === 22 ? "720p" : "360p" }));
    return ytJsonRes({
      id, description: String(j.description || "").slice(0, 5000), title: String(j.title || "").slice(0, 200), author: String(j.author || "").slice(0, 80), ch: String(j.authorId || "").slice(0, 30), len: +j.lengthSeconds || 0, live: !!j.liveNow,
      streams, related: (Array.isArray(j.recommendedVideos) ? j.recommendedVideos : []).map(ytVid).filter(Boolean).slice(0, 24),
    });
  }
  if (op === "channel" && url.searchParams.has("kind")) {      // "Load more" on a channel page: one page of videos or Shorts
    if (!/^UC[\w-]{22}$/.test(id)) return ytJsonRes({ error: "bad id" }, 400);
    const token = (url.searchParams.get("token") || "").slice(0, 600);
    if (token && !/^[ai]:[\w%=.\-]+$/.test(token)) return ytJsonRes({ error: "bad token" }, 400);
    const r = await ytChannelMore(env, id, url.searchParams.get("kind") === "short" ? "short" : "long", token);
    if (r.error) return ytJsonRes({ error: "unavailable", tried: r.error }, 502);
    return ytJsonRes(r, 200, { "cache-control": "public, max-age=300" });
  }
  if (op === "channel") {                       // newest videos of one channel, from YouTube's public feed
    if (!/^UC[\w-]{22}$/.test(id)) return ytJsonRes({ error: "bad id" }, 400);
    // UULF = a channel's regular videos, UUSH = its Shorts (unofficial YouTube feeds), so each one can be labelled
    const feed = async (query, short) => {
      try {
        const r = await fetch("https://www.youtube.com/feeds/videos.xml?" + query, { signal: AbortSignal.timeout(7000), cf: { cacheTtl: 900, cacheEverything: true } });
        if (!r.ok) return null;
        return ytFeed(await r.text(), id).map(v => ({ ...v, short }));
      } catch (e) { return null; }
    };
    const [long, shorts] = await Promise.all([feed("playlist_id=UULF" + id.slice(2), false), feed("playlist_id=UUSH" + id.slice(2), true)]);
    let items = [...(long || []), ...(shorts || [])];
    if (!long && !shorts) items = await feed("channel_id=" + id, false);       // neither worked: the ordinary mixed feed
    if (!items) return ytJsonRes({ error: "unavailable", tried: ["youtube feed: no reply"] }, 502);
    return ytJsonRes({ items }, 200, { "cache-control": "public, max-age=600" });
  }
  if (op === "chinfo") {                        // channel picture, banner and numbers (only the video servers have these)
    if (!/^UC[\w-]{22}$/.test(id)) return ytJsonRes({ error: "bad id" }, 400);
    let problem = "no YT_API_KEY secret on the Worker";
    if (env.YT_API_KEY) {
      try {
        const c = (await ytOfficial(env, [id])).get(id);
        if (c) return ytJsonRes(c, 200, { "cache-control": "public, max-age=3600" });
        problem = "YouTube doesn't list this channel";
      } catch (e) { problem = String(e && e.message || "YouTube API didn't answer"); }
    }
    const sc = await ytScrapeChannel(id);                              // no key (or it failed): the public channel page
    if (sc) return ytJsonRes(sc, 200, { "cache-control": "public, max-age=3600" });
    const j = await ytJson(env, "/api/v1/channels/" + id, 5000);     // last backup: the public video servers
    if (!j) return ytJsonRes({ found: false, why: problem });
    const pic = list => {
      let u = String((Array.isArray(list) && list.length && (list[Math.min(list.length - 1, 3)] || {}).url) || "");
      if (u.startsWith("//")) u = "https:" + u;
      return /^https:\/\/[\w.-]+\.(ggpht|googleusercontent)\.com\//.test(u) ? u : "";
    };
    return ytJsonRes({ found: true, name: String(j.author || "").slice(0, 80), handle: String(j.authorHandle || (j.authorUrl || "").split("/@")[1] || "").replace(/^@/, "").slice(0, 60),
      subs: +j.subCount || 0, desc: String(j.description || "").slice(0, 3000), avatar: pic(j.authorThumbnails), banner: pic(j.authorBanners),
      items: (Array.isArray(j.latestVideos) ? j.latestVideos : []).map(ytVid).filter(Boolean).slice(0, 60) }, 200, { "cache-control": "public, max-age=600" });
  }
  if (op === "chpics") {                        // pictures for many channels at once (video cards, subscription list)
    const ids = (url.searchParams.get("ids") || "").split(",").filter(x => /^UC[\w-]{22}$/.test(x)).slice(0, 50);
    if (!ids.length) return ytJsonRes({ pics: {} });
    if (!env.YT_API_KEY) {                      // no key: public channel pages, a few per request (Workers allow few outgoing requests)
      const pics = {};
      await Promise.all(ids.slice(0, 10).map(async k => { const c = await ytScrapeChannel(k); if (c && c.avatar) pics[k] = c.avatar; }));
      return ytJsonRes({ pics }, 200, { "cache-control": "public, max-age=3600" });
    }
    try {
      const pics = {};
      for (const [k, c] of await ytOfficial(env, ids)) if (c && c.avatar) pics[k] = c.avatar;
      return ytJsonRes({ pics }, 200, { "cache-control": "public, max-age=3600" });
    } catch (e) { return ytJsonRes({ pics: {} }); }
  }
  if (op === "thumb") {
    if (!YT_ID.test(id)) return new Response("bad id", { status: 400, headers: CORS });
    const r = await fetch("https://i.ytimg.com/vi/" + id + "/mqdefault.jpg", { cf: { cacheTtl: 86400, cacheEverything: true } });
    if (!r.ok) return new Response("not found", { status: 404, headers: CORS });
    return new Response(r.body, { headers: { ...CORS, "content-type": r.headers.get("content-type") || "image/jpeg", "cache-control": "public, max-age=86400" } });
  }
  if (op === "stream") {
    const itag = url.searchParams.get("itag") === "22" ? "22" : "18";
    if (!YT_ID.test(id)) return new Response("bad id", { status: 400, headers: CORS });
    const range = request.headers.get("range");
    const ctls = [];
    const tries = ytBases(env).map(async (base) => {        // all servers at once; the first real video answer wins
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 5000);
      ctls.push(ctl);
      try {
        const r = await fetch(base + "/latest_version?local=true&id=" + id + "&itag=" + itag, {
          signal: ctl.signal, redirect: "follow", headers: ytHeaders(base, range ? { range } : {}),
        });
        const ct = r.headers.get("content-type") || "";
        if ((r.status === 200 || r.status === 206) && /^(video|audio|application\/octet)/i.test(ct)) return { r, ct, ctl };
        try { await r.body?.cancel(); } catch (e) {}
        throw 0;
      } finally { clearTimeout(t); }
    });
    try {
      const { r, ct, ctl: won } = await Promise.any(tries);
      ctls.forEach(c => { if (c !== won) c.abort(); });
      const h = { ...CORS, "content-type": ct, "accept-ranges": "bytes", "cache-control": "private, max-age=600" };
      for (const k of ["content-length", "content-range"]) { const v = r.headers.get(k); if (v) h[k] = v; }
      return new Response(r.body, { status: r.status, headers: h });
    } catch (e) {}
    return new Response("stream unavailable", { status: 502, headers: CORS });
  }
  return ytJsonRes({ error: "not found" }, 404);
}

// ---------------------------------------------------------------------------
// AI: answer questions (Cloudflare Workers AI). POST /api/ai  { model: "fast"|"smart", messages: [{role, content}] }
// GET /api/ai tells the page whether the AI binding is set up. Needs  "ai": { "binding": "AI" }  in wrangler.jsonc.
// Replies stream back as server-sent events ({"response": "..."} pieces). Swap model names from Cloudflare's model catalog.
// ---------------------------------------------------------------------------
// Workers AI models: they run on Cloudflare through the AI binding, so no API key or extra setup is needed.
// Names come from https://developers.cloudflare.com/workers-ai/models/  (Cloudflare retires old ones now and then; if a button stops working, swap its id here.)
const AI_MODELS = {
  fast:   { label: "Fast · Llama 3.1 8B",   cf: "@cf/meta/llama-3.1-8b-instruct-fast" },     // the plain llama-3.1-8b-instruct was retired May 30, 2026
  smart:  { label: "Smart · Llama 3.3 70B", cf: "@cf/meta/llama-3.3-70b-instruct-fp8-fast" },
  gemma:  { label: "Gemma 4 26B",           cf: "@cf/google/gemma-4-26b-a4b-it", vision: true },
  llama4: { label: "Llama 4 Scout",         cf: "@cf/meta/llama-4-scout-17b-16e-instruct", vision: true },
  gptoss: { label: "GPT-OSS 120B",          cf: "@cf/openai/gpt-oss-120b" },
  qwen:   { label: "Qwen 3.8 27B",          cf: "@cf/qwen/qwen3.8-27b" },
};
const AI_SYSTEM = "You are a helpful assistant on a chat website. Answer questions clearly and accurately, show short working for math, and keep answers concise unless asked for detail. You cannot browse the internet, so say so if asked about live or very recent information, and say when you are unsure.";
const aiHits = new Map();   // per-IP request times (kept in this Worker instance's memory; a best-effort limit)
function aiLimited(ip) {
  const now = Date.now(), a = (aiHits.get(ip) || []).filter(t => now - t < 86400000);
  if (a.filter(t => now - t < 60000).length >= 8 || a.length >= 150) { aiHits.set(ip, a); return true; }   // 8 a minute, 150 a day
  a.push(now); aiHits.set(ip, a); if (aiHits.size > 5000) aiHits.clear();
  return false;
}
// Pure AI (the hold-Tab voice assistant) asks with style "pure": short answers that sound right when read aloud.
const PURE_SYSTEM = "You are Pure AI, the voice assistant of the Los Purebreds website. Reply in plain text without markdown, in one to three short sentences unless the person asks for more. Keep it friendly and suitable for all ages. You cannot browse the internet or control the website, so say so if asked, and say when you are unsure.";
async function aiApi(request, env) {
  const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  const NOAI = "The AI isn't set up on this Worker yet. Add the AI binding in wrangler.jsonc and redeploy.";
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...CORS, "Access-Control-Allow-Methods": "GET, POST, OPTIONS" } });
  if (request.method === "GET") return env.AI ? J({ ok: true, models: Object.entries(AI_MODELS).map(([id, m]) => ({ id, label: m.label, vision: !!m.vision })) }) : J({ error: NOAI }, 503);
  if (request.method !== "POST") return J({ error: "method" }, 405);
  let body; try { body = await request.json(); } catch (e) { return J({ error: "Bad request." }, 400); }
  const pickId = String((body && body.model) || "fast");
  let msgs = (Array.isArray(body && body.messages) ? body.messages : []).slice(-12)
    .filter(m => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .map(m => ({ role: m.role, content: m.content.slice(0, 40000), images: m.images }));
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") return J({ error: "Ask a question first." }, 400);
  { let used = 0, keep = 0;                                           // keep the newest messages that fit in about 60,000 characters
    for (let i = msgs.length - 1; i >= 0; i--) { used += msgs[i].content.length; if (used > 60000 && keep) break; keep++; }
    msgs = msgs.slice(msgs.length - keep); while (msgs.length > 1 && msgs[0].role !== "user") msgs.shift(); }
  // Photos: only the newest message may carry them (data: URLs, at most 3). Only some models can see pictures.
  const pics = (Array.isArray(msgs[msgs.length - 1].images) ? msgs[msgs.length - 1].images : []).filter(u => typeof u === "string" && /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+\/=]+$/.test(u) && u.length < 2800000).slice(0, 3);
  let useId = pickId;
  if (pics.length && !AI_MODELS[pickId]?.vision) useId = "llama4";
  const wire = msgs.map((m, i) => i === msgs.length - 1 && pics.length
    ? { role: "user", content: [{ type: "text", text: m.content }, ...pics.map(url => ({ type: "image_url", image_url: { url } }))] }
    : { role: m.role, content: m.content });
  if (aiLimited(request.headers.get("CF-Connecting-IP") || "x")) return J({ error: "Slow down a little. Try again in a minute." }, 429);
  const sse = { ...CORS, "content-type": "text/event-stream", "cache-control": "no-store" };
  try {
    if (!env.AI) return J({ error: NOAI }, 503);
    const out = await env.AI.run((AI_MODELS[useId] || AI_MODELS.fast).cf, { messages: [{ role: "system", content: body.style === "pure" ? PURE_SYSTEM : AI_SYSTEM }, ...wire], max_tokens: 2048, stream: true });
    if (out && typeof out.getReader === "function") return new Response(out, { headers: sse });
    return J({ response: String((out && out.response) || "") });
  } catch (e) { return J({ error: "The AI service is busy or unavailable right now. Try again in a moment." }, 502); }
}

// ---------------------------------------------------------------------------
// Google sign-in for PureTube: Google's "TVs and limited input devices" flow. The person types a short code on
// Google's own page, so this site never sees a password. Permission asked for: view-only YouTube.
// Needs two secrets: GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. Nothing is stored on the server: the long-lived
// Google token is encrypted into an HttpOnly cookie that page scripts can't read.
//   GET  /api/google/status    -> { ready, signedIn, name }
//   POST /api/google/start     -> { code, url, ticket, interval, expires }
//   POST /api/google/poll      -> { pending } | { signedIn, name }      body: { ticket }
//   GET  /api/google/import    -> { subs: [{id,n}], liked: [...], missed: [...] }
//   POST /api/google/signout   -> { ok }
// Every request must carry X-PT-User (the chat name). No CORS headers are sent, so other sites can't call these.
const G_SCOPE = "https://www.googleapis.com/auth/youtube.readonly";
const G_AGE = 15552000;   // cookie lifetime: 180 days
const gRes = (obj, status = 200, cookie) => new Response(JSON.stringify(obj), { status, headers: {
  "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...(cookie !== undefined ? { "set-cookie":
  "pt_g=" + cookie + "; Path=/api/google; HttpOnly; Secure; SameSite=Strict; Max-Age=" + (cookie ? G_AGE : 0) } : {}) } });
async function gKey(env) {
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("pt-google:" + String(env.GOOGLE_CLIENT_SECRET).trim()));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function gSeal(env, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await gKey(env), new TextEncoder().encode(JSON.stringify(obj))));
  return btoa(String.fromCharCode(...iv, ...ct)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function gOpen(env, text, kind) {
  try {
    const u = Uint8Array.from(atob(String(text).replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
    const o = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: u.subarray(0, 12) }, await gKey(env), u.subarray(12))));
    return o.k === kind ? o : null;
  } catch (e) { return null; }
}
async function gForm(where, fields) {
  const r = await fetch("https://oauth2.googleapis.com/" + where, { method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields), signal: AbortSignal.timeout(8000) });
  let j = {}; try { j = await r.json(); } catch (e) {}
  return { ok: r.ok, j };
}
async function gGet(token, what, params) {
  const r = await fetch("https://www.googleapis.com/youtube/v3/" + what + "?" + new URLSearchParams(params),
    { headers: { authorization: "Bearer " + token }, signal: AbortSignal.timeout(8000) });
  let j = null; try { j = await r.json(); } catch (e) {}
  if (!r.ok || !j) throw new Error("YouTube " + r.status + (j?.error?.errors?.[0]?.reason ? " " + String(j.error.errors[0].reason).slice(0, 40) : ""));
  return j;
}
async function gPages(token, what, params, max, add) {
  let page = "";
  for (let i = 0; i < max; i++) {
    const j = await gGet(token, what, { ...params, maxResults: "50", ...(page ? { pageToken: page } : {}) });
    (j.items || []).forEach(add);
    page = j.nextPageToken; if (!page) break;
  }
}
async function googleApi(request, url, env) {
  const op = url.pathname.slice("/api/google/".length);
  const post = op === "start" || op === "poll" || op === "signout";
  if (request.method !== (post ? "POST" : "GET")) return gRes({ error: "method" }, 405);
  const who = request.headers.get("x-pt-user"), origin = request.headers.get("origin");
  if (!who || (origin && origin !== url.origin)) return gRes({ error: "not allowed" }, 403);
  const id = String(env.GOOGLE_CLIENT_ID || "").trim(), secret = String(env.GOOGLE_CLIENT_SECRET || "").trim();
  if (!id || !secret) return gRes({ ready: false, error: "Google sign-in isn't set up on this site yet." }, op === "status" ? 200 : 503);
  const found = (request.headers.get("cookie") || "").match(/(?:^|;\s*)pt_g=([\w-]+)/);
  const me = found ? await gOpen(env, found[1], "c") : null, mine = me && me.u === who ? me : null;
  try {
    if (op === "status") return gRes({ ready: true, signedIn: !!mine, name: mine ? mine.n : "" });
    if (op === "start") {
      const { ok, j } = await gForm("device/code", { client_id: id, scope: G_SCOPE });
      if (!ok || !j.device_code) return gRes({ error: "Google wouldn't start a sign-in (" + String(j.error || j.error_code || "no reason given").slice(0, 60) + ")." }, 502);
      const life = Math.min(1800, +j.expires_in || 1800);
      return gRes({ code: j.user_code, url: j.verification_url, interval: Math.max(5, +j.interval || 5), expires: life,
        ticket: await gSeal(env, { k: "t", d: j.device_code, u: who, x: Date.now() + life * 1000 }) });
    }
    if (op === "poll") {
      let body = {}; try { body = await request.json(); } catch (e) {}
      const t = await gOpen(env, body.ticket, "t");
      if (!t || t.u !== who || t.x < Date.now()) return gRes({ error: "That code ran out. Start again." }, 400);
      const { ok, j } = await gForm("token", { client_id: id, client_secret: secret, device_code: t.d, grant_type: "urn:ietf:params:oauth:grant-type:device_code" });
      if (j.error === "authorization_pending" || j.error === "slow_down") return gRes({ pending: true, slow: j.error === "slow_down" });
      if (!ok || !j.refresh_token) return gRes({ error: j.error === "access_denied" ? "Sign-in was cancelled on Google's page." : "Google didn't finish the sign-in (" + String(j.error || "no token").slice(0, 60) + ")." }, 400);
      let name = ""; try { name = String((await gGet(j.access_token, "channels", { part: "snippet", mine: "true" })).items?.[0]?.snippet?.title || "").slice(0, 80); } catch (e) {}
      return gRes({ signedIn: true, name }, 200, await gSeal(env, { k: "c", r: j.refresh_token, u: who, n: name }));
    }
    if (op === "signout") {
      if (!mine) return gRes({ ok: true });
      try { await gForm("revoke", { token: mine.r }); } catch (e) {}
      return gRes({ ok: true }, 200, "");
    }
    if (op === "import") {
      if (!mine) return gRes({ error: "Not signed in." }, 401);
      const { ok, j } = await gForm("token", { client_id: id, client_secret: secret, refresh_token: mine.r, grant_type: "refresh_token" });
      if (j.error === "invalid_grant") return gRes({ error: "Google ended this sign-in. Sign in again." }, 401, "");
      if (!ok || !j.access_token) return gRes({ error: "Google couldn't be reached. Try again." }, 502);
      const subs = [], liked = [], missed = [];
      try { await gPages(j.access_token, "subscriptions", { part: "snippet", mine: "true", order: "alphabetical" }, 8, s => {
        const c = s.snippet?.resourceId?.channelId; if (/^UC[\w-]{22}$/.test(c || "")) subs.push({ id: c, n: String(s.snippet.title || "").slice(0, 60) }); }); }
      catch (e) { missed.push("subscriptions (" + e.message + ")"); }
      try { await gPages(j.access_token, "videos", { part: VPARTS, myRating: "like" }, 4, v => { const i = ytItem(v); if (i) liked.push(i); }); }
      catch (e) { missed.push("liked videos (" + e.message + ")"); }
      return gRes({ subs, liked, missed });
    }
    return gRes({ error: "not found" }, 404);
  } catch (e) { return gRes({ error: "Google couldn't be reached. Try again." }, 502); }
}
