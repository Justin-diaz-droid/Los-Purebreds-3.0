// tools.js - the Link Checker ("is it me or is the site down?") and the bug report board.
import { S, ls, isOwner } from "./state.js";
import { h, clear, ago, toast } from "./ui.js";
import { api } from "./net.js";

// ---------- Link Checker ----------
// Two tests: Cloudflare asks the site (the server route), and this browser asks the site itself. The answers together tell the story.
export function mountLinkCheck(el) {
  const input = h("input", { type: "url", placeholder: "https://example.com", autocomplete: "off", spellcheck: false });
  const out = h("div", { class: "col" });
  async function mine(url) {   // can this browser reach it? (no-cors: we only learn "answered" or "failed")
    const t = Date.now();
    try { await fetch(url, { mode: "no-cors", cache: "no-store", signal: AbortSignal.timeout(7000) }); return { ok: true, ms: Date.now() - t }; } catch { return { ok: false, ms: Date.now() - t }; }
  }
  async function run() {
    let u = input.value.trim();
    if (!u) return;
    if (!/^https?:\/\//i.test(u)) u = "https://" + u;
    clear(out).append(h("div", { class: "spin" }));
    const [server, local] = await Promise.all([api("/api/linkcheck?u=" + encodeURIComponent(u)).catch((e) => ({ error: e.message })), mine(u)]);
    clear(out);
    if (server.error) return out.append(h("p", { class: "err" }, server.error));
    const verdict = server.up && local.ok ? ["✅ Working", "It is up and your network can reach it."]
      : server.up && !local.ok ? ["🚫 Probably blocked here", "The site is up from Cloudflare, but this network couldn't reach it. Something on your network may be blocking it."]
      : !server.up && !local.ok ? ["⚠️ Down for everyone", "Neither Cloudflare nor your network could reach it."]
      : ["🤔 Odd", "Cloudflare couldn't reach it, but you can. It may block data centers."];
    out.append(h("h3", null, verdict[0]), h("p", null, verdict[1]),
      h("p", { class: "muted small-text" }, `Cloudflare: ${server.up ? "answered " + server.status : server.reason} (${server.ms} ms) · This browser: ${local.ok ? "answered" : "failed"} (${local.ms} ms)`));
  }
  input.addEventListener("keydown", (e) => e.key === "Enter" && run());
  el.append(h("div", { class: "col glass", style: { padding: "16px" } }, h("p", { class: "muted" }, "Check whether a website is down for everybody or only blocked on this network."),
    h("div", { class: "row", style: { flexWrap: "nowrap" } }, input, h("button", { class: "pri", onclick: run }, "Check")), out));
}

// ---------- Bug reports ----------
export function mountBugs(el) {
  const list = h("div", { class: "col" });
  async function load() {
    clear(list).append(h("div", { class: "spin" }));
    try {
      const { items } = await api("/api/bugs/list");
      clear(list);
      if (!items.length) list.append(h("p", { class: "muted" }, "No reports yet."));
      for (const b of items) {
        const act = (a, label, danger) => h("button", { class: "small" + (danger ? " danger" : ""), onclick: async () => { try { await api("/api/bugs/decide", { token: ls.get("owner"), id: b.id, act: a }); load(); } catch (e) { toast(e.message, true); } } }, label);
        list.append(h("article", { class: "glass bug" }, h("div", { class: "row" }, h("b", { class: "grow" }, b.title), h("span", { class: "chip " + b.status }, b.status.toUpperCase())),
          h("p", { style: { whiteSpace: "pre-wrap" } }, b.body), h("small", { class: "muted" }, b.name + " · " + ago(b.at)),
          isOwner() && h("div", { class: "row" }, act("accept", "Accept"), act("deny", "Deny"), act("fixed", "Fixed"), act("reopen", "Reopen"), act("delete", "Delete", true))));
      }
    } catch (e) { clear(list).append(h("p", { class: "err" }, e.message)); }
  }
  const title = h("input", { type: "text", maxLength: 120, placeholder: "Short title" }), body = h("textarea", { maxLength: 3000, placeholder: "What went wrong? What did you click?" });
  el.append(h("div", { class: "col glass", style: { padding: "14px", marginBottom: "12px" } }, h("h3", null, "Report a bug"), title, body,
    h("div", { class: "row" }, h("span", { class: "grow" }), h("button", { class: "pri", onclick: async () => {
      try {
        await api("/api/bugs/add", { title: title.value, body: body.value, name: S.me.name, info: navigator.userAgent.slice(0, 200) + " · " + location.hash });
        title.value = body.value = ""; toast("Thanks! Report sent."); load();
      } catch (e) { toast(e.message, true); }
    } }, "Send report"))), list);
  load();
}
