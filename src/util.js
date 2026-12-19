// Small helpers shared by every server file.

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export const json = (obj, status = 200, extra = {}) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });

export const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const sha256 = async (s) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));

export const safeEq = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

// Strips control characters, trims and cuts to n characters.
export const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);

export const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12);

// Owner login. The owner's password becomes a token in the owner's browser (PBKDF2, see public/js/net.js);
// the server keeps only ADMIN_VERIFIER = sha256("pbv:" + token) as a secret. Make it with tools/make-owner-key.mjs.
export async function ownerOk(env, token) {
  const v = String(env.ADMIN_VERIFIER || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(v) || typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) return false;
  return safeEq(await sha256("pbv:" + token), v);
}

export const roomCode = (env) => String(env.ROOM_CODE || "lospurebro").trim().toLowerCase();

// Only data: pictures are accepted from browsers (they are stored in the database), never remote links.
export const IMG_RE = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
export const okImg = (s, max) => typeof s === "string" && s.length <= max && IMG_RE.test(s);

// A tiny per-key rate limiter kept in memory (best effort: it resets when the object is evicted).
export function limiter() {
  const hits = new Map();
  return (key, max, windowMs) => {
    const now = Date.now();
    const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (arr.length >= max) { hits.set(key, arr); return true; }
    arr.push(now);
    hits.set(key, arr);
    if (hits.size > 3000) hits.clear();
    return false;
  };
}
