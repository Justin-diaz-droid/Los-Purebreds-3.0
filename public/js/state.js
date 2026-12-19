// state.js - the one shared place for what the page knows (who I am, who is online, chat, boards) and a tiny event bus.

// Saved on this device only. Every key is prefixed so it can't clash with other sites.
export const ls = {
  get(k, d = "") { try { const v = localStorage.getItem("pb_" + k); return v === null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("pb_" + k, v); } catch {} },
  del(k) { try { localStorage.removeItem("pb_" + k); } catch {} },
  json(k, d) { try { return JSON.parse(ls.get(k, "")) ?? d; } catch { return d; } },
};

export const S = {
  me: null,            // { name, role }  once the room accepted us
  online: false,       // is the room connection open and signed in
  roster: [],          // [{ n, r, c, f, v }]  name, role, bubble color, font, picture version
  msgs: [],            // chat messages (public and my private ones)
  docs: {},            // boards that were loaded: docs.gallery = [{ id, ts, by, d }]
  typing: {},          // name -> time of the last typing signal
  unread: {},          // thread key -> count ("" is the public chat, otherwise a lowercase name)
  thread: "",          // which chat is open: "" = everyone, or a lowercase name for a private chat
};

const bus = new EventTarget();
export const on = (type, fn) => { const h = (e) => fn(e.detail); bus.addEventListener(type, h); return () => bus.removeEventListener(type, h); };
export const emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));

// A random id for this browser, used so a ban can follow the browser and not just the name.
export function deviceId() {
  let d = ls.get("dev");
  if (!/^[a-z0-9]{16,40}$/.test(d)) {
    d = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 24);
    ls.set("dev", d);
  }
  return d;
}

export const isMod = () => !!S.me && (S.me.role === "mod" || S.me.role === "owner");
export const isOwner = () => !!S.me && S.me.role === "owner";
export const sameName = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
