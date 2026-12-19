// Link Checker: "is this site up?" as seen from Cloudflare (not from the visitor's network).
//   GET /api/linkcheck?u=https://example.com -> {"up":true,"status":200,"ms":120,"host":"example.com","finalHost":"example.com"}
// The page compares this with its own test from the visitor's network: up here but unreachable there = something on
// that network is blocking it. Only public http(s) sites on port 80/443 are tried; the page body is never read.
import { json } from "./util.js";

const TIMEOUT = 6000;

function badHost(h) {
  h = h.toLowerCase().replace(/\.$/, "");
  if (!h.includes(".") || h.length > 253) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(":") || h.startsWith("[")) return true;
  return /(^|\.)(localhost|local|internal|lan|home|corp|test|invalid|example)$/.test(h);
}

export async function linkCheck(request, url) {
  if (request.method !== "GET") return json({ error: "GET only" }, 405);
  let target;
  try { target = new URL(url.searchParams.get("u") || ""); } catch { return json({ error: "bad link" }, 400); }
  if (!/^https?:$/.test(target.protocol) || target.username || target.password || badHost(target.hostname) ||
      (target.port && target.port !== "80" && target.port !== "443") || target.href.length > 2000) {
    return json({ error: "that kind of link can't be checked" }, 400);
  }
  const started = Date.now();
  const once = (method) => fetch(target.href, {
    method, redirect: "follow", signal: AbortSignal.timeout(TIMEOUT),
    headers: { "User-Agent": "Mozilla/5.0 (compatible; LinkChecker/1.0)", Accept: "text/html,*/*;q=0.8" },
  });
  try {
    let r = await once("HEAD");
    if ([400, 403, 405, 501].includes(r.status)) { try { r.body?.cancel(); } catch {} r = await once("GET"); }
    try { r.body?.cancel(); } catch {}
    let finalHost = target.hostname;
    try { finalHost = new URL(r.url).hostname; } catch {}
    return json({ up: true, status: r.status, ms: Date.now() - started, host: target.hostname, finalHost });
  } catch (e) {
    const timeout = e && (e.name === "TimeoutError" || e.name === "AbortError");
    return json({ up: false, status: null, ms: Date.now() - started, host: target.hostname, reason: timeout ? "timeout" : "unreachable" });
  }
}
