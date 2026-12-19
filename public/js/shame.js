// shame.js - the Hall of Shame: mods and owners post, everybody reads, only the owner deletes.
import { S, on, isMod, isOwner } from "./state.js";
import { h, clear, ago, pickImage, lightbox, confirmBox, toast } from "./ui.js";
import { send, needBoard } from "./net.js";

export function mount(el) {
  const list = h("div", { class: "col" });
  const draw = () => {
    clear(list);
    const items = [...(S.docs.shame || [])].reverse();
    if (!items.length) list.append(h("p", { class: "muted" }, "Nobody has been shamed. Yet."));
    for (const it of items) {
      list.append(h("article", { class: "shame glass" },
        it.d.img && h("img", { src: it.d.img, alt: "", onclick: () => lightbox(it.d.img, it.d.title) }),
        h("div", { class: "grow" }, h("h3", null, "🚨 " + it.d.title), h("p", null, it.d.text), h("small", { class: "muted" }, "Posted by " + it.by + " · " + ago(it.ts))),
        isOwner() && h("button", { class: "small danger", onclick: async () => { if (await confirmBox("Delete this post?", "Delete")) send({ t: "rm", coll: "shame", id: it.id }); } }, "Delete")));
    }
  };
  let img = "";
  const title = h("input", { type: "text", maxLength: 80, placeholder: "Who or what?" }), text = h("textarea", { maxLength: 1000, placeholder: "What happened?" });
  const picBtn = h("button", { onclick: async () => { const d = await pickImage({ maxSide: 900, maxChars: 500000 }); if (d) { img = d; picBtn.textContent = "Picture added ✓"; } } }, "Add a picture");
  el.append(h("h1", { style: { marginBottom: "12px" } }, "Hall of Shame"),
    isMod() ? h("div", { class: "col glass", style: { padding: "14px", marginBottom: "14px" } }, title, text,
      h("div", { class: "row" }, picBtn, h("span", { class: "grow" }), h("button", { class: "pri", onclick: () => {
        if (!title.value.trim()) return toast("Give it a title.", true);
        send({ t: "put", coll: "shame", data: { title: title.value, text: text.value, img } }); title.value = text.value = ""; img = ""; picBtn.textContent = "Add a picture";
      } }, "Post")))
      : h("p", { class: "muted", style: { marginBottom: "14px" } }, "Only mods and owners can post here."),
    list);
  needBoard("shame"); draw();
  return on("docs:shame", draw);
}
