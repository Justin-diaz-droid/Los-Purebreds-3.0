// Worker check for timed lyrics with a pretend LRCLIB. Run: node tools/test/lyrics.mjs
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../../src/worker.js", import.meta.url), "utf8").replace('import { DurableObject } from "cloudflare:workers";', "class DurableObject {}");
const worker = (await import("data:text/javascript;base64," + Buffer.from(src).toString("base64"))).default;
const seen = [];
globalThis.fetch = async u => {
  u = String(u); seen.push(u);
  if (u.includes("/api/get?") && u.includes("Hello")) return new Response(JSON.stringify({ trackName: "Hello", artistName: "Adele", duration: 295, plainLyrics: "a\nb", syncedLyrics: "[00:12.50] Hello\n[00:20.00]\n[01:05.5] It's me\n[00:01.00][00:30.00] twice" }));
  if (u.includes("/api/get?")) return new Response("{}", { status: 404 });
  if (u.includes("/api/search?")) return new Response(JSON.stringify([{ plainLyrics: "only plain", duration: 100 }, { syncedLyrics: "[00:05.00] found by search", duration: 101, trackName: "S", artistName: "Z" }]));
  return new Response("no", { status: 500 });
};
const get = async q => (await worker.fetch(new Request("https://s.test/api/yt/lyrics?" + q), {}, {})).json();
let bad = 0; const check = (n, ok) => { console.log((ok ? "PASS " : "FAIL ") + n); if (!ok) bad++; };
const j = await get("title=" + encodeURIComponent("Adele - Hello (Official Music Video)") + "&artist=Adele&dur=295");
check("timed lines parsed and sorted", j.synced.length === 5 && j.synced[0][0] === 1 && j.synced[0][1] === "twice" && j.synced[2][0] === 20 && j.synced[2][1] === "" && j.synced[3][0] === 30 && j.synced[4][0] === 65.5 && j.synced[4][1] === "It's me");
check("title cleaned for lookup", seen[0].includes("track_name=Hello") && seen[0].includes("artist_name=Adele") && seen[0].includes("duration=295"));
check("plain text kept", j.plain === "a\nb");
const k = await get("title=Nothing%20Here&artist=Someone&dur=101");
check("falls back to search and takes the timed match", k.synced.length === 1 && k.synced[0][1] === "found by search");
check("no title is an empty answer", (await get("")).synced.length === 0);
process.exit(bad ? 1 : 0);
