// Builds public/proxybred/index.html (the "ProxyBred" proxy browser) from proxybred/gust-upstream.html.
// ProxyBred is a derivative of GUST by Nautilus Labs (AGPL-3.0, https://github.com/nautilus-os/GUST).
// Usage: node tools/build-proxybred.mjs
// To pull in a newer GUST: replace proxybred/gust-upstream.html with the new index.html and run this again.
// Every patch below must match exactly once, so the build fails loudly if upstream changes under it.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { zipSync } from "fflate";

const src = readFileSync(new URL("../proxybred/gust-upstream.html", import.meta.url), "utf8");
let out = src;

function patch(name, from, to) {
  const n = out.split(from).length - 1;
  if (n !== 1) throw new Error(`patch "${name}" matched ${n} times (expected 1)`);
  out = out.replace(from, () => to);
}

/* 1. Name */
patch("title", "<title>GUST Browser</title>", "<title>ProxyBred</title>");
patch("error title", "<title>Error - Gust Browser</title>", "<title>Error - ProxyBred</title>");

/* 1b. Default WISP relay. Upstream uses a third-party public server; ProxyBred uses yours when one is set.
   Set it in proxybred/wisp-url.txt (one line, like wss://proxybred-wisp.onrender.com/wisp/) or with the PROXYBRED_WISP env var. Empty = keep GUST's default. */
import { existsSync } from "node:fs";
const wispFile = new URL("../proxybred/wisp-url.txt", import.meta.url);
const WISP = (process.env.PROXYBRED_WISP || (existsSync(wispFile) ? readFileSync(wispFile, "utf8") : "")).trim();
if (WISP) {
  if (!/^wss?:\/\/.+\/$/.test(WISP)) throw new Error("WISP url must start with wss:// (or ws://) and end with /");
  patch("default wisp", 'const DEFAULT_WISP = "wss://wisp.freewisp.org/";', `const DEFAULT_WISP = ${JSON.stringify(WISP)};`);
}

/* 2. New-tab logo: G U S T -> P u r est, and the version badge */
patch("logo letters",
  '<span class="gust-letter-G">G</span><span class="gust-letter-U">U</span><span class="gust-letter-S">S</span><span class="gust-letter-T">T</span>',
  '<span class="gust-letter-G">Pro</span><span class="gust-letter-U">xy</span><span class="gust-letter-S">Bre</span><span class="gust-letter-T">d</span>');
patch("version badge", ">v4.0</span>", "></span>");

/* 3. Visible text in the settings/markup area (text between > and < only, so no code or ids change) */
const bodyStart = out.indexOf("<body");
const markupEnd = out.indexOf('<script type="text/plain" id="gust-libcurl-src">');   // settings markup ends where the vendored libcurl begins
if (markupEnd < bodyStart) throw new Error("could not find end of markup");
let head = out.slice(0, bodyStart), body = out.slice(bodyStart, markupEnd), tail = out.slice(markupEnd);
const KEEP = /Nautilus|nautilus-os|team behind GUST|based on GUST/;       // credits must keep the GUST name
body = body.replace(/>([^<>]*\b(?:GUST\+?|Gust)\b[^<>]*)</g, (m, t) => KEEP.test(t) ? m : ">" + t.replace(/\bGUST(\+?)\b/g, "ProxyBred$1").replace(/\bGust\b/g, "ProxyBred") + "<");
out = head + body + tail;

patch("tour", "title: 'Welcome to GUST',\n                    body: 'A fast, private browser by Nautilus Labs.", "title: 'Welcome to ProxyBred',\n                    body: 'A fast, private browser built on GUST by Nautilus Labs.");

/* 4. Turn off GUST's self-updater. It would download upstream GUST and replace ProxyBred with it. */
patch("updater off", "async function checkForGustUpdates(manual = false) {", "async function checkForGustUpdates(manual = false) { return; /* ProxyBred: updates come from the site, not from upstream GUST */");
patch("updater apply off", "async function applyGustUpdate(info) {", "async function applyGustUpdate(info) { return; /* ProxyBred: disabled */");

/* 4b. Faster start: don't spend the relay on background chatter before the person has asked for anything.
   GUST Link (Drop / watch party) normally connects to 3 public MQTT servers and looks up your IP at startup; it still connects the moment its panel is opened.
   The AI model list is only fetched when the AI sidebar is first opened. */
patch("no background link", "setTimeout(() => { ensureOnline(); broadcastPresence(); }, 2500);", "/* ProxyBred: GUST Link connects when its panel is opened, not at startup */");
patch("lazy ai models", "setTimeout(_loadAIModels, 0);", "aiBtn.addEventListener('click', () => _loadAIModels(), { once: true }); /* ProxyBred: load the model list on first open */");

/* 5. Hide the Updates card in Settings -> About, and add the AGPL notice */
/* the real page head ends at the first </head>; later ones sit inside strings for generated pages */
const hi = out.indexOf("</head>");
out = out.slice(0, hi) +
`<style id="proxybred-css">
#settingsAutoUpdateSwitch,#settingsCheckUpdateBtn,#settingsApplyUpdateBtn,#settingsUpdateStatus,#settingsUpdateCurrentInfo,#gustUpdateToast{display:none!important}
.settings-section[data-section="about"] .settings-card:first-child{display:none!important}
</style>
` + out.slice(hi);
patch("credit line", "The team behind GUST",
  'The team behind GUST, which ProxyBred is built on. ProxyBred is free software under the <a href="https://www.gnu.org/licenses/agpl-3.0.html" target="_blank" rel="noopener" style="color:var(--ac);">AGPL-3.0</a>; the source is in <a href="/proxybred/source.zip" style="color:var(--ac);">/proxybred/source.zip</a> and <a href="https://github.com/nautilus-os/GUST" target="_blank" rel="noopener" style="color:var(--ac);">GUST upstream</a>.');

/* 6a. GUST's security policy only allows inline and blob: code. Scramjet's scripts, service worker and frames come from this site. */
const csp = out.match(/<meta http-equiv="Content-Security-Policy"[^>]*>/)[0];
patch("csp", csp, csp.replace(/; (connect-src|script-src|frame-src|child-src|worker-src|img-src) /g, "; $1 'self' ").replace("media-src blob: data:;", "media-src 'self' blob: data: https: http:;")); /* media-src was missed: pages GUST shows in blob frames inherit it and could not play audio/video files */

/* 6. Scramjet first, GUST as the fallback. The layer lives in proxybred/proxybred-sj.js; these patches connect it. */
patch("sj navigate", "                // ── Smart Pool: pick the highest-scoring server(s).",
`                if (window.ProxyBredSJ && method === "GET" && /^https?:/i.test(url)) {
                    const usedSj = await ProxyBredSJ.open(initiatorTabId, url, tabCtrl.signal);
                    if (tabCtrl.signal.aborted) return;
                    if (usedSj) {
                        pendingFrameLoads.delete(initiatorTabId);
                        if (initiatorTabId === activeTabId) { hideOverlay(); setStatus("idle", "Ready"); }
                        return;
                    }
                } else if (window.ProxyBredSJ) ProxyBredSJ.drop(initiatorTabId);

                // ── Smart Pool: pick the highest-scoring server(s).`);

patch("sj tab switch", "                    const isLiveLoaded = targetFrame.dataset.loaded === '1'",
`                    if (window.ProxyBredSJ && ProxyBredSJ.has(tabId, tab.url)) {
                        hideOverlay();
                        updateSecurityChip(tab.url);
                        updateBookmarkButton();
                        ProxyBredSJ.sync();
                        return;
                    }
                    const isLiveLoaded = targetFrame.dataset.loaded === '1'`);

patch("sj host", "            function updateTabUrl(url) {",
`            window.addEventListener('DOMContentLoaded', () => window.ProxyBredSJ && ProxyBredSJ.init({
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
patch("engine default", "ls.getItem('gust:engine:v1') || 'ddg'; } catch { return 'ddg'; }", "(ls.getItem('proxybred:engine-moved') || ls.getItem('purest:engine-moved')) ? (ls.getItem('gust:engine:v1') || 'ddgHtml') : (ls.setItem('proxybred:engine-moved', '1'), ls.setItem('gust:engine:v1', 'ddgHtml'), 'ddgHtml'); } catch { return 'ddgHtml'; }");
patch("engine reset", "selectedEngine = 'ddg';\n                            try { ls.setItem('gust:engine:v1', 'ddg'); }", "selectedEngine = 'ddgHtml';\n                            try { ls.setItem('gust:engine:v1', 'ddgHtml'); }");
patch("engine fallback", 'const key = selectedEngine || "ddg";', 'const key = selectedEngine || "ddgHtml";');
patch("no discord favorite", "favorites = raw ? JSON.parse(raw) : [{ url: DISCORD_INTERNAL, name: 'Discord' }];", "favorites = (raw ? JSON.parse(raw) : []).filter(f => f.url !== DISCORD_INTERNAL);");
patch("tour favorite text", " Discord Anywhere — a full Discord client built into GUST — comes pinned by default.", "");
for (const id of ["ntWallpaperBtn", "ntGithubBtn", "ntDiscordBtn"]) {
  const step = out.match(new RegExp(`[ \\t]*\\{\\s*target: '#${id}',[^}]*\\},\\n`));
  patch("tour " + id, step[0], "");
}

/* 11. DuckDuckGo redirect links (both engines, new tabs and the address bar) */
patch("ddg links", "url = normUrl(url);\n                if (!url) {", "url = normUrl(url);\n                if (url && window.ProxyBredSJ) url = ProxyBredSJ.unwrap(url);\n                if (!url) {");

/* 11. DuckDuckGo result links point at a redirect page (duckduckgo.com/l/?uddg=...). Go straight to the real address. */
patch("unwrap ddg", "                const redirectPolicy = SITE_POLICIES.find(policy =>\n                    policy.action === 'redirect'",
  "                url = proxyBredUnwrap(url);\n                const redirectPolicy = SITE_POLICIES.find(policy =>\n                    policy.action === 'redirect'");
patch("unwrap fn", "            function updateTabUrl(url) {", `            function proxyBredUnwrap(url) {
                try {
                    const u = new URL(url);
                    const to = u.searchParams.get('uddg');
                    if (/(^|\\.)duckduckgo\\.com$/.test(u.hostname) && u.pathname === '/l/' && /^https?:/i.test(to)) return to;
                } catch {}
                return url;
            }

            function updateTabUrl(url) {`);
patch("sj link host", "                parent: () => document.querySelector('.view'),", "                parent: () => document.querySelector('.view'),\n                unwrap: proxyBredUnwrap,\n                newTab: url => createTab(url),");

/* 7. Top Hat Club look (concept A): near-black, cream and brass, Fraunces serif for the wordmark, the mascot and the slogan.
   Colors, type and layout only. GUST's optional skins and custom colors still override it. */
patch("newtab mascot", '<div class="nt-brand" style="position:relative;">', '<img class="pb-mascot" src="/assets/mascot_logo.png?v=20261221" alt="" width="118" height="118">\n                        <div class="nt-brand" style="position:relative;">');
patch("newtab slogan", '<div class="nt-search">', '<div class="pb-slogan">Browse like a gentleman.</div>\n                        <div class="nt-search">');
const THEME = `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,700&family=Inter:wght@400;500;600&display=swap">
<style id="proxybred-theme">
#ntWallpaperBtn,#ntGithubBtn,#ntDiscordBtn,#gustCredit{display:none!important}
:root{--bg0:#0e0d0c;--bg1:#1a1816;--bg2:#141210;--bg3:#26221c;--bg-elevated:#141210;--surface:rgba(255,236,200,.07);--surface2:rgba(255,236,200,.13);--bd:#3a342a;--bd2:#4a4030;--tx:#f6e7c4;--tx2:#d8ccb2;--tx3:#a89d86;--ac:#d9b26a;--ac2:#e7c887;--ok:#7fd6a4;--ui:Inter,-apple-system,'Segoe UI',Roboto,sans-serif}
::selection{background:rgba(217,178,106,.3)}
html:not([data-skin]) .titlebar{background:var(--bg2);border-bottom:1px solid #2c271f;align-items:flex-end;padding:6px 14px 0}
html:not([data-skin]) .titlebar::before{content:"";flex:none;width:30px;height:30px;align-self:center;margin-right:4px;border-radius:50%;background:url(/assets/proxybred_logo.png?v=20261221) center/cover}
html:not([data-skin]) .navbar{background:var(--bg3);border-bottom:1px solid #2c271f;box-shadow:none}
html:not([data-skin]) .bookmarks-bar{background:var(--bg2);border-color:#2c271f}
html:not([data-skin]) .tab{border-radius:10px 10px 0 0;border-color:transparent;background:var(--bg1);color:var(--tx3);font-weight:500}
html:not([data-skin]) .tab:hover{background:var(--bg3);color:var(--tx)}
html:not([data-skin]) .tab.active{background:var(--bg3);border-color:transparent;color:var(--tx);box-shadow:inset 0 2px 0 var(--ac)}
html:not([data-skin]) .nav-btn,html:not([data-skin]) .tool-btn,html:not([data-skin]) .omni-btn{border-radius:50%}
html:not([data-skin]) .nav-btn:hover,html:not([data-skin]) .tool-btn:hover{background:#2a2620;color:var(--tx)}
html:not([data-skin]) .omnibox{background:var(--bg0);border:1px solid var(--bd);border-radius:999px}
html:not([data-skin]) .omnibox:focus-within{border-color:var(--ac)}
html:not([data-skin]) .omni-btn.go{background:var(--ac);color:#1a1305}
html:not([data-skin]) .status-pill{border-radius:999px;background:var(--bg1);border:1px solid var(--bd)}
html:not([data-skin]) .nt-bg{background:radial-gradient(ellipse at 50% 0%,#2a2214 0%,#0e0d0c 62%)!important}
html:not([data-skin]) .nt-content{justify-content:flex-start;padding-top:48px;gap:0}
html:not([data-skin]) .pb-mascot{order:0;width:118px;height:118px;object-fit:contain}
html:not([data-skin]) .nt-brand{order:1;font-family:Fraunces,Georgia,serif;font-weight:700;font-size:72px;line-height:1.1;margin-top:6px;color:var(--tx)}
html:not([data-skin]) .nt-brand .gust-icon-anim,html:not([data-skin]) .nt-brand .gust-badge-anim{display:none}
html:not([data-skin]) .nt-brand>span{letter-spacing:-.01em!important}
html:not([data-skin]) .nt-brand [class^="gust-letter"]{color:var(--tx);background:none;-webkit-text-fill-color:var(--tx);animation:none}
html:not([data-skin]) .pb-slogan{order:2;font-family:Fraunces,Georgia,serif;font-style:italic;font-size:17px;color:var(--ac);margin-top:10px}
html:not([data-skin]) .nt-overlay{background:none!important}
html:not([data-skin]) .nt-header{position:static;order:3;margin-top:18px;padding:0;justify-content:center;gap:12px;width:auto}
html:not([data-skin]) .nt-date{font-size:14px;font-weight:500;color:var(--tx2)}
html:not([data-skin]) .nt-time{font-size:22px;font-weight:600}
html:not([data-skin]) .nt-search{order:4;margin-top:18px;background:var(--bg1);border:1px solid var(--bd2);border-radius:999px;max-width:560px}
html:not([data-skin]) .nt-search button#ntSearchBtn{background:var(--ac);color:#1a1305;border-radius:50%}
html:not([data-skin]) .nt-favorites{order:5;margin-top:30px}
html:not([data-skin]) .nt-fav-box{border-radius:18px;background:#1f1c18;border:1px solid var(--bd)}
html:not([data-skin]) .nt-fav-box:hover{border-color:var(--ac)}

/* Settings: same Top Hat Club look. Markup, ids and behavior are untouched. */
html:not([data-skin]) #settingsPage>div>div:first-child{background:#141210!important;border-right:1px solid #2c271f!important;width:244px!important;min-width:244px!important;backdrop-filter:none!important}
html:not([data-skin]) #settingsPage>div>div:first-child::before{content:"Settings";font-family:Fraunces,Georgia,serif;font-weight:700;font-size:22px;color:var(--tx);padding:0 24px 14px}
html:not([data-skin]) #settingsPage>div>div:nth-child(2){background:radial-gradient(ellipse at 60% 0%,#231b0e 0%,transparent 60%)}
html:not([data-skin]) .settings-nav-item{border-radius:999px;color:#cdbf9f;padding:9px 12px}
html:not([data-skin]) .settings-nav-item:hover{background:#26221c;color:var(--tx)}
html:not([data-skin]) .settings-nav-item.active{background:#2f281b;color:var(--tx);box-shadow:inset 0 0 0 1px #6b5a36}
html:not([data-skin]) .settings-nav-item.active i{color:var(--ac)}
html:not([data-skin]) .settings-section::before{font-family:Fraunces,Georgia,serif;font-weight:700;font-size:38px;line-height:1.1;color:var(--tx);margin-bottom:2px}
html:not([data-skin]) .settings-section[data-section="skins"]::before{content:"Skins"}
html:not([data-skin]) .settings-section[data-section="connection"]::before{content:"Connection"}
html:not([data-skin]) .settings-section[data-section="aiassistant"]::before{content:"AI Assistant"}
html:not([data-skin]) .settings-section[data-section="search"]::before{content:"Search"}
html:not([data-skin]) .settings-section[data-section="privacy"]::before{content:"Privacy"}
html:not([data-skin]) .settings-section[data-section="cache"]::before{content:"Cache"}
html:not([data-skin]) .settings-section[data-section="filesandmedia"]::before{content:"Files & Media"}
html:not([data-skin]) .settings-section[data-section="appearance"]::before{content:"Appearance"}
html:not([data-skin]) .settings-section[data-section="homescreen"]::before{content:"Home Screen"}
html:not([data-skin]) .settings-section[data-section="shortcuts"]::before{content:"Shortcuts"}
html:not([data-skin]) .settings-section[data-section="language"]::before{content:"Language"}
html:not([data-skin]) .settings-section[data-section="fallback"]::before{content:"Fallback"}
html:not([data-skin]) .settings-section[data-section="tutorial"]::before{content:"Tutorial"}
html:not([data-skin]) .settings-section[data-section="about"]::before{content:"About"}
html:not([data-skin]) .settings-card{background:#1a1816;border:1px solid var(--bd);border-radius:18px}
html:not([data-skin]) .settings-card-head{background:transparent;border-bottom:1px solid #2c271f;padding:14px 20px;font-family:Fraunces,Georgia,serif;font-size:17px;font-weight:500;color:var(--tx)}
html:not([data-skin]) .settings-card-body{padding:18px 20px 16px}
html:not([data-skin]) .settings-label{text-transform:none;letter-spacing:0;color:var(--tx2);font-size:12px}
html:not([data-skin]) .settings-input{background:var(--bg0);border:1px solid var(--bd2);border-radius:14px}
html:not([data-skin]) .settings-input:focus{border-color:var(--ac)}
html:not([data-skin]) .settings-btn-icon,html:not([data-skin]) .settings-engine-btn{border-radius:999px}
html:not([data-skin]) .settings-switch-track{background:var(--bg3);border-color:var(--bd2)}
html:not([data-skin]) .settings-switch.on .settings-switch-track{background:rgba(217,178,106,.25);border-color:var(--ac)}
html:not([data-skin]) #pbSsearch{padding:0 16px 12px;position:relative}
html:not([data-skin]) #pbSsearch input{width:100%;height:34px;box-sizing:border-box;border-radius:999px;background:var(--bg0);border:1px solid var(--bd2);color:var(--tx);padding:0 14px;font-size:13px;outline:none}
html:not([data-skin]) #pbSsearch input:focus{border-color:var(--ac)}
html:not([data-skin]) .pbs-res{position:absolute;left:12px;right:12px;top:40px;z-index:50;background:#1a1816;border:1px solid var(--bd2);border-radius:14px;padding:4px;box-shadow:0 12px 32px rgba(0,0,0,.5)}
html:not([data-skin]) .pbs-res button{display:block;width:100%;text-align:left;border:0;border-radius:10px;background:transparent;color:var(--tx);padding:7px 10px;font-size:12px;cursor:pointer}
html:not([data-skin]) .pbs-res button:hover,html:not([data-skin]) .pbs-res button:focus{background:#2f281b;outline:none}
html:not([data-skin]) .pbs-res small{display:block;color:var(--tx3);font-size:11px;margin-top:1px}
html:not([data-skin]) .pbs-res p{margin:0;padding:8px 10px;font-size:12px;color:var(--tx3)}
html:not([data-skin]) .pbs-flash{box-shadow:0 0 0 2px var(--ac)!important;transition:box-shadow .3s}
html:not([data-skin]) .settings-card button:not([class]){background:#26221c;color:var(--tx);border:1px solid var(--bd2);border-radius:999px;padding:7px 16px;cursor:pointer}
html:not([data-skin]) .settings-card button:not([class]):hover{border-color:var(--ac)}
html:not([data-skin]) .settings-switch-thumb{background:var(--tx3)}
html:not([data-skin]) .settings-switch.on .settings-switch-thumb{background:var(--ac)}
</style>\n`;


/* Search box for Settings: finds a card by its text in any section and jumps to it. Only reads the page; it changes no setting. */
const SSEARCH = `<script>document.addEventListener("DOMContentLoaded",()=>{
const nav=document.querySelector("#settingsPage nav");if(!nav)return;
const box=document.createElement("div");box.id="pbSsearch";
box.innerHTML='<input type="search" placeholder="Search settings" aria-label="Search settings" autocomplete="off"><div class="pbs-res" hidden></div>';
nav.parentNode.insertBefore(box,nav);
const inp=box.firstChild,res=box.lastChild,txt=e=>(e.textContent||"").replace(/\\s+/g," ").trim();
const close=()=>{res.hidden=true;res.innerHTML=""};
const go=(sec,card)=>{const n=document.querySelector('.settings-nav-item[data-section="'+sec+'"]');if(n)n.click();close();inp.value="";setTimeout(()=>{card.scrollIntoView({block:"center",behavior:"smooth"});card.classList.add("pbs-flash");setTimeout(()=>card.classList.remove("pbs-flash"),1400)},80)};
inp.addEventListener("input",()=>{const q=inp.value.trim().toLowerCase();close();if(q.length<2)return;
const out=[];document.querySelectorAll("#settingsPage .settings-section").forEach(sec=>{const name=txt(document.querySelector('.settings-nav-item[data-section="'+sec.dataset.section+'"]')||"")||sec.dataset.section;
sec.querySelectorAll(".settings-card").forEach(card=>{if(txt(card).toLowerCase().includes(q)){const h=card.querySelector(".settings-card-head");out.push({sec:sec.dataset.section,name,title:h?txt(h):name,card})}})});
res.hidden=false;if(!out.length){res.innerHTML="<p>Nothing found</p>";return}
out.slice(0,8).forEach(o=>{const b=document.createElement("button");b.type="button";b.textContent=o.title;const s=document.createElement("small");s.textContent=o.name;b.appendChild(s);b.onclick=()=>go(o.sec,o.card);res.appendChild(b)})});
inp.addEventListener("keydown",e=>{if(e.key==="Escape"){close();inp.value=""}else if(e.key==="Enter"){const f=res.querySelector("button");if(f)f.click()}});
});</script>\n`;

/* 8. Closing a tab waited for an animation that does not always run. Close after a short delay either way. */
patch("tab close", "tabEl.addEventListener('animationend', () => closeTab(tabId), { once: true });",
  "tabEl.addEventListener('animationend', () => closeTab(tabId), { once: true });\n                    setTimeout(() => closeTab(tabId), 150); /* closeTab ignores a tab that is already gone */");

/* 9. New-tab background when the person hasn't chosen one */
patch("default wallpaper", "ntBg.style.backgroundImage = WALLPAPER_GRADIENTS[0];\n                try {", `ntBg.style.backgroundImage = 'radial-gradient(ellipse at 50% 0%, #2a2214 0%, #0e0d0c 62%)';\n                try {`);

/* 12. No first-run tour, and no card in Settings to restart it */
patch("tour off", "function startTutorial(force = false) {", "function startTutorial(force = false) { return;");
const th = out.indexOf("</head>");
out = out.slice(0, th) + `<style>.settings-card:has(#restartTutorialBtn){display:none!important}</style>\n` + out.slice(th);

/* 13. The name everywhere a person can read it, and proxybred:// addresses. Internal ids and storage keys keep "gust".
   The AGPL credit in Settings -> About stays: GUST's authors must still be named. */
const credits = ["The team behind GUST, which ProxyBred is built on.", ">GUST upstream</a>"];
credits.forEach((c, i) => patch("keep credit " + i, c, `@@credit${i}@@`));
out = out.replace(/gust:(\\?\/\\?\/)/g, "proxybred:$1")
  .replace(/(?<![\/-])\b(?:GUST|Gust)\b(?!\/)/g, "ProxyBred")
  .replace(/ERR_INVALID_GUST_URL/g, "ERR_INVALID_PROXYBRED_URL")
  .replace(/ProxyBred Browser/g, "ProxyBred");
credits.forEach((c, i) => patch("restore credit " + i, `@@credit${i}@@`, c));
/* bookmarks and tabs saved with the old gust:// addresses */
const hs = out.indexOf("<head>") + 6;
out = out.slice(0, hs) + `<script>try{for(const k of Object.keys(localStorage))if(k.startsWith("gust:")){const v=localStorage.getItem(k);if(v.includes("gust://"))localStorage.setItem(k,v.split("gust://").join("proxybred://"))}}catch(e){}</script>` + out.slice(hs);

const headEnd = out.indexOf("</head>");
out = out.slice(0, headEnd) + ["sj/scramjet.js", "proxybred-sj.js"].map(f => `<script src="/proxybred/${f}"></script>\n`).join("") + THEME + SSEARCH + out.slice(headEnd);

const at = p => new URL("../" + p, import.meta.url);
const read = p => readFileSync(at(p));
const mw = "node_modules/@mercuryworkshop/";
mkdirSync(at("public/proxybred/sj/"), { recursive: true });
for (const [from, to] of [
  ["scramjet/dist/scramjet.js", "scramjet.js"],
  ["scramjet/dist/scramjet.wasm", "scramjet.wasm"],
  ["scramjet-controller/dist/controller.inject.js", "controller.inject.js"],
  ["libcurl-transport/dist/index.mjs", "libcurl-transport.mjs"],
]) copyFileSync(at(mw + from), at("public/proxybred/sj/" + to));

/* One file for the page: Scramjet's controller followed by our layer. */
writeFileSync(at("public/proxybred/proxybred-sj.js"), read(mw + "scramjet-controller/dist/controller.api.js") + "\n;\n" + read("proxybred/proxybred-sj.js"));
/* The service worker: Scramjet's worker code, then the request hand-off. */
writeFileSync(at("public/proxybred/sw.js"), read(mw + "scramjet-controller/dist/controller.sw.js") + `
;
addEventListener("fetch", (e) => {
  if ($scramjetController.shouldRoute(e)) e.respondWith($scramjetController.route(e));
});
`);
writeFileSync(at("public/proxybred/index.html"), out);

/* AGPL-3.0: offer the corresponding source to everyone who uses the site */
writeFileSync(at("public/proxybred/source.zip"), zipSync({
  "gust-upstream.html": read("proxybred/gust-upstream.html"),
  "build-proxybred.mjs": read("tools/build-proxybred.mjs"),
  "proxybred-sj.js": read("proxybred/proxybred-sj.js"),
  "package.json": read("package.json"),
  "LICENSE.txt": read("proxybred/LICENSE-AGPL-3.0"),
}));
console.log(`proxybred: ${src.length} -> ${out.length} characters`);
