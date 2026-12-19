// net.js - the connection to the room (WebSocket) and the small HTTP helpers.
import { S, ls, emit, on, deviceId, sameName } from "./state.js";
import { toast } from "./ui.js";

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
async function pbkdf2(text, salt) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(text), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 100000 }, key, 256));
}
// What the server gets instead of the password. Salted with the name, so two people with the same password differ.
// What the old site sent to log in: sha256("pb1:" + password). Still accepted for accounts that were imported from it.
export const legacyCred = async (password) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("pb1:" + password)));
export const derive = (name, password) => pbkdf2(password, "pbacct:" + String(name).toLowerCase());
// Same derivation the old site used for the owner password, so an existing ADMIN_VERIFIER keeps working.
export const ownerToken = (password) => pbkdf2(password, "pbadmin-v2");

export async function api(path, body) {
  const r = await fetch(path, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  let j = null; try { j = await r.json(); } catch {}
  if (!r.ok) throw new Error((j && j.error) || "Something went wrong (" + r.status + ").");
  return j;
}

let ws = null, creds = null, retry = 0, timer = null, ping = null, stopped = true, joined = false;

export function connect(c) {
  creds = c; stopped = false; retry = 0; open();
}
export function disconnect() {
  stopped = true; clearTimeout(timer); clearInterval(ping);
  if (ws) { try { ws.close(1000, "bye"); } catch {} }
  ws = null; S.online = false; joined = false;
}
export const send = (o) => { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(o)); return true; } return false; };

function open() {
  clearTimeout(timer);
  joined = false;
  const proto = location.protocol === "https:" ? "wss" : "ws";
  try { ws = new WebSocket(`${proto}://${location.host}/ws?room=main`); } catch { return later(); }
  const mine = ws;
  ws.onopen = () => {
    send({ t: "join", name: creds.name, auth: creds.auth || undefined, legacy: creds.legacy || undefined, dev: deviceId(), owner: ls.get("owner") || undefined });
    clearInterval(ping); ping = setInterval(() => { if (mine.readyState === 1) mine.send("ping"); }, 25000);
  };
  ws.onmessage = (e) => { if (e.data === "pong") return; let m; try { m = JSON.parse(e.data); } catch { return; } handle(m); };
  ws.onclose = () => {
    if (mine !== ws) return;
    clearInterval(ping);
    const was = S.online; S.online = false; emit("status", false);
    if (!stopped) { if (was) toast("Connection lost. Reconnecting…"); later(); }
  };
}
function later() { retry++; timer = setTimeout(open, Math.min(15000, 800 * 2 ** Math.min(retry, 5))); }

function upsert(coll, item) {
  const list = S.docs[coll] || (S.docs[coll] = []), i = list.findIndex((x) => x.id === item.id);
  if (i >= 0) list[i] = item; else list.push(item);
}
const threadOf = (m) => (m.dm ? (sameName(m.n, S.me.name) ? m.dm : m.n.toLowerCase()) : "");

function handle(m) {
  switch (m.t) {
    case "hello":
      S.me = m.you; S.roster = m.roster; S.msgs = m.msgs; S.online = true; joined = true; retry = 0;
      for (const coll of Object.keys(S.docs)) send({ t: "need", coll });   // after a reconnect, refresh the boards that are open
      emit("hello"); emit("status", true); emit("roster"); emit("msgs"); break;
    case "roster": S.roster = m.list; emit("roster"); break;
    case "msg": {
      S.msgs.push(m.m); if (S.msgs.length > 600) S.msgs.shift();
      const th = threadOf(m.m);
      if (!sameName(m.m.n, S.me.name) && !(location.hash === "#/chat" && S.thread === th && !document.hidden)) S.unread[th] = (S.unread[th] || 0) + 1;
      emit("msg", m.m); emit("unread"); break;
    }
    case "edit": { const i = S.msgs.findIndex((x) => x.id === m.m.id); if (i >= 0) S.msgs[i] = m.m; emit("msgs"); break; }
    case "del": S.msgs = S.msgs.filter((x) => x.id !== m.id); emit("msgs"); break;
    case "cleared": S.msgs = S.msgs.filter((x) => x.dm); emit("msgs"); break;
    case "typing": S.typing[m.n] = Date.now(); emit("typing"); break;
    case "docs": S.docs[m.coll] = m.items; emit("docs:" + m.coll); break;
    case "put": if (S.docs[m.coll]) { upsert(m.coll, m.item); emit("docs:" + m.coll, m.item); } break;
    case "rm": if (S.docs[m.coll]) { S.docs[m.coll] = S.docs[m.coll].filter((x) => x.id !== m.id); emit("docs:" + m.coll, { removed: m.id }); } break;
    case "scare": emit("scare"); break;
    case "bans": emit("bans", m.list); break;
    case "err":
      if (!joined) { stopped = true; emit("authfail", m.msg); } else toast(m.msg, true);
      break;
    case "banned": case "kicked":
      stopped = true; emit("blocked", { banned: m.t === "banned", msg: m.msg || (m.t === "banned" ? "You are banned from this room." : "You were kicked.") }); break;
  }
}

// Asks the room for a board once; after that live updates keep it fresh.
export function needBoard(coll) { if (!S.docs[coll]) S.docs[coll] = []; send({ t: "need", coll }); }

on("status", (up) => { const el = document.getElementById("online"); if (el) el.classList.toggle("off", !up); });
