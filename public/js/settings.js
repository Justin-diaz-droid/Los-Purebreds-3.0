// settings.js - the Settings page, plus the code that applies the look (theme, wallpaper) and the panic key.
// This file is loaded at start-up (main.js) because the look has to be applied before anything is drawn.
import { S, ls, emit, isOwner } from "./state.js";
import { h, $, toast, modal, pickImage, avatar, FONTS } from "./ui.js";
import { send, ownerToken, api } from "./net.js";
import { PLACEHOLDERS, placeholder } from "./placeholders.js";
import { signOut } from "./login.js";

// ---------- wallpapers (files in assets/wallpapers) ----------
const WALLS = {
  art: ["Los Purebreds art", "lp_m3.svg"],
  motion: ["Los Purebreds art, moving", { slow: "lp_m3_motion_slow.svg", normal: "lp_m3_motion.svg", fast: "lp_m3_motion_fast.svg", turbo: "lp_m3_motion_turbo.svg" }],
  macos: ["macOS", "macos.svg"], windark: ["Windows 11 dark", "windows11_dark.svg"], winlight: ["Windows 11 light", "windows11_light.svg"],
  chromeos: ["ChromeOS", "chromeos.svg"], iosdark: ["iOS dark", "ios27_dark.jpg"], ioslight: ["iOS light", "ios27_light.jpg"],
};

// ---------- tab cloak: the tab looks like another page ----------
const CLOAKS = {
  docs: ["Google Docs", "Untitled document - Google Docs", "assets/favicon_docs.png", "assets/gdocs_logo.png"],
  canvas: ["Canvas", "Dashboard", "assets/favicon_canvas.png", "assets/favicon_canvas.png"],
  discord: ["Discord", "Discord | Friends", "assets/favicon_discord.svg", "assets/favicon_discord.svg"],
};
export const cloaked = () => !!CLOAKS[ls.get("cloak")];
export function applyCloak() {
  const c = CLOAKS[ls.get("cloak")], icon = document.querySelector('link[rel="icon"]');
  if (c) document.title = c[1];
  if (icon) icon.href = c ? c[2] : "assets/favicon.png";
}

// ---------- applying the look ----------
export function applyLook() {
  const root = document.documentElement;
  let theme = ls.get("theme", "dark");
  if (theme === "auto") theme = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  root.dataset.theme = theme;
  root.style.setProperty("--accent", /^#[0-9a-f]{6}$/i.test(ls.get("accent")) ? ls.get("accent") : "#0a84ff");
  root.style.setProperty("--dim", String((+ls.get("dim", "30") || 0) / 100));
  const wall = $("#wall"), kind = ls.get("wall", "art"), img = ls.get("wallimg");
  const file = kind === "motion" ? WALLS.motion[1][ls.get("wallspeed", "normal")] || WALLS.motion[1].normal : WALLS[kind] && WALLS[kind][1];
  wall.style.backgroundColor = kind === "color" ? ls.get("wallcolor", "#0b1020") : "";
  wall.style.backgroundImage = file ? `url("assets/wallpapers/${file}")` : kind === "image" && img ? `url("${img}")` : "none";
  document.body.classList.toggle("no-bar", ls.get("hidebar") === "1");
  applyCloak();
  emit("look");
}

// ---------- panic key: one key press jumps to another site ----------
const SITES = {
  "https://www.google.com/": "Google", "https://docs.google.com/document/": "Google Docs", "https://classroom.google.com/": "Google Classroom",
  "https://drive.google.com/": "Google Drive", "https://www.khanacademy.org/": "Khan Academy", "https://www.desmos.com/calculator": "Desmos", "https://www.wikipedia.org/": "Wikipedia",
};
export function initPanic() {
  addEventListener("keydown", (e) => {
    if (ls.get("pk") !== "1" || e.repeat) return;
    const want = ls.get("pkkey", "Escape");
    const combo = (e.ctrlKey ? "Ctrl+" : "") + (e.altKey ? "Alt+" : "") + (e.key.length === 1 ? e.key.toUpperCase() : e.key);
    if (combo !== want) return;
    const url = ls.get("pkurl", "https://www.google.com/");
    if (/^https:\/\//i.test(url)) location.replace(url);
  });
}

// ---------- the page ----------
const card = (title, ...body) => h("section", { class: "set-card glass" }, h("h3", null, title), body);
const checkbox = (label, key, on, after) => h("label", { class: "check" },
  h("input", { type: "checkbox", checked: ls.get(key, on ? "1" : "0") === "1", onchange: (e) => { ls.set(key, e.target.checked ? "1" : "0"); after && after(); } }), label);

export function mount(el) {
  const me = S.me, mineP = () => S.roster.find((p) => p.n === me.name) || {};

  // profile
  const pfp = h("div"), paintPfp = () => { pfp.replaceChildren(avatar(me.name, "l")); };
  paintPfp();
  const color = h("input", { type: "color", value: mineP().c || "#0a84ff", onchange: (e) => send({ t: "profile", color: e.target.value }) });
  const font = h("select", { onchange: (e) => send({ t: "profile", font: e.target.value }) },
    Object.entries(FONTS).map(([k, [label]]) => h("option", { value: k, selected: (mineP().f || "") === k }, label)));
  const profile = card("👤 Profile",
    h("div", { class: "row" }, pfp,
      h("button", { onclick: async () => { const d = await pickImage({ maxSide: 256, maxChars: 100000 }); if (d) { send({ t: "profile", avatar: d }); setTimeout(paintPfp, 700); } } }, "Choose picture"),
      h("button", { class: "ghost", onclick: () => { send({ t: "profile", avatar: "" }); setTimeout(paintPfp, 700); } }, "Remove")),
    h("label", { class: "field" }, "My bubble color (everyone sees it)", h("div", { class: "row" }, color,
      h("button", { class: "ghost small", onclick: () => { send({ t: "profile", color: "" }); color.value = "#0a84ff"; } }, "Use default"))),
    h("label", { class: "field" }, "My message font (everyone sees it)", font));

  // appearance
  const sel = (key, def, opts, after) => h("select", { onchange: (e) => { ls.set(key, e.target.value); applyLook(); after && after(); } },
    opts.map(([v, l]) => h("option", { value: v, selected: ls.get(key, def) === v }, l)));
  const wallRows = h("div", { class: "col" });
  const paintWall = () => {
    wallRows.replaceChildren();
    const kind = ls.get("wall", "art");
    if (kind === "color") wallRows.append(h("input", { type: "color", value: ls.get("wallcolor", "#0b1020"), oninput: (e) => { ls.set("wallcolor", e.target.value); applyLook(); } }));
    if (kind === "motion") wallRows.append(h("select", { onchange: (e) => { ls.set("wallspeed", e.target.value); applyLook(); } }, [["slow", "Slow"], ["normal", "Normal"], ["fast", "Fast"], ["turbo", "Very fast"]].map(([v, l]) => h("option", { value: v, selected: ls.get("wallspeed", "normal") === v }, "Motion: " + l))));
    if (kind === "image") wallRows.append(h("button", { onclick: async () => { const d = await pickImage({ maxSide: 1600, quality: 0.8, maxChars: 900000 }); if (d) { ls.set("wallimg", d); applyLook(); } } }, ls.get("wallimg") ? "Change image" : "Choose image"));
  };
  paintWall();
  const look = card("🎨 Appearance",
    h("label", { class: "field" }, "Theme", sel("theme", "dark", [["dark", "Dark"], ["light", "Light"], ["auto", "Match my device"]])),
    h("label", { class: "field" }, "Accent color", h("input", { type: "color", value: ls.get("accent", "#0a84ff"), oninput: (e) => { ls.set("accent", e.target.value); applyLook(); } })),
    h("label", { class: "field" }, "Wallpaper", sel("wall", "art", [...Object.entries(WALLS).map(([k, v]) => [k, v[0]]), ["color", "One color"], ["image", "My picture (this device only)"], ["none", "Plain"]], paintWall), wallRows),
    h("label", { class: "field" }, "Wallpaper dimming", h("input", { type: "range", min: 0, max: 80, value: ls.get("dim", "30"), oninput: (e) => { ls.set("dim", e.target.value); applyLook(); } })),
    checkbox("Hide the top bar", "hidebar", false, applyLook));

  // panic key
  const keyBtn = h("button", { class: "small" }, ls.get("pkkey", "Escape"));
  keyBtn.onclick = () => {
    keyBtn.textContent = "Press a key…";
    const grab = (e) => {
      if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return;
      e.preventDefault(); e.stopPropagation();
      const combo = (e.ctrlKey ? "Ctrl+" : "") + (e.altKey ? "Alt+" : "") + (e.key.length === 1 ? e.key.toUpperCase() : e.key);
      ls.set("pkkey", combo); keyBtn.textContent = combo; removeEventListener("keydown", grab, true);
    };
    addEventListener("keydown", grab, true);
  };
  const custom = h("input", { type: "url", placeholder: "https://example.com", value: SITES[ls.get("pkurl")] ? "" : ls.get("pkurl", ""), hidden: !!SITES[ls.get("pkurl", "https://www.google.com/")],
    onchange: (e) => ls.set("pkurl", e.target.value.trim()) });
  const site = h("select", { onchange: (e) => { const c = e.target.value === "custom"; custom.hidden = !c; if (!c) ls.set("pkurl", e.target.value); } },
    Object.entries(SITES).map(([u, n]) => h("option", { value: u, selected: ls.get("pkurl", "https://www.google.com/") === u }, n)),
    h("option", { value: "custom", selected: !SITES[ls.get("pkurl", "https://www.google.com/")] }, "Custom link…"));
  const panic = card("🚨 Panic key",
    checkbox("Press one key to instantly jump to another site", "pk", false),
    h("label", { class: "field" }, "Take me to", site, custom),
    h("div", { class: "row" }, h("span", { class: "muted" }, "Key:"), keyBtn));

  // tab cloak
  const cloak = card("🎭 Tab cloak",
    h("p", { class: "muted small-text" }, "Makes this browser tab look like another page (title and icon)."),
    h("div", { class: "row" }, [["", "Off", "assets/favicon.png"], ...Object.entries(CLOAKS).map(([k, v]) => [k, v[0], v[3]])].map(([k, label, icon]) =>
      h("button", { class: ls.get("cloak", "") === k ? "pri small" : "small", onclick: () => { ls.set("cloak", k); applyLook(); mountAgain(); } },
        h("img", { src: icon, alt: "", style: { height: "16px", verticalAlign: "-3px", marginRight: "6px" } }), label))));
  const mountAgain = () => { el.replaceChildren(); mount(el); };

  // owner: bring over the accounts of the previous site
  const pasted = h("textarea", { rows: 3, placeholder: "Or paste data copied from another browser" });
  const oldData = () => { try { const r = JSON.parse(localStorage.getItem("pb_reg") || "{}"); return { acc: r.acc || {}, mods: r.mods || [], bans: r.bans || [] }; } catch { return { acc: {}, mods: [], bans: [] }; } };
  const doImport = async (d) => {
    try { const r = await api("/api/acct/import", { token: ls.get("owner"), ...d }); toast(`Imported ${r.added} accounts (${r.skipped} already there, ${r.bans} bans).`); }
    catch (e) { toast(e.message, true); }
  };
  const importCard = isOwner() && card("📥 Import old accounts",
    h("p", { class: "muted small-text" }, "The old site kept accounts as password hashes inside the browsers that used it. Run this on every browser that used the old site (yours first). People then sign in with their old password, and it is upgraded the first time they type it."),
    h("div", { class: "row" },
      h("button", { class: "pri", onclick: () => doImport(oldData()) }, "Import from this browser (" + Object.keys(oldData().acc).length + " found)"),
      h("button", { onclick: async () => { await navigator.clipboard.writeText(JSON.stringify(oldData())).catch(() => {}); toast("Copied. Paste it into the box on another browser."); } }, "Copy this browser's data")),
    pasted, h("button", { onclick: () => { try { doImport(JSON.parse(pasted.value)); } catch { toast("That isn't valid data.", true); } } }, "Import pasted data"));

  // account
  const ownerPw = h("input", { type: "password", placeholder: "Owner password", autocomplete: "off" });
  const account = card("🔐 Account",
    h("p", null, "Signed in as ", h("b", null, me.name), me.role !== "member" ? h("span", { class: "chip " + me.role, style: { marginLeft: "8px" } }, me.role.toUpperCase()) : ""),
    checkbox("Sign me in automatically on this device", "auto", true),
    !isOwner() && h("div", { class: "field" }, "Owner login (only for the site owner)",
      h("div", { class: "row" }, ownerPw, h("button", { onclick: async () => {
        if (!ownerPw.value) return;
        ls.set("owner", await ownerToken(ownerPw.value)); toast("Checking… the page reloads."); setTimeout(() => location.reload(), 700);
      } }, "Unlock"))),
    h("div", { class: "row" }, h("button", { onclick: signOut }, "Sign out"), isOwner() && h("button", { class: "ghost", onclick: () => { ls.del("owner"); location.reload(); } }, "Leave owner mode")));

  // help + removed features
  const help = card("🛟 Help",
    h("div", { class: "row" },
      h("button", { onclick: async () => { const { mountBugs } = await import("./tools.js"); const box = h("div"); mountBugs(box); modal({ title: "Bug reports", body: box, wide: true, actions: [{ label: "Close" }] }); } }, "Bug reports"),
      h("a", { class: "btn", href: "#/games" }, "Games & Tools"),
      h("a", { class: "btn", href: "/privacy.html", target: "_blank", rel: "noopener" }, "Privacy policy")));
  const removed = card("🧩 Removed in the rewrite",
    h("p", { class: "muted small-text" }, "These features from the old code are placeholders for now. Tap one to see what it was."),
    h("div", { class: "row" }, ["layouts", "email", "quote", "docs", "pureai"].map((k) =>
      h("button", { class: "small", onclick: () => modal({ body: placeholder(k), actions: [{ label: "Close" }] }) }, PLACEHOLDERS[k].icon + " " + PLACEHOLDERS[k].title))));

  el.append(h("div", { class: "settings" }, h("h1", { style: { margin: "4px 0 14px" } }, "Settings"), profile, look, cloak, panic, account, importCard, help, removed));
}
