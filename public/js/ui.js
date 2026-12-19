// ui.js - small building blocks: element maker, toasts, modals, menus, avatars, picture resizing.
import { S } from "./state.js";

// h("div", { class: "x", onclick: fn }, "text", child...)  - builds elements without ever using innerHTML, so nobody's text can inject code.
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === false || v == null) continue;
    if (k === "class") el.className = v;
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k in el && k !== "list") { try { el[k] = v; } catch { el.setAttribute(k, v); } }
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
export const $ = (sel, root = document) => root.querySelector(sel);
export const clear = (el) => { while (el.firstChild) el.firstChild.remove(); return el; };

export function toast(msg, bad) {
  const t = h("div", { class: "toast" + (bad ? " bad" : "") }, msg);
  $("#toasts").append(t);
  setTimeout(() => t.remove(), bad ? 5000 : 3200);
}

// modal({ title, body, wide, actions: [{ label, primary, danger, onclick }] }) -> { close }
export function modal({ title, body, wide, actions = [], onclose }) {
  const layer = $("#layer");
  const close = () => { scrim.remove(); document.removeEventListener("keydown", esc); onclose && onclose(); };
  const esc = (e) => { if (e.key === "Escape") close(); };
  const box = h("div", { class: "modal glass" + (wide ? " wide" : ""), role: "dialog", "aria-modal": "true" },
    title && h("h2", null, title), body,
    actions.length && h("div", { class: "actions" }, actions.map((a) =>
      h("button", { class: (a.primary ? "pri " : "") + (a.danger ? "danger" : ""), onclick: async () => { if ((await (a.onclick && a.onclick(close))) !== false && !a.keep) close(); } }, a.label))));
  const scrim = h("div", { class: "scrim", onmousedown: (e) => { if (e.target === scrim) close(); } }, box);
  layer.append(scrim);
  document.addEventListener("keydown", esc);
  return { close, box };
}

export const confirmBox = (text, label = "Yes") => new Promise((res) => {
  let done = false;
  modal({ title: text, body: h("span"), onclose: () => { if (!done) res(false); },
    actions: [{ label: "Cancel", onclick: () => { done = true; res(false); } }, { label, danger: true, onclick: () => { done = true; res(true); } }] });
});

// menu(anchorElement | {x,y}, [{ label, onclick } | "-" | { head: "text" }])
export function menu(anchor, items) {
  document.querySelectorAll(".menu").forEach((m) => m.remove());
  const r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: anchor.x, bottom: anchor.y, top: anchor.y };
  const m = h("div", { class: "menu glass" }, items.map((it) =>
    it === "-" ? h("div", { class: "sep" }) : it.head ? h("div", { class: "head" }, it.head)
      : h("button", { onclick: () => { m.remove(); it.onclick(); } }, it.label)));
  $("#layer").append(m);
  const w = m.offsetWidth, hgt = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + "px";
  m.style.top = Math.max(8, r.bottom + hgt + 8 > innerHeight ? r.top - hgt - 4 : r.bottom + 4) + "px";
  const away = (e) => { if (!m.contains(e.target)) { m.remove(); document.removeEventListener("mousedown", away, true); } };
  setTimeout(() => document.addEventListener("mousedown", away, true), 0);
  return m;
}

// ---------- people ----------
const COLORS = ["#e5484d", "#f76b15", "#d6a100", "#30a46c", "#12a594", "#0a84ff", "#6e56cf", "#d6409f", "#8e8e93"];
export function colorFor(name) {
  let n = 0;
  for (const ch of String(name).toLowerCase()) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[n % COLORS.length];
}
export const person = (name) => S.roster.find((p) => p.n.toLowerCase() === String(name).toLowerCase());

// The round picture of a person: their uploaded one when they have it (the roster says which version), a colored letter otherwise.
const knownAv = new Map();   // lowercase name -> picture version (also for people who went offline)
export function avatar(name, size = "") {
  const p = person(name);
  if (p) knownAv.set(String(name).toLowerCase(), p.v);
  const v = p ? p.v : knownAv.get(String(name).toLowerCase());
  const el = h("div", { class: "av " + size, title: name }, v ? "" : String(name)[0] || "?");
  el.style.background = v ? `url("/api/avatar/${encodeURIComponent(name)}?v=${v}") center/cover` : colorFor(name);
  return el;
}

// ---------- pictures ----------
// Shrinks a chosen picture so it fits the server's limits. Returns a data: URL.
export function resizeImage(file, maxSide = 900, quality = 0.82, maxChars = 600000) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) return reject(new Error("That isn't a picture."));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let side = maxSide, q = quality;
      for (let i = 0; i < 8; i++) {
        const k = Math.min(1, side / Math.max(img.width, img.height)), c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        const out = c.toDataURL("image/jpeg", q);
        if (out.length <= maxChars) return resolve(out);
        side *= 0.8; q = Math.max(0.5, q - 0.06);
      }
      reject(new Error("That picture is too big."));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Couldn't read that picture.")); };
    img.src = url;
  });
}

// Opens the file chooser and gives back the shrunk picture (or null when cancelled).
export function pickImage(opts = {}) {
  return new Promise((resolve) => {
    const inp = h("input", { type: "file", accept: "image/*" });
    inp.onchange = async () => {
      if (!inp.files[0]) return resolve(null);
      try { resolve(await resizeImage(inp.files[0], opts.maxSide, opts.quality, opts.maxChars)); } catch (e) { toast(e.message, true); resolve(null); }
    };
    inp.click();
  });
}

export function lightbox(src, caption) {
  modal({ body: h("div", { class: "lightbox" }, h("img", { src, alt: "" }), caption && h("p", null, caption)), actions: [{ label: "Close" }] });
}

// ---------- text ----------
export const timeShort = (ts) => new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
export function ago(ts) {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return Math.floor(s / 60) + " min ago";
  if (s < 86400) return Math.floor(s / 3600) + " h ago";
  return new Date(ts).toLocaleDateString();
}

// Turns "see https://x.com now" into text + real links without any innerHTML.
export function linkify(text) {
  const out = [], re = /https?:\/\/[^\s<>"']+/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(h("a", { href: m[0], target: "_blank", rel: "noopener noreferrer" }, m[0]));
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

// Message fonts people can pick (everyone sees your choice on your messages).
export const FONTS = {
  "": ["System", "var(--font)"],
  serif: ["Serif", "Georgia, 'Times New Roman', serif"],
  mono: ["Mono", "ui-monospace, Menlo, Consolas, monospace"],
  hand: ["Handwriting", "var(--hand)"],
  comic: ["Comic", "'Comic Sans MS', 'Chalkboard SE', cursive"],
};
