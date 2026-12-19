// Store: one Durable Object that keeps accounts, bans, profile pictures and bug reports.
// Chat rooms talk to it through the RPC methods (login, ban, ...); browsers use the HTTP routes at the bottom.
import { DurableObject } from "cloudflare:workers";
import { json, sha256, clean, okImg, ownerOk, roomCode, limiter } from "./util.js";

const NAME_RE = /^[\w .-]{3,12}$/;
const AUTH_RE = /^[0-9a-f]{64}$/;   // what the browser derives from the password (the password itself never leaves it)
const DEV_RE = /^[a-z0-9]{16,40}$/;

export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.hit = limiter();
    this.sql.exec(`CREATE TABLE IF NOT EXISTS user (
      lc TEXT PRIMARY KEY, name TEXT NOT NULL, auth TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'member',
      made INTEGER NOT NULL, fails INTEGER NOT NULL DEFAULT 0, lock INTEGER NOT NULL DEFAULT 0,
      avatar TEXT NOT NULL DEFAULT '', av INTEGER NOT NULL DEFAULT 0, color TEXT NOT NULL DEFAULT '', font TEXT NOT NULL DEFAULT '', dev TEXT NOT NULL DEFAULT '')`);
    this.sql.exec("CREATE TABLE IF NOT EXISTS ban (k TEXT PRIMARY KEY, name TEXT NOT NULL, ts INTEGER NOT NULL)");
    this.sql.exec(`CREATE TABLE IF NOT EXISTS bug (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, name TEXT NOT NULL,
      title TEXT NOT NULL, body TEXT NOT NULL, info TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending')`);
  }

  // ---------- RPC (called by the chat room) ----------
  isBanned(lc, dev) {
    return this.sql.exec("SELECT 1 FROM ban WHERE k = ? OR k = ?", "n:" + lc, dev ? "d:" + dev : "n:").toArray().length > 0;
  }

  async login(name, auth, dev) {
    const lc = String(name).toLowerCase();
    if (!NAME_RE.test(name) || !AUTH_RE.test(auth)) return { err: "Wrong name or password." };
    if (this.isBanned(lc, dev)) return { err: "You are banned from this room.", banned: true };
    const u = this.sql.exec("SELECT * FROM user WHERE lc = ?", lc).toArray()[0];
    const now = Date.now();
    if (u && u.lock > now) return { err: "Too many wrong tries. Wait 10 minutes." };
    if (!u || (await sha256("pbu:" + auth)) !== u.auth) {
      if (u) {
        const f = u.fails + 1;
        this.sql.exec("UPDATE user SET fails = ?, lock = ? WHERE lc = ?", f >= 8 ? 0 : f, f >= 8 ? now + 600000 : 0, lc);
      }
      return { err: "Wrong name or password." };
    }
    this.sql.exec("UPDATE user SET fails = 0, dev = ? WHERE lc = ?", dev || u.dev, lc);
    return { name: u.name, role: u.role, av: u.av, color: u.color, font: u.font };
  }

  setProfile(name, p) {
    const lc = String(name).toLowerCase();
    const u = this.sql.exec("SELECT av FROM user WHERE lc = ?", lc).toArray()[0];
    if (!u) return null;
    let av = u.av;
    if (p.avatar !== undefined) {
      if (p.avatar !== "" && !okImg(p.avatar, 150000)) return null;
      av = Date.now();
      this.sql.exec("UPDATE user SET avatar = ?, av = ? WHERE lc = ?", p.avatar, p.avatar ? av : 0, lc);
      if (!p.avatar) av = 0;
    }
    if (p.color !== undefined) this.sql.exec("UPDATE user SET color = ? WHERE lc = ?", /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : "", lc);
    if (p.font !== undefined) this.sql.exec("UPDATE user SET font = ? WHERE lc = ?", clean(p.font, 20), lc);
    const r = this.sql.exec("SELECT av, color, font FROM user WHERE lc = ?", lc).toArray()[0];
    return { av: r.av, color: r.color, font: r.font };
  }

  setRole(name, role) {
    if (role !== "mod" && role !== "member") return false;
    this.sql.exec("UPDATE user SET role = ? WHERE lc = ?", role, String(name).toLowerCase());
    return true;
  }

  ban(name) {
    const lc = String(name).toLowerCase(), now = Date.now();
    this.sql.exec("INSERT OR REPLACE INTO ban (k, name, ts) VALUES (?, ?, ?)", "n:" + lc, lc, now);
    const u = this.sql.exec("SELECT dev FROM user WHERE lc = ?", lc).toArray()[0];
    if (u && u.dev) this.sql.exec("INSERT OR REPLACE INTO ban (k, name, ts) VALUES (?, ?, ?)", "d:" + u.dev, lc, now);
  }

  unban(name) { this.sql.exec("DELETE FROM ban WHERE name = ?", String(name).toLowerCase()); }

  banList() { return this.sql.exec("SELECT DISTINCT name FROM ban ORDER BY name").toArray().map((r) => r.name); }

  // ---------- HTTP (called from the browser through the Worker) ----------
  async fetch(request) {
    const url = new URL(request.url);
    const origin = request.headers.get("origin");
    if (request.method === "POST" && origin && origin !== url.origin) return json({ error: "not allowed" }, 403);
    if (url.pathname.startsWith("/api/avatar/")) return this.avatarRoute(url);
    if (url.pathname.startsWith("/api/acct/")) return this.acctRoute(request, url);
    if (url.pathname.startsWith("/api/bugs/")) return this.bugRoute(request, url);
    return json({ error: "not found" }, 404);
  }

  avatarRoute(url) {
    const lc = decodeURIComponent(url.pathname.slice("/api/avatar/".length)).toLowerCase();
    const r = this.sql.exec("SELECT avatar FROM user WHERE lc = ?", lc).toArray()[0];
    const m = r && /^data:(image\/[a-z]+);base64,(.+)$/.exec(r.avatar);
    if (!m) return new Response("none", { status: 404 });
    const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
    return new Response(bytes, { headers: { "content-type": m[1], "cache-control": "public, max-age=31536000, immutable" } });
  }

  async acctRoute(request, url) {
    const op = url.pathname.slice("/api/acct/".length);
    if (request.method !== "POST") return json({ error: "method" }, 405);
    let b; try { b = await request.json(); } catch { return json({ error: "Bad request." }, 400); }
    const ip = request.headers.get("cf-connecting-ip") || "?";
    const name = clean(b.name, 12), auth = String(b.auth || "");
    if (op === "signup") {
      if (this.hit("su:" + ip, 8, 3600000)) return json({ error: "Too many sign-ups. Try again later." }, 429);
      if (String(b.code || "").trim().toLowerCase() !== roomCode(this.env)) return json({ error: "That room code isn't right." }, 403);
      if (!NAME_RE.test(name)) return json({ error: "Pick a username of 3 to 12 letters, numbers, spaces, dots or dashes." }, 400);
      if (!AUTH_RE.test(auth)) return json({ error: "Something went wrong." }, 400);
      const dev = DEV_RE.test(b.dev || "") ? b.dev : "";
      if (this.isBanned(name.toLowerCase(), dev)) return json({ error: "You are banned from this room." }, 403);
      if (this.sql.exec("SELECT 1 FROM user WHERE lc = ?", name.toLowerCase()).toArray().length) return json({ error: "That username is already taken." }, 409);
      this.sql.exec("INSERT INTO user (lc, name, auth, made, dev) VALUES (?, ?, ?, ?, ?)", name.toLowerCase(), name, await sha256("pbu:" + auth), Date.now(), dev);
      return json({ ok: true, name });
    }
    if (op === "login") {   // lets the login screen say "wrong password" before opening the chat connection
      if (this.hit("li:" + ip, 30, 600000)) return json({ error: "Too many tries. Wait a few minutes." }, 429);
      const r = await this.login(name, auth, DEV_RE.test(b.dev || "") ? b.dev : "");
      return r.err ? json({ error: r.err }, 401) : json({ ok: true, name: r.name, role: r.role });
    }
    return json({ error: "not found" }, 404);
  }

  // Bug reports: everyone can read and send; only the owner (by token) can accept / deny / mark fixed / delete.
  async bugRoute(request, url) {
    const op = url.pathname.slice("/api/bugs/".length);
    const ip = request.headers.get("cf-connecting-ip") || "?";
    if (op === "list" && request.method === "GET") {
      return json({ items: this.sql.exec("SELECT id, at, name, title, body, info, status FROM bug ORDER BY id DESC LIMIT 200").toArray() });
    }
    if (request.method !== "POST") return json({ error: "method" }, 405);
    let b; try { b = await request.json(); } catch { return json({ error: "Bad request." }, 400); }
    if (op === "add") {
      const title = clean(b.title, 120), body = clean(b.body, 3000), name = clean(b.name, 24) || "Someone", info = clean(b.info, 400);
      if (title.length < 3) return json({ error: "Give the bug a short title." }, 400);
      if (body.length < 10) return json({ error: "Describe what went wrong (at least a sentence)." }, 400);
      if (this.hit("bug:" + ip, 5, 3600000)) return json({ error: "That's a lot of reports. Try again in a bit." }, 429);
      this.sql.exec("INSERT INTO bug (at, name, title, body, info) VALUES (?, ?, ?, ?, ?)", Date.now(), name, title, body, info);
      this.sql.exec("DELETE FROM bug WHERE id NOT IN (SELECT id FROM bug ORDER BY id DESC LIMIT 400)");
      return json({ ok: true });
    }
    if (op === "decide") {
      if (this.hit("bugpw:" + ip, 10, 900000)) return json({ error: "Too many wrong tries. Wait 15 minutes." }, 429);
      if (!(await ownerOk(this.env, b.token))) return json({ error: "Owner login needed." }, 403);
      const id = +b.id | 0, act = String(b.act || "");
      if (!this.sql.exec("SELECT 1 FROM bug WHERE id = ?", id).toArray().length) return json({ error: "That report is gone." }, 404);
      if (act === "delete") this.sql.exec("DELETE FROM bug WHERE id = ?", id);
      else {
        const to = { accept: "accepted", deny: "denied", fixed: "fixed", reopen: "pending" }[act];
        if (!to) return json({ error: "Unknown action." }, 400);
        this.sql.exec("UPDATE bug SET status = ? WHERE id = ?", to, id);
      }
      return json({ ok: true });
    }
    return json({ error: "not found" }, 404);
  }
}
