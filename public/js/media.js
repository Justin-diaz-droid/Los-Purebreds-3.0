// media.js - PureTube: search or browse trending videos and watch them in YouTube's embedded player.
import { h, clear, modal, toast } from "./ui.js";
import { api } from "./net.js";
import { placeholder } from "./placeholders.js";

const dur = (s) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "");

export function mount(el) {
  let tab = "watch", n = 0;
  const bar = h("div", { class: "subtabs" }), body = h("div");
  el.append(h("div", { class: "row", style: { marginBottom: "12px" } }, h("img", { src: "assets/puretube_logo.svg", alt: "", style: { height: "34px" } }), h("h1", null, "PureTube")), bar, body);

  function play(v) {
    const src = `https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&rel=0`;
    modal({ wide: true, title: v.title, body: h("div", { class: "col" }, h("div", { class: "player" }, h("iframe", { src, allow: "autoplay; encrypted-media; picture-in-picture; fullscreen", allowfullscreen: true, referrerpolicy: "strict-origin-when-cross-origin" })),
      h("small", { class: "muted" }, v.author)), actions: [{ label: "Close" }] });
  }
  const card = (v) => h("button", { class: "vid glass", onclick: () => play(v) },
    h("div", { class: "thumb", style: { backgroundImage: `url(/api/yt/thumb?id=${v.id})` } }, v.len ? h("span", null, dur(v.len)) : ""),
    h("b", null, v.title), h("small", { class: "muted" }, v.author));

  async function watch() {
    const q = h("input", { type: "search", placeholder: "Search videos", maxLength: 120 }), grid = h("div", { class: "vid-grid" });
    async function load(path, label) {
      const me = ++n; clear(grid).append(h("div", { class: "spin" }));
      try {
        const { items } = await api(path);
        if (me !== n) return;
        clear(grid);
        if (!items.length) grid.append(h("p", { class: "muted" }, "No videos found."));
        items.forEach((v) => grid.append(card(v)));
      } catch (e) { if (me === n) clear(grid).append(h("p", { class: "err" }, "Videos are unavailable right now (the video servers didn't answer). Try again in a bit.")); }
    }
    const search = () => (q.value.trim() ? load("/api/yt/search?q=" + encodeURIComponent(q.value.trim())) : load("/api/yt/trending"));
    q.addEventListener("keydown", (e) => e.key === "Enter" && search());
    body.append(h("div", { class: "row", style: { marginBottom: "12px", flexWrap: "nowrap" } }, q, h("button", { class: "pri", onclick: search }, "Search")), grid);
    load("/api/yt/trending");
  }

  function show() {
    clear(bar); clear(body);
    [["watch", "▶ Watch"], ["music", "🎵 Music"], ["library", "📚 Library"], ["channels", "📺 Channels"]].forEach(([id, l]) =>
      bar.append(h("button", { class: id === tab ? "pri small" : "small", onclick: () => { tab = id; show(); } }, l)));
    if (tab === "watch") watch(); else body.append(placeholder(tab));
  }
  show();
}
