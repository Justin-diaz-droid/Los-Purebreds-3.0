// gallery.js - a shared photo wall. Anyone can add pictures; the author or a mod can remove them.
import { S, on, isMod, sameName } from "./state.js";
import { h, clear, pickImage, lightbox, toast, confirmBox, ago } from "./ui.js";
import { send, needBoard } from "./net.js";

export function mount(el) {
  const grid = h("div", { class: "gal-grid" });
  const draw = () => {
    clear(grid);
    const items = [...(S.docs.gallery || [])].reverse();
    if (!items.length) grid.append(h("p", { class: "muted" }, "No pictures yet. Be the first!"));
    for (const it of items) {
      const mine = sameName(it.by, S.me.name);
      grid.append(h("figure", { class: "gal-item glass" },
        h("img", { src: it.d.img, alt: it.d.cap || "gallery picture", loading: "lazy", onclick: () => lightbox(it.d.img, (it.d.cap ? it.d.cap + " · " : "") + it.by) }),
        h("figcaption", null, h("span", { class: "grow" }, it.d.cap || "", h("small", { class: "muted", style: { display: "block" } }, it.by + " · " + ago(it.ts))),
          (mine || isMod()) && h("button", { class: "small ghost", title: "Remove", onclick: async () => { if (await confirmBox("Remove this picture?", "Remove")) send({ t: "rm", coll: "gallery", id: it.id }); } }, "🗑"))));
    }
  };
  const cap = h("input", { type: "text", maxLength: 200, placeholder: "Caption (optional)" });
  el.append(h("h1", { style: { marginBottom: "12px" } }, "Gallery"),
    h("div", { class: "row glass", style: { padding: "10px", marginBottom: "14px" } }, cap,
      h("button", { class: "pri", onclick: async () => { const d = await pickImage({ maxSide: 1200, maxChars: 650000 }); if (!d) return; send({ t: "put", coll: "gallery", data: { img: d, cap: cap.value } }); cap.value = ""; toast("Added!"); } }, "Add a picture")),
    grid);
  needBoard("gallery"); draw();
  return on("docs:gallery", draw);
}
