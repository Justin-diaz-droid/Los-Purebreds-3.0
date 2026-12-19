// chat.js - the chat page: public chat, private chats, replies, pictures, spoilers, edit/delete and moderator tools.
import { S, on, emit, isMod, isOwner, sameName } from "./state.js";
import { h, clear, avatar, person, menu, modal, confirmBox, toast, pickImage, lightbox, linkify, timeShort, FONTS, $ } from "./ui.js";
import { send } from "./net.js";

const EMOJI = "😀 😂 🥹 😍 😎 🤔 😭 😡 👍 👎 👏 🙏 🔥 💯 ❤️ 💀 🎉 ✨ 👀 🤝 😴 🤯 🥳 🫡".split(" ");
const threadOf = (m) => (m.dm ? (sameName(m.n, S.me.name) ? m.dm : m.n.toLowerCase()) : "");

// white or black text, whichever reads better on the bubble color
function ink(hex) {
  const n = parseInt(hex.slice(1), 16), l = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return l > 150 ? "#000" : "#fff";
}

// What a moderator or anybody can do with a person.
export function userMenu(name, anchor) {
  const me = S.me, other = person(name), items = [{ head: name }];
  if (!sameName(name, me.name)) items.push({ label: "💬 Message", onclick: () => { S.thread = name.toLowerCase(); S.unread[S.thread] = 0; location.hash === "#/chat" ? dispatchEvent(new Event("hashchange")) : (location.hash = "#/chat"); } });
  const outranks = isOwner() || (isMod() && other && other.r !== "owner" && other.r !== "mod");
  if (isMod() && !sameName(name, me.name) && (outranks || !other)) {
    items.push("-", { label: "👢 Kick", onclick: () => send({ t: "mod", op: "kick", name }) },
      { label: "🔨 Ban", onclick: async () => { if (await confirmBox("Ban " + name + "?", "Ban")) send({ t: "mod", op: "ban", name }); } });
  }
  if (isOwner() && !sameName(name, me.name)) items.push(other && other.r === "mod" ? { label: "Remove mod", onclick: () => send({ t: "mod", op: "demote", name }) } : { label: "⭐ Make mod", onclick: () => send({ t: "mod", op: "promote", name }) });
  if (items.length > 1) menu(anchor, items);
}

export function mount(el) {
  const offs = [];
  let reply = null, pendingImg = "", lastTyping = 0, sideOpen = false;

  const side = h("aside", { class: "chat-side glass" });
  const title = h("b", { class: "chat-title" });
  const log = h("div", { class: "chat-log" });
  const typing = h("div", { class: "chat-typing muted small-text" });
  const replyBar = h("div", { class: "chat-reply", hidden: true });
  const preview = h("div", { class: "chat-preview", hidden: true });
  const input = h("textarea", { class: "chat-input", rows: 1, placeholder: "Message…", maxLength: 2000 });
  const spoiler = h("input", { type: "checkbox", title: "Send as a spoiler (blurred until clicked)" });
  const root = h("div", { class: "chat" }, side,
    h("section", { class: "chat-main" },
      h("header", { class: "chat-head glass" },
        h("button", { class: "round small side-toggle", title: "Chats", onclick: () => { sideOpen = !sideOpen; root.classList.toggle("side-open", sideOpen); } }, "☰"),
        title, h("span", { class: "grow" }),
        isMod() && h("button", { class: "small", onclick: (e) => modMenu(e.currentTarget) }, "Mod tools")),
      log, typing,
      h("div", { class: "chat-compose glass" }, replyBar, preview,
        h("div", { class: "row", style: { flexWrap: "nowrap" } },
          h("button", { class: "round", title: "Send a picture", onclick: async () => { const d = await pickImage({ maxSide: 1000, maxChars: 600000 }); if (d) { pendingImg = d; showPreview(); } } }, "🖼"),
          h("button", { class: "round", title: "Emoji", onclick: (e) => emojiPop(e.currentTarget, (x) => { input.value += x; input.focus(); }) }, "😊"),
          input,
          h("label", { class: "spoil small-text", title: "Spoiler" }, spoiler, "🙈"),
          h("button", { class: "pri", onclick: sendNow }, "Send")))));
  el.append(root);

  function showPreview() {
    clear(preview); preview.hidden = !pendingImg;
    if (pendingImg) preview.append(h("img", { src: pendingImg, alt: "" }), h("button", { class: "small ghost", onclick: () => { pendingImg = ""; showPreview(); } }, "Remove"));
  }
  function setReply(m) {
    reply = m; replyBar.hidden = !m; clear(replyBar);
    if (m) replyBar.append(h("span", null, "↩ Replying to ", h("b", null, m.n)), h("button", { class: "small ghost", onclick: () => setReply(null) }, "✕"));
    input.focus();
  }
  function sendNow() {
    const text = input.value.trim();
    if (!text && !pendingImg) return;
    if (!send({ t: "msg", text, img: pendingImg || undefined, reply: reply ? reply.id : undefined, to: S.thread || undefined, sp: spoiler.checked || undefined })) return toast("Not connected yet.", true);
    input.value = ""; pendingImg = ""; spoiler.checked = false; showPreview(); setReply(null); autosize();
  }
  const autosize = () => { input.style.height = "auto"; input.style.height = Math.min(140, input.scrollHeight) + "px"; };
  input.addEventListener("input", () => { autosize(); if (Date.now() - lastTyping > 2500) { lastTyping = Date.now(); send({ t: "typing" }); } });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendNow(); } });
  input.addEventListener("paste", async (e) => {
    const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith("image/"));
    if (f) { e.preventDefault(); const { resizeImage } = await import("./ui.js"); try { pendingImg = await resizeImage(f, 1000, 0.82, 600000); showPreview(); } catch (err) { toast(err.message, true); } }
  });

  // ---------- the left list: chats and people ----------
  function drawSide() {
    clear(side);
    const threads = new Set([""]);
    S.msgs.forEach((m) => m.dm && threads.add(threadOf(m)));
    if (S.thread) threads.add(S.thread);
    const row = (key, label, sub, av) => h("button", { class: "chat-row" + (key === S.thread ? " on" : ""), onclick: () => switchThread(key) },
      av || h("div", { class: "av s" }, "#"), h("span", { class: "grow" }, h("b", null, label), sub && h("small", { class: "muted" }, sub)),
      S.unread[key] ? h("span", { class: "badge", style: { position: "static" } }, S.unread[key]) : "");
    side.append(h("div", { class: "chat-sec" }, "Chats"), row("", "Everyone", "Public room"));
    for (const t of threads) if (t) side.append(row(t, person(t)?.n || t, "Private", avatar(person(t)?.n || t, "s")));
    side.append(h("div", { class: "chat-sec" }, "Online (" + S.roster.length + ")"));
    for (const p of S.roster) {
      side.append(h("div", { class: "chat-person" },
        h("button", { class: "chat-row", onclick: () => !sameName(p.n, S.me.name) && switchThread(p.n.toLowerCase()) }, avatar(p.n, "s"),
          h("span", { class: "grow" }, p.n, p.r !== "member" && h("span", { class: "chip " + p.r, style: { marginLeft: "6px" } }, p.r.toUpperCase()))),
        !sameName(p.n, S.me.name) && h("button", { class: "small ghost", title: "More", onclick: (e) => userMenu(p.n, e.currentTarget) }, "⋯")));
    }
  }
  function switchThread(key) {
    S.thread = key; S.unread[key] = 0; sideOpen = false; root.classList.remove("side-open");
    setReply(null); drawSide(); drawLog(true); emit("unread");
  }

  // ---------- messages ----------
  const byId = (id) => S.msgs.find((m) => m.id === id);
  function bubble(m) {
    const p = person(m.n), mine = sameName(m.n, S.me.name), c = p && p.c;
    const style = { fontFamily: (FONTS[p?.f || ""] || FONTS[""])[1] };
    if (c) { style.background = c; style.color = ink(c); }
    const q = m.reply && byId(m.reply);
    const img = m.img && h("img", { class: "chat-img" + (m.sp ? " spoiler" : ""), src: m.img, alt: "picture", onclick: (e) => { if (m.sp && e.currentTarget.classList.contains("spoiler")) e.currentTarget.classList.remove("spoiler"); else lightbox(m.img); } });
    return h("div", { class: "bubble" + (mine ? " mine" : ""), style },
      q && h("div", { class: "quote" }, h("b", null, q.n), " ", (q.text || "📷").slice(0, 80)),
      m.text && h("span", { class: m.sp && !m.img ? "spoiler" : "", onclick: (e) => e.currentTarget.classList.remove("spoiler") }, linkify(m.text)),
      img, m.ed ? h("small", { class: "edited" }, " (edited)") : "");
  }
  function drawLog(force) {
    const near = log.scrollHeight - log.scrollTop - log.clientHeight < 160;
    clear(log);
    const list = S.msgs.filter((m) => threadOf(m) === S.thread).slice(-250);
    let prev = null;
    if (!list.length) log.append(h("p", { class: "muted", style: { textAlign: "center", marginTop: "30px" } }, S.thread ? "No private messages yet. Say hi!" : "Nothing here yet. Say hi!"));
    for (const m of list) {
      const mine = sameName(m.n, S.me.name), group = prev && prev.n === m.n && m.ts - prev.ts < 120000;
      log.append(h("div", { class: "msg" + (mine ? " mine" : "") + (group ? " group" : "") },
        group ? h("div", { class: "av s ghost" }) : avatar(m.n, "s"),
        h("div", { class: "msg-body" },
          !group && h("div", { class: "meta" }, h("button", { class: "name", onclick: (e) => userMenu(m.n, e.currentTarget) }, m.n),
            m.r && h("span", { class: "chip " + m.r }, m.r.toUpperCase()), h("small", { class: "muted" }, timeShort(m.ts))),
          bubble(m)),
        h("div", { class: "acts" },
          h("button", { class: "small ghost", title: "Reply", onclick: () => setReply(m) }, "↩"),
          mine && h("button", { class: "small ghost", title: "Edit", onclick: () => editBox(m) }, "✎"),
          (mine || isMod()) && h("button", { class: "small ghost", title: "Delete", onclick: () => send({ t: "del", id: m.id }) }, "🗑"))));
      prev = m;
    }
    if (force || near) log.scrollTop = log.scrollHeight;
    title.textContent = S.thread ? "Private · " + (person(S.thread)?.n || S.thread) : "Everyone";
  }
  function editBox(m) {
    const ta = h("textarea", { value: m.text, maxLength: 2000 });
    modal({ title: "Edit message", body: ta, actions: [{ label: "Cancel" }, { label: "Save", primary: true, onclick: () => { const t = ta.value.trim(); if (t) send({ t: "edit", id: m.id, text: t }); } }] });
  }

  function drawTyping() {
    const now = Date.now(), who = Object.entries(S.typing).filter(([n, t]) => now - t < 3500 && !sameName(n, S.me.name)).map(([n]) => n);
    typing.textContent = who.length ? who.slice(0, 3).join(", ") + (who.length > 1 ? " are" : " is") + " typing…" : "\u00a0";
  }

  // ---------- tools for mods ----------
  function modMenu(anchor) {
    const items = [{ head: "Moderator tools" },
      { label: "🧹 Clear the public chat", onclick: async () => { if (await confirmBox("Delete every public message?", "Clear")) send({ t: "mod", op: "clearchat" }); } },
      { label: "🖌 Clear the drawing board", onclick: async () => { if (await confirmBox("Erase the drawing board?", "Erase")) send({ t: "mod", op: "cleardraw" }); } },
      { label: "🔨 Banned people…", onclick: () => send({ t: "mod", op: "bans" }) }];
    if (isOwner()) items.push({ label: "👻 Jumpscare everyone", onclick: async () => { if (await confirmBox("Scare everybody online?", "Scare")) send({ t: "mod", op: "scare" }); } });
    menu(anchor, items);
  }
  offs.push(on("bans", (list) => {
    const body = h("div", { class: "col" }, list.length ? list.map((n) => h("div", { class: "row" }, h("span", { class: "grow" }, n),
      h("button", { class: "small", onclick: (e) => { send({ t: "mod", op: "unban", name: n }); e.currentTarget.closest(".row").remove(); } }, "Unban"))) : h("p", { class: "muted" }, "Nobody is banned."));
    modal({ title: "Banned people", body, actions: [{ label: "Close" }] });
  }));

  function emojiPop(anchor, pick) {
    const r = anchor.getBoundingClientRect();
    const pop = h("div", { class: "emoji glass", style: { left: Math.max(8, r.left) + "px", bottom: innerHeight - r.top + 8 + "px" } },
      EMOJI.map((e) => h("button", { class: "ghost", onclick: () => { pick(e); pop.remove(); } }, e)));
    $("#layer").append(pop);
    setTimeout(() => document.addEventListener("mousedown", function away(ev) { if (!pop.contains(ev.target)) { pop.remove(); document.removeEventListener("mousedown", away); } }), 0);
  }

  // ---------- live updates ----------
  offs.push(on("msg", (m) => {
    if (threadOf(m) === S.thread) { drawLog(sameName(m.n, S.me.name)); S.unread[S.thread] = 0; }
    delete S.typing[m.n]; drawSide(); drawTyping();
  }));
  offs.push(on("msgs", () => { drawLog(); drawSide(); }));
  offs.push(on("roster", () => { drawSide(); drawLog(); }));
  const t = setInterval(drawTyping, 1000);
  S.unread[S.thread] = 0;
  drawSide(); drawLog(true); drawTyping(); input.focus();
  return () => { offs.forEach((f) => f()); clearInterval(t); };
}
