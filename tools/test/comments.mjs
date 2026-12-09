// Worker check for read-only comments with a pretend YouTube. Run: node tools/test/comments.mjs
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../../src/worker.js", import.meta.url), "utf8").replace('import { DurableObject } from "cloudflare:workers";', "class DurableObject {}");
const worker = (await import("data:text/javascript;base64," + Buffer.from(src).toString("base64"))).default;
globalThis.fetch = async u => String(u).includes("videoId=offoffoffof")
  ? new Response(JSON.stringify({ error: { errors: [{ reason: "commentsDisabled" }] } }), { status: 403 })
  : new Response(JSON.stringify({ nextPageToken: "n", items: [{ snippet: { totalReplyCount: 1, topLevelComment: { snippet: { authorDisplayName: "@a", textDisplay: "hi", likeCount: 2, publishedAt: "2026-01-01T00:00:00Z" } } }, replies: { comments: [{ snippet: { authorDisplayName: "@b", textDisplay: "yo" } }] } }] }));
const get = async (id, env = { YT_API_KEY: "k" }) => (await worker.fetch(new Request("https://s.test/api/yt/comments?id=" + id), env, {})).json();
let bad = 0; const check = (n, ok) => { console.log((ok ? "PASS " : "FAIL ") + n); if (!ok) bad++; };
const j = await get("abcdefghijk"); check("comments and replies come through", j.comments[0].t === "hi" && j.comments[0].replies[0].t === "yo" && j.next === "n");
check("turned-off comments are explained", /turned off/.test((await get("offoffoffof")).why));
check("a missing key is explained", /YT_API_KEY/.test((await get("abcdefghijk", {})).why));
process.exit(bad ? 1 : 0);
