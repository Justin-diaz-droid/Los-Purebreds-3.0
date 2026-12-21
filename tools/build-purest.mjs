// Builds public/purest/index.html (the "Purest" proxy browser) from purest/gust-upstream.html.
// Purest is a derivative of GUST by Nautilus Labs (AGPL-3.0, https://github.com/nautilus-os/GUST).
// Usage: node tools/build-purest.mjs
// To pull in a newer GUST: replace purest/gust-upstream.html with the new index.html and run this again.
// Every patch below must match exactly once, so the build fails loudly if upstream changes under it.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { zipSync } from "fflate";

const src = readFileSync(new URL("../purest/gust-upstream.html", import.meta.url), "utf8");
let out = src;

function patch(name, from, to) {
  const n = out.split(from).length - 1;
  if (n !== 1) throw new Error(`patch "${name}" matched ${n} times (expected 1)`);
  out = out.replace(from, () => to);
}

/* 1. Name */
patch("title", "<title>GUST Browser</title>", "<title>ProxyBred</title>");
patch("error title", "<title>Error - Gust Browser</title>", "<title>Error - ProxyBred</title>");

/* 1b. Default WISP relay. Upstream uses a third-party public server; Purest uses yours when one is set.
   Set it in purest/wisp-url.txt (one line, like wss://purest-wisp.onrender.com/wisp/) or with the PUREST_WISP env var. Empty = keep GUST's default. */
import { existsSync } from "node:fs";
const wispFile = new URL("../purest/wisp-url.txt", import.meta.url);
const WISP = (process.env.PUREST_WISP || (existsSync(wispFile) ? readFileSync(wispFile, "utf8") : "")).trim();
if (WISP) {
  if (!/^wss?:\/\/.+\/$/.test(WISP)) throw new Error("WISP url must start with wss:// (or ws://) and end with /");
  patch("default wisp", 'const DEFAULT_WISP = "wss://wisp.freewisp.org/";', `const DEFAULT_WISP = ${JSON.stringify(WISP)};`);
}

/* 2. New-tab logo: G U S T -> P u r est, and the version badge */
patch("logo letters",
  '<span class="gust-letter-G">G</span><span class="gust-letter-U">U</span><span class="gust-letter-S">S</span><span class="gust-letter-T">T</span>',
  '<span class="gust-letter-G">Pro</span><span class="gust-letter-U">xy</span><span class="gust-letter-S">Bre</span><span class="gust-letter-T">d</span>');
patch("version badge", ">v4.0</span>", ">based on GUST</span>");

/* 3. Visible text in the settings/markup area (text between > and < only, so no code or ids change) */
const bodyStart = out.indexOf("<body");
const markupEnd = out.indexOf('<script type="text/plain" id="gust-libcurl-src">');   // settings markup ends where the vendored libcurl begins
if (markupEnd < bodyStart) throw new Error("could not find end of markup");
let head = out.slice(0, bodyStart), body = out.slice(bodyStart, markupEnd), tail = out.slice(markupEnd);
const KEEP = /Nautilus|nautilus-os|team behind GUST|based on GUST/;       // credits must keep the GUST name
body = body.replace(/>([^<>]*\b(?:GUST\+?|Gust)\b[^<>]*)</g, (m, t) => KEEP.test(t) ? m : ">" + t.replace(/\bGUST(\+?)\b/g, "ProxyBred$1").replace(/\bGust\b/g, "ProxyBred") + "<");
out = head + body + tail;

patch("tour", "title: 'Welcome to GUST',\n                    body: 'A fast, private browser by Nautilus Labs.", "title: 'Welcome to ProxyBred',\n                    body: 'A fast, private browser built on GUST by Nautilus Labs.");

/* 4. Turn off GUST's self-updater. It would download upstream GUST and replace Purest with it. */
patch("updater off", "async function checkForGustUpdates(manual = false) {", "async function checkForGustUpdates(manual = false) { return; /* Purest: updates come from the site, not from upstream GUST */");
patch("updater apply off", "async function applyGustUpdate(info) {", "async function applyGustUpdate(info) { return; /* Purest: disabled */");

/* 4b. Faster start: don't spend the relay on background chatter before the person has asked for anything.
   GUST Link (Drop / watch party) normally connects to 3 public MQTT servers and looks up your IP at startup; it still connects the moment its panel is opened.
   The AI model list is only fetched when the AI sidebar is first opened. */
patch("no background link", "setTimeout(() => { ensureOnline(); broadcastPresence(); }, 2500);", "/* Purest: GUST Link connects when its panel is opened, not at startup */");
patch("lazy ai models", "setTimeout(_loadAIModels, 0);", "aiBtn.addEventListener('click', () => _loadAIModels(), { once: true }); /* Purest: load the model list on first open */");

/* 5. Hide the Updates card in Settings -> About, and add the AGPL notice */
/* the real page head ends at the first </head>; later ones sit inside strings for generated pages */
const hi = out.indexOf("</head>");
out = out.slice(0, hi) +
`<style id="purest-css">
#settingsAutoUpdateSwitch,#settingsCheckUpdateBtn,#settingsApplyUpdateBtn,#settingsUpdateStatus,#settingsUpdateCurrentInfo,#gustUpdateToast{display:none!important}
.settings-section[data-section="about"] .settings-card:first-child{display:none!important}
</style>
` + out.slice(hi);
patch("credit line", "The team behind GUST",
  'The team behind GUST, which ProxyBred is built on. ProxyBred is free software under the <a href="https://www.gnu.org/licenses/agpl-3.0.html" target="_blank" rel="noopener" style="color:var(--ac);">AGPL-3.0</a>; the source is in <a href="/purest/source.zip" style="color:var(--ac);">/purest/source.zip</a> and <a href="https://github.com/nautilus-os/GUST" target="_blank" rel="noopener" style="color:var(--ac);">GUST upstream</a>.');

/* 6a. GUST's security policy only allows inline and blob: code. Scramjet's scripts, service worker and frames come from this site. */
const csp = out.match(/<meta http-equiv="Content-Security-Policy"[^>]*>/)[0];
patch("csp", csp, csp.replace(/; (connect-src|script-src|frame-src|child-src|worker-src|img-src) /g, "; $1 'self' ").replace("media-src blob: data:;", "media-src 'self' blob: data: https: http:;")); /* media-src was missed: pages GUST shows in blob frames inherit it and could not play audio/video files */

/* 6. Scramjet first, GUST as the fallback. The layer lives in purest/purest-sj.js; these patches connect it. */
patch("sj navigate", "                // ── Smart Pool: pick the highest-scoring server(s).",
`                if (window.PurestSJ && method === "GET" && /^https?:/i.test(url)) {
                    const usedSj = await PurestSJ.open(initiatorTabId, url, tabCtrl.signal);
                    if (tabCtrl.signal.aborted) return;
                    if (usedSj) {
                        pendingFrameLoads.delete(initiatorTabId);
                        if (initiatorTabId === activeTabId) { hideOverlay(); setStatus("idle", "Ready"); }
                        return;
                    }
                } else if (window.PurestSJ) PurestSJ.drop(initiatorTabId);

                // ── Smart Pool: pick the highest-scoring server(s).`);

patch("sj tab switch", "                    const isLiveLoaded = targetFrame.dataset.loaded === '1'",
`                    if (window.PurestSJ && PurestSJ.has(tabId, tab.url)) {
                        hideOverlay();
                        updateSecurityChip(tab.url);
                        updateBookmarkButton();
                        PurestSJ.sync();
                        return;
                    }
                    const isLiveLoaded = targetFrame.dataset.loaded === '1'`);

patch("sj host", "            function updateTabUrl(url) {",
`            window.addEventListener('DOMContentLoaded', () => window.PurestSJ && PurestSJ.init({
                parent: () => document.querySelector('.view'),
                wisp: () => WISP,
                active: () => activeTabId,
                tab: id => tabs.find(t => t.id === id),
                log: text => log(text, 'info'),
                fallback: (id, url) => go(url, false, "GET", null, false, null, id),
                visit: (id, url) => go(url, true, "GET", null, false, null, id),
                titled: (id, title) => {
                    const t = tabs.find(x => x.id === id);
                    if (!t) return;
                    t.title = title;
                    if (id === activeTabId) setTabTitle(title);
                    renderTabs();
                },
                navigated: (id, url) => {
                    const t = tabs.find(x => x.id === id);
                    if (!t) return;
                    if (id !== activeTabId) { t.url = url; return; }
                    if (hist[histIdx] !== url) { hist = hist.slice(0, histIdx + 1); hist.push(url); histIdx = hist.length - 1; }
                    pageUrl = url;
                    urlInput.value = url;
                    updateNav();
                    updateTabUrl(url);
                    updateSecurityChip(url);
                }
            }));

            function updateTabUrl(url) {`);

/* 10. New tab: no corner buttons or credit line (the credit stays in Settings -> About; wallpaper is under Settings), no Discord favorite, DDG HTML by default */
patch("engine default", "ls.getItem('gust:engine:v1') || 'ddg'; } catch { return 'ddg'; }", "ls.getItem('purest:engine-moved') ? (ls.getItem('gust:engine:v1') || 'ddgHtml') : (ls.setItem('purest:engine-moved', '1'), ls.setItem('gust:engine:v1', 'ddgHtml'), 'ddgHtml'); } catch { return 'ddgHtml'; }");
patch("engine reset", "selectedEngine = 'ddg';\n                            try { ls.setItem('gust:engine:v1', 'ddg'); }", "selectedEngine = 'ddgHtml';\n                            try { ls.setItem('gust:engine:v1', 'ddgHtml'); }");
patch("engine fallback", 'const key = selectedEngine || "ddg";', 'const key = selectedEngine || "ddgHtml";');
patch("no discord favorite", "favorites = raw ? JSON.parse(raw) : [{ url: DISCORD_INTERNAL, name: 'Discord' }];", "favorites = (raw ? JSON.parse(raw) : []).filter(f => f.url !== DISCORD_INTERNAL);");
patch("tour favorite text", " Discord Anywhere — a full Discord client built into GUST — comes pinned by default.", "");
for (const id of ["ntWallpaperBtn", "ntGithubBtn", "ntDiscordBtn"]) {
  const step = out.match(new RegExp(`[ \\t]*\\{\\s*target: '#${id}',[^}]*\\},\\n`));
  patch("tour " + id, step[0], "");
}

/* 11. DuckDuckGo redirect links (both engines, new tabs and the address bar) */
patch("ddg links", "url = normUrl(url);\n                if (!url) {", "url = normUrl(url);\n                if (url && window.PurestSJ) url = PurestSJ.unwrap(url);\n                if (!url) {");

/* 11. DuckDuckGo result links point at a redirect page (duckduckgo.com/l/?uddg=...). Go straight to the real address. */
patch("unwrap ddg", "                const redirectPolicy = SITE_POLICIES.find(policy =>\n                    policy.action === 'redirect'",
  "                url = purestUnwrap(url);\n                const redirectPolicy = SITE_POLICIES.find(policy =>\n                    policy.action === 'redirect'");
patch("unwrap fn", "            function updateTabUrl(url) {", `            function purestUnwrap(url) {
                try {
                    const u = new URL(url);
                    const to = u.searchParams.get('uddg');
                    if (/(^|\\.)duckduckgo\\.com$/.test(u.hostname) && u.pathname === '/l/' && /^https?:/i.test(to)) return to;
                } catch {}
                return url;
            }

            function updateTabUrl(url) {`);
patch("sj link host", "                parent: () => document.querySelector('.view'),", "                parent: () => document.querySelector('.view'),\n                unwrap: purestUnwrap,\n                newTab: url => createTab(url),");

/* 7. Los Purebreds look: blue and black, pill tabs, the site's font and mascot. Colors and layout only. GUST's optional skins and custom colors still override it. */
const THEME = `<style id="purest-theme">
#ntWallpaperBtn,#ntGithubBtn,#ntDiscordBtn,#gustCredit{display:none!important}
:root{--bg0:#02050c;--bg1:#0c1526;--bg2:#060b16;--bg3:#132039;--bg-elevated:#060b16;--bd:#1b2a47;--bd2:#2a3f68;--tx:#f4f7ff;--tx2:#c3cfe6;--tx3:#93a4c4;--ac:#0a84ff;--ac2:#3a9dff;--ui:Inter,-apple-system,'Segoe UI',Roboto,sans-serif}
html:not([data-skin]) .titlebar,html:not([data-skin]) .navbar,html:not([data-skin]) .bookmarks-bar{background:var(--bg2);border-color:var(--bd)}
html:not([data-skin]) .tab{border-radius:999px;border-color:transparent;background:transparent;color:var(--tx3);font-weight:600}
html:not([data-skin]) .tab:hover{background:var(--bg1);color:var(--tx)}
html:not([data-skin]) .tab.active{background:var(--ac);border-color:var(--ac);color:#fff}
html:not([data-skin]) .tab.active .tab-close{color:#fff}
html:not([data-skin]) .omnibox{background:var(--bg1);border:1px solid var(--bd);border-radius:12px}
html:not([data-skin]) .omnibox:focus-within{border-color:var(--ac)}
html:not([data-skin]) .nt-brand .gust-icon-anim,html:not([data-skin]) .nt-brand .gust-badge-anim{display:none}
html:not([data-skin]) .nt-brand{font-weight:800;color:var(--tx)}
html:not([data-skin]) .nt-brand::before{content:"";width:64px;height:64px;margin-right:14px;background:url(/assets/purest_logo.png?v=20261221) center/contain no-repeat}
html:not([data-skin]) .nt-brand [class^="gust-letter"]{color:#f4f7ff;background:none;-webkit-text-fill-color:#f4f7ff;letter-spacing:0}
html:not([data-skin]) .nt-search{background:rgba(12,21,38,.9);border:1px solid var(--bd);border-radius:14px}
</style>\n`;

/* 8. Closing a tab waited for an animation that does not always run. Close after a short delay either way. */
patch("tab close", "tabEl.addEventListener('animationend', () => closeTab(tabId), { once: true });",
  "tabEl.addEventListener('animationend', () => closeTab(tabId), { once: true });\n                    setTimeout(() => closeTab(tabId), 150); /* closeTab ignores a tab that is already gone */");

/* 9. New-tab background when the person hasn't chosen one */
patch("default wallpaper", "ntBg.style.backgroundImage = WALLPAPER_GRADIENTS[0];\n                try {", `ntBg.style.backgroundImage = 'url("/assets/wallpapers/lp_m3_motion.svg")';\n                try {`);

const headEnd = out.indexOf("</head>");
out = out.slice(0, headEnd) + ["sj/scramjet.js", "purest-sj.js"].map(f => `<script src="/purest/${f}"></script>\n`).join("") + THEME + out.slice(headEnd);

const at = p => new URL("../" + p, import.meta.url);
const read = p => readFileSync(at(p));
const mw = "node_modules/@mercuryworkshop/";
mkdirSync(at("public/purest/sj/"), { recursive: true });
for (const [from, to] of [
  ["scramjet/dist/scramjet.js", "scramjet.js"],
  ["scramjet/dist/scramjet.wasm", "scramjet.wasm"],
  ["scramjet-controller/dist/controller.inject.js", "controller.inject.js"],
  ["libcurl-transport/dist/index.mjs", "libcurl-transport.mjs"],
]) copyFileSync(at(mw + from), at("public/purest/sj/" + to));

/* One file for the page: Scramjet's controller followed by our layer. */
writeFileSync(at("public/purest/purest-sj.js"), read(mw + "scramjet-controller/dist/controller.api.js") + "\n;\n" + read("purest/purest-sj.js"));
/* The service worker: Scramjet's worker code, then the request hand-off. */
writeFileSync(at("public/purest/sw.js"), read(mw + "scramjet-controller/dist/controller.sw.js") + `
;
addEventListener("fetch", (e) => {
  if ($scramjetController.shouldRoute(e)) e.respondWith($scramjetController.route(e));
});
`);
writeFileSync(at("public/purest/index.html"), out);

/* AGPL-3.0: offer the corresponding source to everyone who uses the site */
writeFileSync(at("public/purest/source.zip"), zipSync({
  "gust-upstream.html": read("purest/gust-upstream.html"),
  "build-purest.mjs": read("tools/build-purest.mjs"),
  "purest-sj.js": read("purest/purest-sj.js"),
  "package.json": read("package.json"),
  "LICENSE.txt": read("purest/LICENSE-AGPL-3.0"),
}));
console.log(`purest: ${src.length} -> ${out.length} characters`);
