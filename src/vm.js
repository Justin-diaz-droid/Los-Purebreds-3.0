// Linux tab (public/vm/): the v86 emulator, its BIOS files and the Alpine disc, passed through this site so the page
// never needs another host. Only these exact files can be asked for. The page checks the disc against its checksum.
const V86 = "https://cdn.jsdelivr.net/npm/v86@0.5.424/build/";
const V86_BIOS = "https://raw.githubusercontent.com/copy/v86/master/bios/";
const FILES = {
  "libv86.js": [V86 + "libv86.js", "text/javascript"],
  "v86.wasm": [V86 + "v86.wasm", "application/wasm"],
  "seabios.bin": [V86_BIOS + "seabios.bin", "application/octet-stream"],
  "vgabios.bin": [V86_BIOS + "vgabios.bin", "application/octet-stream"],
  "alpine.iso": ["https://dl-cdn.alpinelinux.org/alpine/v3.24/releases/x86/alpine-virt-3.24.2-x86.iso", "application/octet-stream"],
};

export async function vmFile(request, url, ctx) {
  const name = url.pathname.slice("/api/vm/".length);
  if (request.method !== "GET" || !Object.hasOwn(FILES, name)) return new Response("not found", { status: 404 });
  const [source, type] = FILES[name];
  const key = new Request(url.origin + url.pathname);
  const hit = await caches.default.match(key);
  if (hit) return hit;
  const r = await fetch(source);
  if (!r.ok) return new Response("could not fetch " + name, { status: 502 });
  const headers = { "Content-Type": type, "Cache-Control": "public, max-age=604800" };
  const length = r.headers.get("Content-Length");
  if (length && !r.headers.get("Content-Encoding")) headers["Content-Length"] = length;
  const out = new Response(r.body, { headers });
  ctx.waitUntil(caches.default.put(key, out.clone()).catch(() => {}));
  return out;
}
