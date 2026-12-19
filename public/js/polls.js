// polls.js - make a poll, vote, see who voted. Votes are counted by the server so nobody can vote twice.
import { S, on, isMod, sameName } from "./state.js";
import { h, clear, ago, confirmBox, toast } from "./ui.js";
import { send, needBoard } from "./net.js";

export function mount(el) {
  const list = h("div", { class: "col" });
  const draw = () => {
    clear(list);
    const polls = [...(S.docs.polls || [])].reverse();
    if (!polls.length) list.append(h("p", { class: "muted" }, "No polls yet."));
    for (const p of polls) {
      const total = p.d.opts.reduce((n, o) => n + o.v.length, 0), mine = sameName(p.by, S.me.name);
      list.append(h("section", { class: "poll glass" },
        h("div", { class: "row" }, h("h3", { class: "grow" }, p.d.q), p.d.closed && h("span", { class: "chip" }, "CLOSED")),
        h("small", { class: "muted" }, p.by + " · " + ago(p.ts) + (p.d.multi ? " · pick any" : "")),
        p.d.opts.map((o, i) => {
          const pct = total ? Math.round((o.v.length / total) * 100) : 0, chosen = o.v.some((n) => sameName(n, S.me.name));
          return h("button", { class: "poll-opt" + (chosen ? " on" : ""), disabled: p.d.closed, title: o.v.join(", "), onclick: () => send({ t: "vote", id: p.id, opt: i }) },
            h("i", { style: { width: pct + "%" } }), h("span", { class: "grow" }, (chosen ? "✓ " : "") + o.t), h("b", null, o.v.length + " · " + pct + "%"));
        }),
        (mine || isMod()) && h("div", { class: "row" },
          h("button", { class: "small", onclick: () => send({ t: "put", coll: "polls", id: p.id, data: { closed: !p.d.closed } }) }, p.d.closed ? "Reopen" : "Close"),
          h("button", { class: "small danger", onclick: async () => { if (await confirmBox("Delete this poll?", "Delete")) send({ t: "rm", coll: "polls", id: p.id }); } }, "Delete"))));
    }
  };
  const q = h("input", { type: "text", maxLength: 200, placeholder: "Ask a question" });
  const opts = h("textarea", { placeholder: "One answer per line (2 to 10)", rows: 4 });
  const multi = h("input", { type: "checkbox" });
  el.append(h("h1", { style: { marginBottom: "12px" } }, "Polls"),
    h("div", { class: "col glass", style: { padding: "14px", marginBottom: "14px" } }, q, opts,
      h("div", { class: "row" }, h("label", { class: "check" }, multi, "Allow several answers"), h("span", { class: "grow" }),
        h("button", { class: "pri", onclick: () => {
          const o = opts.value.split("\n").map((x) => x.trim()).filter(Boolean);
          if (!q.value.trim() || o.length < 2) return toast("Add a question and at least two answers.", true);
          send({ t: "put", coll: "polls", data: { q: q.value, opts: o, multi: multi.checked } }); q.value = ""; opts.value = "";
        } }, "Create poll"))),
    list);
  needBoard("polls"); draw();
  return on("docs:polls", draw);
}
