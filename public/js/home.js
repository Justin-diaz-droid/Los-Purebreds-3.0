// home.js - the home screen: the mascot, round icons for every section, who is online and what is new.
import { S, on } from "./state.js";
import { h, avatar, clear } from "./ui.js";

const TILES = [
  ["chat", "Chat"], ["gallery", "Gallery"], ["polls", "Polls"], ["tiers", "Tier lists", "tier"],
  ["games", "Games & Tools"], ["media", "PureTube"], ["draw", "Drawing board"], ["shame", "Hall of Shame"],
];

const NEWS = [
  "A new, much smaller code base: every section is its own small file.",
  "The chat room now runs on the server, so it keeps working when anybody leaves.",
  "Gallery, polls, tier lists and the drawing board are shared live with everyone.",
  "Some old extras became placeholders. Settings > Removed in the rewrite lists them.",
];

export function mount(el) {
  const who = h("div", { class: "who" });
  const draw = () => {
    clear(who);
    S.roster.slice(0, 24).forEach((p) => who.append(avatar(p.n)));
    if (!S.roster.length) who.append(h("span", { class: "muted" }, "Nobody yet."));
  };
  draw();

  el.append(h("div", { class: "home" },
    h("img", { class: "mascot", src: "assets/mascot_logo.png", alt: "The gentleman mascot" }),
    h("h1", { class: "glass" }, "Los Purebreds 3.0"),
    h("div", { class: "tiles" }, TILES.map(([id, label, icon]) =>
      h("a", { class: "tile", href: "#/" + id, title: label },
        h("div", { class: "ico", style: { backgroundImage: `url(assets/icons/${icon || id}.png)` } }), label))),
    h("div", { class: "cards" },
      h("section", { class: "card glass" }, h("h3", null, "Online now"), who),
      h("section", { class: "card glass" }, h("h3", null, "What's new"), h("ul", null, NEWS.map((n) => h("li", null, n)))))));

  return on("roster", draw);
}
