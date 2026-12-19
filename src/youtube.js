// PureTube (slim): trending and search through the official YouTube API when a YT_API_KEY secret is set,
// otherwise through public Invidious servers. Playing is done by the page with YouTube's own embedded player.
//   GET /api/yt/trending          -> { items: [...] }
//   GET /api/yt/search?q=...      -> { items: [...] }
//   GET /api/yt/thumb?id=...      -> the thumbnail picture
// Removed from the old version (see README "Placeholders"): streams, channels, comments, lyrics, Google sign-in.
import { json } from "./util.js";

// Public Invidious servers come and go. Edit this list, or set an INVIDIOUS variable (comma separated https:// addresses).
const INSTANCES = ["https://inv.nadeko.net", "https://invidious.nerdvpn.de", "https://yt.chocolatemoo53.com", "https://invidious.tiekoetter.com"];
const ID = /^[\w-]{11}$/;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const cache = new Map();

function bases(env) {
  const own = String(env.INVIDIOUS || "").split(",").map((s) => s.trim().replace(/\/+$/, "")).filter((s) => /^https:\/\/[\w.-]+(:\d+)?$/.test(s));
  return own.length ? own : INSTANCES;
}

// Asks every Invidious server at once and takes the first good answer; answers are remembered for 5 minutes.
async function invidious(env, path) {
  const hit = cache.get(path);
  if (hit && hit.until > Date.now()) return hit.data;
  const ctls = [];
  const tries = bases(env).map(async (base) => {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 6000);
    ctls.push(ctl);
    try {
      const r = await fetch(base + path, { signal: ctl.signal, headers: { "user-agent": UA, accept: "application/json" } });
      if (!r.ok) throw new Error("status " + r.status);
      const j = await r.json();
      if (!Array.isArray(j)) throw new Error("bad answer");
      return { j, ctl };
    } finally { clearTimeout(timer); }
  });
  let data = null;
  try { const won = await Promise.any(tries); data = won.j; ctls.forEach((c) => c !== won.ctl && c.abort()); } catch {}
  if (cache.size > 100) cache.clear();
  cache.set(path, { data, until: Date.now() + (data ? 300000 : 20000) });
  return data;
}

const fromInvidious = (v) => v && v.type !== "channel" && v.type !== "playlist" && ID.test(v.videoId || "")
  ? { id: v.videoId, title: String(v.title || "").slice(0, 200), author: String(v.author || "").slice(0, 80), len: +v.lengthSeconds || 0, views: +v.viewCount || 0 } : null;

function fromOfficial(v) {
  const id = typeof v.id === "string" ? v.id : v.id && v.id.videoId;
  if (!ID.test(id || "")) return null;
  const s = v.snippet || {};
  return { id, title: String(s.title || "").slice(0, 200), author: String(s.channelTitle || "").slice(0, 80), len: 0, views: +(v.statistics && v.statistics.viewCount) || 0 };
}

async function official(env, what, params) {
  const r = await fetch("https://www.googleapis.com/youtube/v3/" + what + "?" + new URLSearchParams(params), {
    headers: { "x-goog-api-key": String(env.YT_API_KEY).trim() }, signal: AbortSignal.timeout(6000),
  });
  if (!r.ok) throw new Error("YouTube API " + r.status);
  return (await r.json()).items || [];
}

export async function ytApi(request, url, env) {
  if (request.method !== "GET") return json({ error: "method" }, 405);
  const op = url.pathname.slice("/api/yt/".length);
  const cacheHead = { "cache-control": "public, max-age=300" };

  if (op === "thumb") {
    const id = url.searchParams.get("id") || "";
    if (!ID.test(id)) return new Response("bad id", { status: 400 });
    const r = await fetch("https://i.ytimg.com/vi/" + id + "/mqdefault.jpg", { cf: { cacheTtl: 86400, cacheEverything: true } });
    if (!r.ok) return new Response("not found", { status: 404 });
    return new Response(r.body, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400" } });
  }

  if (op === "trending" || op === "search") {
    const q = (url.searchParams.get("q") || "").trim().slice(0, 120);
    if (op === "search" && !q) return json({ items: [] });
    if (env.YT_API_KEY) {
      try {
        const rows = op === "trending"
          ? await official(env, "videos", { part: "snippet,statistics", chart: "mostPopular", regionCode: "US", maxResults: "30" })
          : await official(env, "search", { part: "snippet", type: "video", maxResults: "30", safeSearch: "strict", q });
        return json({ items: rows.map(fromOfficial).filter(Boolean) }, 200, op === "trending" ? cacheHead : {});
      } catch {}   // fall through to Invidious
    }
    const path = op === "trending" ? "/api/v1/trending?region=US" : "/api/v1/search?type=video&q=" + encodeURIComponent(q);
    const list = await invidious(env, path);
    if (!list) return json({ error: "unavailable" }, 502);
    return json({ items: list.map(fromInvidious).filter(Boolean).slice(0, 30) }, 200, op === "trending" ? cacheHead : {});
  }
  return json({ error: "not found" }, 404);
}
