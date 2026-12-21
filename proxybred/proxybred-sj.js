// ProxyBred's Scramjet layer (AGPL-3.0). Scramjet tabs get their own iframe laid over GUST's frame.
// Anything that fails returns false (or calls host.fallback), and GUST loads the page as before.
(() => {
  const BASE = "/proxybred/", PREFIX = BASE + "~/sj/";
  const SETUP_MS = 30000, PAGE_MS = 35000, RETRY_MS = 45000; // free relays can take ~30 s to wake
  const BAD = (s) => s === 403 || s === 429 || s >= 500;
  const SANDBOX = "allow-same-origin allow-scripts allow-forms allow-popups allow-modals allow-pointer-lock allow-downloads allow-presentation allow-storage-access-by-user-activation";
  const tabs = new Map();       // tab id -> entry
  const gustOnly = new Set();   // "tabId host" pairs that should use GUST this session
  let host, setup, Transport, controller, wisp, broken = "", brokenAt = 0;

  const within = (p, ms, what) => new Promise((ok, no) => {
    const t = setTimeout(() => no(new Error(what + " timed out")), ms);
    p.then((v) => { clearTimeout(t); ok(v); }, (e) => { clearTimeout(t); no(e); });
  });
  const key = (id, url) => { try { return id + " " + new URL(url).hostname; } catch { return id + " " + url; } };

  async function start() {
    if (!("serviceWorker" in navigator)) throw new Error("no service worker support");
    if (!window.$scramjet || !window.$scramjetController) throw new Error("Scramjet files did not load");
    // Listen before registering: on a first visit the worker can take over the page before we start waiting.
    const sw = navigator.serviceWorker;
    sw.getRegistration("/purest/").then(r => r && r.scope.endsWith("/purest/") && r.unregister()).catch(() => {});
    const tookOver = new Promise((r) => sw.addEventListener("controllerchange", r, { once: true }));
    const reg = await sw.register(BASE + "sw.js", { scope: BASE });
    await sw.ready;
    // Best effort only: the worker still serves Scramjet frames if it hasn't claimed this page yet.
    if (!sw.controller) await Promise.race([tookOver, new Promise((r) => setTimeout(r, 3000))]);
    Transport = (await import(BASE + "sj/libcurl-transport.mjs")).default;
    wisp = host.wisp();
    controller = new $scramjetController.Controller({
      serviceworker: reg.active,
      transport: new Transport({ wisp }),
      config: { prefix: PREFIX, scramjetPath: BASE + "sj/scramjet.js", injectPath: BASE + "sj/controller.inject.js", wasmPath: BASE + "sj/scramjet.wasm" },
    });
    await controller.wait();
  }

  function decode(entry) {
    try {
      const href = entry.el.contentWindow.location.href;
      if (!href.includes(PREFIX)) return null;
      return $scramjet.unrewriteUrl(href, entry.frame.context);
    } catch { return null; }
  }

  function drop(id) {
    const e = tabs.get(id);
    if (!e) return;
    tabs.delete(id);
    const i = controller.frames.indexOf(e.frame);
    if (i !== -1) controller.frames.splice(i, 1);
    e.box.remove();
  }

  function create(id) {
    const box = document.createElement("div");
    box.style.cssText = "position:absolute;inset:0;z-index:3;display:none;background:#fff";
    const el = document.createElement("iframe");
    el.setAttribute("sandbox", SANDBOX);
    el.setAttribute("allow", "clipboard-read *; clipboard-write *; fullscreen *; autoplay *; encrypted-media *; camera *; microphone *; gamepad *");
    el.style.cssText = "width:100%;height:100%;border:0;background:#fff;color-scheme:light";
    const chip = document.createElement("button");
    chip.textContent = "Use backup engine";
    chip.title = "This page is running on Scramjet. Reload it with the backup engine if it looks broken.";
    chip.style.cssText = "position:absolute;right:10px;bottom:10px;padding:6px 12px;border-radius:999px;border:1px solid var(--ac);background:#111c;color:#fff;font:12px system-ui;cursor:pointer;opacity:.75";
    box.append(el, chip);
    host.parent().appendChild(box);
    const entry = { id, box, el, frame: controller.createFrame(el), url: "", title: "", waiting: null, live: false, status: new Map() };

    const note = (request, status) => {
      if (!["iframe", "document", "frame"].includes(request.rawDestination) || (status >= 300 && status < 400)) return;
      let url = "";
      try { url = $scramjet.unrewriteUrl(request.rawUrl.href, entry.frame.context); } catch {}
      entry.status.set(url, status);
      if (entry.waiting) entry.waiting(!BAD(status), "HTTP " + status);
    };
    entry.frame.hooks.fetch.response && $scramjet.Plugin && (() => {
      const plugin = new $scramjet.Plugin("proxybred-watch");
      plugin.tap(entry.frame.hooks.fetch.response, (ctx, props) => note(ctx.request, props.response.status));
      plugin.tap(entry.frame.hooks.error.request, (ctx) => note({ rawDestination: ctx.rawrequest.destination, rawUrl: new URL(ctx.rawrequest.rawUrl) }, 599));
    })();

    // Later navigations (link clicks, form posts) that end badly also go to GUST.
    el.addEventListener("load", () => {
      if (!entry.live) return;
      const url = decode(entry);
      if (url && BAD(entry.status.get(url))) giveUp(id, url);
    });
    chip.onclick = () => giveUp(id, decode(entry) || entry.url);
    tabs.set(id, entry);
    return entry;
  }

  function giveUp(id, url) {
    gustOnly.add(key(id, url));
    drop(id);
    host.fallback(id, url);
  }

  // Resolves true once Scramjet has the page, false if the caller should use GUST.
  async function open(id, url, signal) {
    if (broken && Date.now() - brokenAt > RETRY_MS) { broken = ""; setup = null; }   // try Scramjet again after a while instead of giving up for the whole session
    if (broken || gustOnly.has(key(id, url))) { drop(id); return false; }
    try {
      await (setup ||= within(start(), SETUP_MS, "Scramjet setup"));
    } catch (e) {
      broken = e.message; brokenAt = Date.now(); setup = null;
      host.log("Scramjet unavailable (" + broken + "), using the backup engine");
      return false;
    }
    if (signal.aborted) return false;
    try {
      if (host.wisp() !== wisp) controller.setTransport(new Transport({ wisp: (wisp = host.wisp()) }));
      const entry = tabs.get(id) || create(id);
      entry.live = false;
      entry.url = url;
      entry.status.clear();
      entry.title = "";
      await within(new Promise((ok, no) => {
        entry.waiting = (good, why) => (good ? ok() : no(new Error(why)));
        signal.addEventListener("abort", () => no(new Error("stopped")), { once: true });
        entry.frame.go(url);
      }), PAGE_MS, "page load");
      entry.waiting = null;
      entry.live = true;
      sync();
      return true;
    } catch (e) {
      // A newer navigation in the same tab owns the frame now; leave it alone.
      if (tabs.get(id)?.url === url) drop(id);
      if (!signal.aborted) host.log("Scramjet could not load " + url + " (" + e.message + "), using the backup engine");
      return false;
    }
  }

  // DuckDuckGo result links point at a redirect page. Open the real address instead.
  function unwrap(url) {
    try {
      const u = new URL(url), t = u.searchParams.get("uddg");
      if (/(^|\.)duckduckgo\.com$/.test(u.hostname) && u.pathname === "/l/" && /^https?:/i.test(t)) return t;
    } catch {}
    return url;
  }

  // Catch the click itself, so a result that asks for a new window or the top frame still opens.
  function watchLinks(id, entry) {
    let doc;
    try { doc = entry.el.contentDocument; } catch { return; }
    if (!doc || doc.proxyBredWatched) return;
    doc.proxyBredWatched = true;
    doc.addEventListener("click", (ev) => {
      const a = ev.target.closest?.("a[href]");
      if (!a) return;
      let link = "";
      try { link = new URL(a.getAttribute("scramjet-attr-href") ?? a.href, entry.url).href; } catch { return; }
      const real = unwrap(link);
      if (real === link) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      host.visit(id, real);
    }, true);
  }

  // Open search-result and new-tab links inside ProxyBred.
  function onClick(entry, e) {
    const a = e.target.closest?.("a[href]");
    if (!a || (e.button !== 0 && e.button !== 1)) return;
    let url = a.href;
    try { if (url.includes(PREFIX)) url = $scramjet.unrewriteUrl(url, entry.frame.context); } catch { return; }
    if (!/^https?:/i.test(url)) return;
    const real = host.unwrap(url);
    const newTab = a.target === "_blank" || e.button === 1 || e.ctrlKey || e.metaKey;
    if (!newTab && real === url) return; // ordinary link: leave it to the page
    e.preventDefault();
    e.stopImmediatePropagation();
    if (newTab) host.newTab(real);
    else entry.frame.go(real);
  }

  function hookLinks(entry) {
    try {
      const doc = entry.el.contentDocument;
      if (!doc || doc === entry.hooked) return;
      entry.hooked = doc;
      for (const type of ["click", "auxclick"]) doc.addEventListener(type, (e) => onClick(entry, e), true);
    } catch {}
  }

  // GUST's own frames: open DuckDuckGo results from here, ahead of any handler inside the page.
  const gustDocs = new WeakSet();
  function hookGust() {
    for (const f of host.parent()?.querySelectorAll("iframe") || []) {
      if ([...tabs.values()].some((e) => e.el === f)) continue;
      let doc;
      try { doc = f.contentDocument; } catch { continue; }
      if (!doc?.defaultView || gustDocs.has(doc)) continue;
      gustDocs.add(doc);
      doc.defaultView.addEventListener("click", (ev) => {
        const a = ev.target.closest?.("a[href]");
        const id = host.active(), tab = host.tab(id);
        if (!a || !tab || ev.button !== 0) return;
        let link = "";
        try { link = new URL(a.getAttribute("href"), tab.url).href; } catch { return; }
        const real = unwrap(link);
        if (real === link) return;
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (ev.ctrlKey || ev.metaKey) host.newTab(real);
        else host.visit(id, real);
      }, true);
    }
  }

  // Show the right frame, and copy in-page navigation back to GUST's address bar.
  function sync() {
    hookGust();
    for (const [id, e] of tabs) {
      const tab = host.tab(id);
      if (!tab || !/^https?:/i.test(tab.url)) { drop(id); continue; }
      e.box.style.display = id === host.active() ? "block" : "none";
      if (!e.live) continue;
      hookLinks(e);
      watchLinks(id, e);
      const url = decode(e);
      let title = "";
      try { title = e.el.contentDocument.title; } catch {}
      if (url && url !== e.url) { e.url = url; host.navigated(id, url); }
      if (title && title !== e.title) { e.title = title; host.titled(id, title); }
    }
  }

  window.ProxyBredSJ = {
    unwrap,
    init(h) { host = h; setInterval(sync, 250); setup = within(start(), SETUP_MS, "Scramjet setup"); setup.catch(() => {}); },
    open, drop, sync,
    has: (id, url) => tabs.get(id)?.live && tabs.get(id).url === url,
  };
})();
