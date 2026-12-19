// main.js - starts the page: applies the look, shows sign-in, then builds the top bar and switches between the sections.
import "./scare.js";
import { S, ls, on } from "./state.js";
import { h, $, clear, menu, toast } from "./ui.js";
import { startLogin } from "./login.js";
import { applyLook, initPanic, cloaked } from "./settings.js";

// Every section is loaded only when it is first opened. `icon` is a file in assets/icons/.
const VIEWS = {
  home: { title: "Home", icon: "home", load: () => import("./home.js") },
  games: { title: "Games & Tools", icon: "games", load: () => import("./games.js") },
  chat: { title: "Chat", icon: "chat", flush: true, load: () => import("./chat.js") },
  media: { title: "PureTube", icon: "media", load: () => import("./media.js") },
  draw: { title: "Drawing board", icon: "draw", flush: true, load: () => import("./draw.js") },
  shame: { title: "Hall of Shame", icon: "shame", load: () => import("./shame.js") },
  polls: { title: "Polls", icon: "polls", load: () => import("./polls.js") },
  gallery: { title: "Gallery", icon: "gallery", load: () => import("./gallery.js") },
  tiers: { title: "Tier lists", icon: "tier", load: () => import("./tiers.js") },
  settings: { title: "Settings", hidden: true, load: () => import("./settings.js") },
};

let cleanup = null, token = 0, built = false;

function buildTabs() {
  const tabs = clear($("#tabs"));
  for (const [id, v] of Object.entries(VIEWS)) {
    if (v.hidden) continue;
    tabs.append(h("a", { href: "#/" + id, title: v.title, dataset: { id }, style: { backgroundImage: `url(assets/icons/${v.icon}.png)` } }));
  }
  updateBadge();
}

function updateBadge() {
  const a = $('#tabs a[data-id="chat"]');
  if (!a) return;
  const n = Object.values(S.unread).reduce((x, y) => x + y, 0);
  let b = $(".badge", a);
  if (!n) return b && b.remove();
  if (!b) a.append((b = h("span", { class: "badge" })));
  b.textContent = n > 99 ? "99+" : n;
}

async function route() {
  if (!S.me) return;
  const id = location.hash.replace(/^#\/?/, "").split("/")[0] || "home";
  const v = VIEWS[id] || VIEWS.home, mine = ++token;
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  const view = clear($("#view"));
  view.className = v.flush ? "flush" : "";
  view.scrollTop = 0;
  if (!cloaked()) document.title = (v.title === "Home" ? "" : v.title + " · ") + "Los Purebreds";
  document.querySelectorAll("#tabs a").forEach((a) => a.classList.toggle("on", a.dataset.id === (VIEWS[id] ? id : "home")));
  try {
    const mod = await v.load();
    if (mine !== token) return;
    cleanup = (await mod.mount(view)) || null;
  } catch (e) {
    console.error(e);
    view.append(h("div", { class: "placeholder glass" }, h("div", { class: "big" }, "⚠️"), h("h2", null, "This page didn't load"), h("p", { class: "muted" }, String(e.message || e))));
  }
}

// Opens a private chat with somebody (used by the online list and the people lists).
export function openDm(name) {
  S.thread = String(name).toLowerCase(); S.unread[S.thread] = 0; updateBadge();
  if (location.hash === "#/chat") route(); else location.hash = "#/chat";
}

function updatePill() {
  const pill = $("#online span");
  if (pill) pill.textContent = S.roster.length + " online";
}

$("#online").addEventListener("click", (e) => {
  menu(e.currentTarget, [{ head: S.roster.length + " online" }, ...S.roster.map((p) => ({
    label: p.n + (p.r === "owner" ? "  · OWNER" : p.r === "mod" ? "  · MOD" : "") + (S.me && p.n === S.me.name ? "  (you)" : ""),
    onclick: () => { if (S.me && p.n !== S.me.name) openDm(p.n); },
  }))]);
});
$("#gear").addEventListener("click", () => { location.hash = "#/settings"; });

// If the top bar is hidden in Settings, a small button brings it back.
const back = h("button", { id: "barback", class: "round glass", title: "Show top bar", style: { position: "fixed", top: "10px", left: "10px", zIndex: 5 }, hidden: true, onclick: () => { ls.set("hidebar", "0"); applyLook(); } }, "☰");
document.body.append(back);
on("look", () => { back.hidden = !document.body.classList.contains("no-bar"); });

on("roster", updatePill);
on("unread", updateBadge);
on("hello", () => {
  if (built) return;   // later "hello"s are reconnects: keep whatever page is open
  built = true;
  buildTabs(); updatePill(); route();
  if (ls.get("owner") && S.me.role !== "owner") { ls.del("owner"); toast("That owner password wasn't recognized.", true); }
});
addEventListener("hashchange", route);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && location.hash === "#/chat" && S.unread[S.thread]) { S.unread[S.thread] = 0; updateBadge(); }
});

applyLook();
initPanic();
startLogin();

