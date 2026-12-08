// Worker checks for Google sign-in with a pretend Google. Run: node tools/test/google.mjs
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../../src/worker.js", import.meta.url), "utf8")
  .replace('import { DurableObject } from "cloudflare:workers";', "class DurableObject {}");
const worker = (await import("data:text/javascript;base64," + Buffer.from(src).toString("base64"))).default;
let approved = false, revoked = 0, dead = false;
const J = (o, status = 200) => new Response(JSON.stringify(o), { status });
globalThis.fetch = async (u, o = {}) => {
  u = String(u); const f = o.body instanceof URLSearchParams ? o.body : null;
  if (u.endsWith("/device/code")) return J({ device_code: "dev", user_code: "ABCD-EFGH", verification_url: "https://www.google.com/device", expires_in: 1800, interval: 5 });
  if (u.endsWith("/token") && f.get("grant_type") === "refresh_token") return dead ? J({ error: "invalid_grant" }, 400) : J({ access_token: "at" });
  if (u.endsWith("/token")) return approved ? J({ access_token: "at", refresh_token: "SECRET-REFRESH" }) : J({ error: "authorization_pending" }, 428);
  if (u.endsWith("/revoke")) { revoked++; return J({}); }
  if (u.includes("/channels?")) return J({ items: [{ snippet: { title: "Test Person" } }] });
  if (u.includes("/subscriptions?")) return u.includes("pageToken") ? J({ items: [{ snippet: { title: "B", resourceId: { channelId: "UC" + "b".repeat(22) } } }] })
    : J({ nextPageToken: "2", items: [{ snippet: { title: "A", resourceId: { channelId: "UC" + "a".repeat(22) } } }] });
  if (u.includes("/videos?")) return J({ items: [{ id: "abcdefghijk", snippet: { title: "Liked one", channelTitle: "A" }, contentDetails: { duration: "PT3M" } }] });
  throw new Error("unexpected " + u);
};
const env = { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" };
async function call(op, { body, cookie, user = "alice", origin = "https://site.test", e = env, method } = {}) {
  const h = {}; if (user) h["x-pt-user"] = user; if (cookie) h.cookie = cookie; if (origin) h.origin = origin;
  const m = method || (["start", "poll", "signout"].includes(op) ? "POST" : "GET");
  const r = await worker.fetch(new Request("https://site.test/api/google/" + op, { method: m, headers: h, body: body ? JSON.stringify(body) : undefined }), e, {});
  return { status: r.status, j: await r.json(), set: r.headers.get("set-cookie"), cors: r.headers.get("access-control-allow-origin") };
}
let bad = 0; const check = (name, ok) => { console.log((ok ? "PASS " : "FAIL ") + name); if (!ok) bad++; };
check("not set up without the two secrets", (await call("status", { e: {} })).j.ready === false);
check("other websites are refused", (await call("start", { origin: "https://evil.test" })).status === 403);
check("requests without the chat-name header are refused", (await call("status", { user: "" })).status === 403);
const s = await call("start"); check("start gives a code and Google's page", s.j.code === "ABCD-EFGH" && s.j.url === "https://www.google.com/device" && !JSON.stringify(s.j).includes('"dev"'));
check("waits until approved", (await call("poll", { body: { ticket: s.j.ticket } })).j.pending === true);
check("a made-up ticket is refused", (await call("poll", { body: { ticket: "AAAA" } })).status === 400);
check("another chat name can't use the ticket", (await call("poll", { body: { ticket: s.j.ticket }, user: "bob" })).status === 400);
approved = true; const p = await call("poll", { body: { ticket: s.j.ticket } });
check("signs in", p.j.signedIn && p.j.name === "Test Person");
check("cookie is HttpOnly, Secure, SameSite=Strict", /HttpOnly; Secure; SameSite=Strict/.test(p.set));
check("Google token is never readable by the page", !JSON.stringify(p.j).includes("SECRET") && !p.set.includes("SECRET"));
check("no cross-site access headers", p.cors === null);
const cookie = p.set.split(";")[0];
check("status sees the sign-in", (await call("status", { cookie, origin: "" })).j.signedIn === true);
check("another chat name doesn't see it", (await call("status", { cookie, user: "bob" })).j.signedIn === false);
check("a sign-in cookie can't be used as a ticket", (await call("poll", { body: { ticket: cookie.slice(5) } })).status === 400);
const i = await call("import", { cookie }); check("import reads all subscription pages and likes", i.j.subs.length === 2 && i.j.liked[0].len === 180 && !i.j.missed.length);
const o = await call("signout", { cookie }); check("sign out revokes and clears", revoked === 1 && /pt_g=;.*Max-Age=0/.test(o.set));
dead = true; const d = await call("import", { cookie }); check("an ended sign-in clears the cookie", d.status === 401 && /Max-Age=0/.test(d.set));
process.exit(bad ? 1 : 0);
