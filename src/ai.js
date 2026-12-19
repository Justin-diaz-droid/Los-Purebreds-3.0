// AI chat through Cloudflare Workers AI (the "AI" binding in wrangler.jsonc, no API key needed).
//   GET  /api/ai  -> { ok, models: [{id, label, vision}] }  or 503 when the binding is missing
//   POST /api/ai  { model, messages: [{role, content, images?}] } -> server-sent events ({"response": "..."} pieces)
// Model names come from https://developers.cloudflare.com/workers-ai/models/ - if a button stops working, swap its id here.
import { json, limiter } from "./util.js";

const MODELS = {
  fast: { label: "Fast · Llama 3.1 8B", cf: "@cf/meta/llama-3.1-8b-instruct-fast" },
  smart: { label: "Smart · Llama 3.3 70B", cf: "@cf/meta/llama-3.3-70b-instruct-fp8-fast" },
  llama4: { label: "Llama 4 Scout (sees pictures)", cf: "@cf/meta/llama-4-scout-17b-16e-instruct", vision: true },
};
const SYSTEM = "You are a helpful assistant on a group chat website. Answer clearly and accurately, show short working for math, and keep answers concise unless asked for detail. You cannot browse the internet, so say so if asked about live information, and say when you are unsure.";
const hit = limiter();
const IMG = /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/;

export async function aiApi(request, env) {
  const NOAI = "The AI isn't set up on this Worker yet. Add the AI binding in wrangler.jsonc and redeploy.";
  if (request.method === "GET") {
    return env.AI ? json({ ok: true, models: Object.entries(MODELS).map(([id, m]) => ({ id, label: m.label, vision: !!m.vision })) }) : json({ error: NOAI }, 503);
  }
  if (request.method !== "POST") return json({ error: "method" }, 405);
  let body; try { body = await request.json(); } catch { return json({ error: "Bad request." }, 400); }
  let msgs = (Array.isArray(body.messages) ? body.messages : []).slice(-12)
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.slice(0, 20000), images: m.images }));
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") return json({ error: "Ask a question first." }, 400);
  const pics = (Array.isArray(msgs.at(-1).images) ? msgs.at(-1).images : []).filter((u) => typeof u === "string" && u.length < 2_800_000 && IMG.test(u)).slice(0, 3);
  let id = MODELS[body.model] ? body.model : "fast";
  if (pics.length && !MODELS[id].vision) id = "llama4";
  const wire = msgs.map((m, i) => i === msgs.length - 1 && pics.length
    ? { role: "user", content: [{ type: "text", text: m.content }, ...pics.map((url) => ({ type: "image_url", image_url: { url } }))] }
    : { role: m.role, content: m.content });
  if (hit(request.headers.get("CF-Connecting-IP") || "x", 8, 60000)) return json({ error: "Slow down a little. Try again in a minute." }, 429);
  if (!env.AI) return json({ error: NOAI }, 503);
  try {
    const out = await env.AI.run(MODELS[id].cf, { messages: [{ role: "system", content: SYSTEM }, ...wire], max_tokens: 2048, stream: true });
    if (out && typeof out.getReader === "function") return new Response(out, { headers: { "content-type": "text/event-stream", "cache-control": "no-store" } });
    return json({ response: String((out && out.response) || "") });
  } catch {
    return json({ error: "The AI service is busy or unavailable right now. Try again in a moment." }, 502);
  }
}
