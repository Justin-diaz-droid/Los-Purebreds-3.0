// Builds public/purest/index.html (the "Purest" proxy browser) from purest/gust-upstream.html.
// Purest is a derivative of GUST by Nautilus Labs (AGPL-3.0, https://github.com/nautilus-os/GUST).
// Usage: node tools/build-purest.mjs
// To pull in a newer GUST: replace purest/gust-upstream.html with the new index.html and run this again.
// Every patch below must match exactly once, so the build fails loudly if upstream changes under it.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const src = readFileSync(new URL("../purest/gust-upstream.html", import.meta.url), "utf8");
let out = src;

function patch(name, from, to) {
  const n = out.split(from).length - 1;
  if (n !== 1) throw new Error(`patch "${name}" matched ${n} times (expected 1)`);
  out = out.replace(from, () => to);
}

/* 1. Name */
patch("title", "<title>GUST Browser</title>", "<title>Purest</title>");
patch("error title", "<title>Error - Gust Browser</title>", "<title>Error - Purest</title>");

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
  '<span class="gust-letter-G">P</span><span class="gust-letter-U">u</span><span class="gust-letter-S">r</span><span class="gust-letter-T">est</span>');
patch("version badge", ">v4.0</span>", ">based on GUST</span>");

/* 3. Visible text in the settings/markup area (text between > and < only, so no code or ids change) */
const bodyStart = out.indexOf("<body");
const markupEnd = out.indexOf('<script type="text/plain" id="gust-libcurl-src">');   // settings markup ends where the vendored libcurl begins
if (markupEnd < bodyStart) throw new Error("could not find end of markup");
let head = out.slice(0, bodyStart), body = out.slice(bodyStart, markupEnd), tail = out.slice(markupEnd);
const KEEP = /Nautilus|nautilus-os|team behind GUST|based on GUST/;       // credits must keep the GUST name
body = body.replace(/>([^<>]*\b(?:GUST\+?|Gust)\b[^<>]*)</g, (m, t) => KEEP.test(t) ? m : ">" + t.replace(/\bGUST(\+?)\b/g, "Purest$1").replace(/\bGust\b/g, "Purest") + "<");
out = head + body + tail;

patch("tour", "title: 'Welcome to GUST',\n                    body: 'A fast, private browser by Nautilus Labs.", "title: 'Welcome to Purest',\n                    body: 'A fast, private browser built on GUST by Nautilus Labs.");

/* 4. Turn off GUST's self-updater. It would download upstream GUST and replace Purest with it. */
patch("updater off", "async function checkForGustUpdates(manual = false) {", "async function checkForGustUpdates(manual = false) { return; /* Purest: updates come from the site, not from upstream GUST */");
patch("updater apply off", "async function applyGustUpdate(info) {", "async function applyGustUpdate(info) { return; /* Purest: disabled */");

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
  'The team behind GUST, which Purest is built on. Purest is free software under the <a href="https://www.gnu.org/licenses/agpl-3.0.html" target="_blank" rel="noopener" style="color:var(--ac);">AGPL-3.0</a>; the source is at <a href="/purest/source/" style="color:var(--ac);">/purest/source/</a> and <a href="https://github.com/nautilus-os/GUST" target="_blank" rel="noopener" style="color:var(--ac);">GUST upstream</a>.');

mkdirSync(new URL("../public/purest/source/", import.meta.url), { recursive: true });
writeFileSync(new URL("../public/purest/index.html", import.meta.url), out);

/* AGPL-3.0: offer the corresponding source to everyone who uses the site */
writeFileSync(new URL("../public/purest/source/gust-upstream.html", import.meta.url), src);
writeFileSync(new URL("../public/purest/source/build-purest.mjs", import.meta.url), readFileSync(new URL(import.meta.url)));
writeFileSync(new URL("../public/purest/source/LICENSE.txt", import.meta.url), readFileSync(new URL("../purest/LICENSE-AGPL-3.0", import.meta.url)));
writeFileSync(new URL("../public/purest/source/index.html", import.meta.url),
`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Purest source</title>
<body style="font:16px/1.6 system-ui;max-width:640px;margin:40px auto;padding:0 16px">
<h1>Purest source code</h1>
<p>Purest is a modified copy of <a href="https://github.com/nautilus-os/GUST">GUST</a> by Nautilus Labs, licensed under the GNU AGPL-3.0.</p>
<ul>
<li><a href="gust-upstream.html">gust-upstream.html</a> &ndash; the unmodified GUST file Purest starts from</li>
<li><a href="build-purest.mjs">build-purest.mjs</a> &ndash; the script that turns it into Purest (every change is listed in it)</li>
<li><a href="LICENSE.txt">LICENSE.txt</a> &ndash; AGPL-3.0</li>
</ul>
<p><a href="../">Back to Purest</a></p>`);
console.log(`purest: ${src.length} -> ${out.length} characters`);
