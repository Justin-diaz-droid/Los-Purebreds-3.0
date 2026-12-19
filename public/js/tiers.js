// tiers.js - tier lists. Everyone can browse; the author edits. Drag an item onto a row, or tap an item and then tap a row.
import { S, on, isMod, sameName } from "./state.js";
import { h, clear, ago, pickImage, confirmBox, toast } from "./ui.js";
import { send, needBoard } from "./net.js";

const DEFAULT = [["S", "#ff7f7f"], ["A", "#ffbf7f"], ["B", "#ffdf7f"], ["C", "#bfff7f"], ["D", "#7fbfff"], ["F", "#bf7fff"]];
const isPic = (s) => s.startsWith("data:image/");
const itemEl = (s, extra) => isPic(s) ? h("img", { class: "tier-item", src: s, alt: "", ...extra }) : h("span", { class: "tier-item txt", ...extra }, s);

export function mount(el) {
  let open = null;   // id of the list being viewed, or "new"
  const root = h("div");
  el.append(root);
  const find = (id) => (S.docs.tiers || []).find((x) => x.id === id);

  function overview() {
    clear(root);
    const title = h("input", { type: "text", maxLength: 60, placeholder: "New tier list title" });
    root.append(h("h1", { style: { marginBottom: "12px" } }, "Tier lists"),
      h("div", { class: "row glass", style: { padding: "10px", marginBottom: "14px" } }, title,
        h("button", { class: "pri", onclick: () => {
          if (!title.value.trim()) return toast("Give it a title.", true);
          send({ t: "put", coll: "tiers", id: "t" + Math.random().toString(36).slice(2, 10), data: { title: title.value, tiers: DEFAULT.map(([n, c]) => ({ n, c, items: [] })), pool: [] } });
          title.value = "";
        } }, "Create")),
      h("div", { class: "gal-grid" }, [...(S.docs.tiers || [])].reverse().map((t) =>
        h("button", { class: "glass tier-card", onclick: () => { open = t.id; editor(); } },
          h("b", null, t.d.title), h("small", { class: "muted" }, t.by + " · " + ago(t.ts)),
          h("div", { class: "tier-mini" }, t.d.tiers.map((r) => h("i", { style: { background: r.c, flex: String(Math.max(1, r.items.length)) } })))))));
    if (!(S.docs.tiers || []).length) root.append(h("p", { class: "muted" }, "No tier lists yet."));
  }

  function editor() {
    const t = find(open);
    if (!t) { open = null; return overview(); }
    const can = sameName(t.by, S.me.name) || isMod();
    const d = JSON.parse(JSON.stringify(t.d));   // a working copy; "Save" sends it
    let picked = null, dirty = false;
    const save = () => { send({ t: "put", coll: "tiers", id: t.id, data: d }); dirty = false; toast("Saved"); };
    const take = (from) => from === "pool" ? d.pool : d.tiers[from].items;
    const move = (from, idx, to) => {
      if (!can) return;
      const [x] = take(from).splice(idx, 1);
      take(to).push(x); picked = null; dirty = true; draw();
    };
    const zone = (key, wrap) => {
      wrap.addEventListener("dragover", (e) => can && e.preventDefault());
      wrap.addEventListener("drop", (e) => { e.preventDefault(); try { const [f, i] = JSON.parse(e.dataTransfer.getData("text/plain")); move(f, +i, key); } catch {} });
      wrap.addEventListener("click", (e) => { if (e.target === wrap && picked) move(picked[0], picked[1], key); });
      return wrap;
    };
    const cell = (from, i, s) => itemEl(s, {
      draggable: can, class: "tier-item" + (isPic(s) ? "" : " txt") + (picked && picked[0] === from && picked[1] === i ? " picked" : ""),
      ondragstart: (e) => e.dataTransfer.setData("text/plain", JSON.stringify([from, i])),
      onclick: (e) => { e.stopPropagation(); if (can) { picked = [from, i]; draw(); } },
    });
    const draw = () => {
      clear(root);
      const text = h("input", { type: "text", maxLength: 60, placeholder: "Add a text item" });
      root.append(h("div", { class: "row", style: { marginBottom: "12px" } },
        h("button", { onclick: () => { if (dirty && !confirm("Leave without saving?")) return; open = null; overview(); } }, "← All lists"), h("h1", { class: "grow" }, d.title),
        can && h("button", { class: "pri", onclick: save }, "Save"),
        can && h("button", { class: "danger", onclick: async () => { if (await confirmBox("Delete this tier list?", "Delete")) { send({ t: "rm", coll: "tiers", id: t.id }); open = null; overview(); } } }, "Delete")),
        h("div", { class: "tier-board glass" }, d.tiers.map((r, ri) => h("div", { class: "tier-row" },
          h("div", { class: "tier-label", style: { background: r.c } }, can ? h("input", { type: "text", value: r.n, maxLength: 24, onchange: (e) => { r.n = e.target.value; dirty = true; } }) : r.n),
          zone(ri, h("div", { class: "tier-zone" }, r.items.map((s, i) => cell(ri, i, s))))))),
        h("h3", { style: { margin: "14px 0 6px" } }, "Items to rank"),
        zone("pool", h("div", { class: "tier-zone pool glass" }, d.pool.map((s, i) => cell("pool", i, s)), !d.pool.length && h("span", { class: "muted" }, can ? "Add items below." : "Empty."))),
        can && h("div", { class: "row", style: { marginTop: "10px" } }, text,
          h("button", { onclick: () => { if (text.value.trim()) { d.pool.push(text.value.trim()); dirty = true; draw(); } } }, "Add text"),
          h("button", { onclick: async () => { const p = await pickImage({ maxSide: 160, maxChars: 40000 }); if (p) { d.pool.push(p); dirty = true; draw(); } } }, "Add picture")),
        can && h("p", { class: "muted small-text" }, "Drag an item to a row, or tap an item and then tap the row's empty space. Remember to Save."));
    };
    draw();
  }

  needBoard("tiers"); overview();
  return on("docs:tiers", () => { if (!open) overview(); });
}
