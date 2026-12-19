// ai.js - ask the AI. Answers stream in as they are written. Pictures can be attached for the models that can see.
import { h, clear, toast, pickImage } from "./ui.js";

// Very small formatter: ``` code blocks and `inline code`, everything else stays plain text.
function format(text) {
  const out = [];
  text.split(/(```[\s\S]*?(?:```|$))/g).forEach((part) => {
    if (part.startsWith("```")) out.push(h("pre", null, h("code", null, part.replace(/^```\w*\n?/, "").replace(/```$/, ""))));
    else part.split(/(`[^`\n]+`)/g).forEach((p) => out.push(p.startsWith("`") && p.endsWith("`") && p.length > 2 ? h("code", null, p.slice(1, -1)) : p));
  });
  return out;
}

export function mount(el) {
  const history = [];
  let ctl = null, pic = "";
  const log = h("div", { class: "ai-log" }), model = h("select", { style: { width: "auto" } }), pre = h("span", { class: "muted small-text" });
  const input = h("textarea", { rows: 2, placeholder: "Ask anything…" });
  const go = h("button", { class: "pri" }, "Send");
  fetch("/api/ai").then((r) => r.json()).then((j) => {
    if (j.error) return log.append(h("p", { class: "err" }, j.error));
    j.models.forEach((m) => model.append(h("option", { value: m.id }, m.label)));
  }).catch(() => log.append(h("p", { class: "err" }, "The AI couldn't be reached.")));

  const add = (role, text) => { const b = h("div", { class: "ai-msg " + role }, format(text)); log.append(b); log.scrollTop = log.scrollHeight; return b; };
  async function ask() {
    if (ctl) { ctl.abort(); return; }
    const text = input.value.trim();
    if (!text) return;
    history.push({ role: "user", content: text, images: pic ? [pic] : undefined });
    add("user", text); input.value = ""; pic = ""; pre.textContent = "";
    const box = add("bot", "…"); let acc = "";
    ctl = new AbortController(); go.textContent = "Stop";
    try {
      const r = await fetch("/api/ai", { method: "POST", headers: { "content-type": "application/json" }, signal: ctl.signal, body: JSON.stringify({ model: model.value, messages: history.map(({ role, content, images }) => ({ role, content, images })) }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "The AI is unavailable.");
      const reader = r.body.getReader(), dec = new TextDecoder(); let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop();
        for (const ln of lines) {
          if (!ln.startsWith("data:") || ln.includes("[DONE]")) continue;
          try { const j = JSON.parse(ln.slice(5)); if (j.response) { acc += j.response; box.replaceChildren(...format(acc)); log.scrollTop = log.scrollHeight; } } catch {}
        }
      }
      history.push({ role: "assistant", content: acc || "(no answer)" });
    } catch (e) {
      if (e.name !== "AbortError") { box.replaceChildren(h("span", { class: "err" }, e.message)); history.pop(); }
      else if (acc) history.push({ role: "assistant", content: acc });
    }
    ctl = null; go.textContent = "Send";
  }
  go.onclick = ask;
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(); } });
  el.append(h("div", { class: "ai glass" }, h("div", { class: "row" }, h("img", { src: "assets/pure_ai_logo.svg", alt: "", style: { height: "30px" } }), h("b", null, "Pure AI")), log,
    h("div", { class: "row" }, model, h("button", { class: "small", onclick: async () => { const d = await pickImage({ maxSide: 1024, maxChars: 900000 }); if (d) { pic = d; pre.textContent = "Picture attached"; } } }, "🖼 Attach"), pre,
      h("span", { class: "grow" }), h("button", { class: "small ghost", onclick: () => { history.length = 0; clear(log); } }, "New chat")),
    h("div", { class: "row", style: { flexWrap: "nowrap" } }, input, go)));
  return () => ctl && ctl.abort();
}
