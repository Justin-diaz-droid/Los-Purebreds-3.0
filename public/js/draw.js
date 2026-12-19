// draw.js - a drawing board everybody shares. Strokes are small records kept by the room; mods can clear the board.
import { S, on, isMod, sameName } from "./state.js";
import { h } from "./ui.js";
import { send, needBoard } from "./net.js";

const W = 1000, H = 600, MAX_PTS = 300;

export function mount(el) {
  let color = "#ffffff", size = 5, erase = false, cur = null;
  const mine = new Set();   // ids of strokes I drew myself (already on the canvas, so the echo is skipped)
  const cv = h("canvas", { class: "draw-canvas", width: W, height: H });
  const g = cv.getContext("2d");

  function line(s) {
    g.save();
    g.globalCompositeOperation = s.e ? "destination-out" : "source-over";
    g.strokeStyle = s.c; g.lineWidth = s.w; g.lineCap = g.lineJoin = "round";
    g.beginPath();
    g.moveTo(s.pts[0], s.pts[1]);
    if (s.pts.length === 2) g.lineTo(s.pts[0] + 0.1, s.pts[1]);
    for (let i = 2; i < s.pts.length; i += 2) g.lineTo(s.pts[i], s.pts[i + 1]);
    g.stroke(); g.restore();
  }
  const redraw = () => { g.clearRect(0, 0, W, H); (S.docs.draw || []).forEach((it) => line(it.d)); };
  const pos = (e) => { const r = cv.getBoundingClientRect(); return [Math.round(((e.clientX - r.left) / r.width) * W), Math.round(((e.clientY - r.top) / r.height) * H)]; };
  const flush = () => {
    if (!cur || cur.pts.length < 2) return;
    const id = "s" + Math.random().toString(36).slice(2, 10);
    mine.add(id); (S.docs.draw || (S.docs.draw = [])).push({ id, ts: Date.now(), by: S.me.name, d: { ...cur, pts: cur.pts.slice() } });
    send({ t: "put", coll: "draw", id, data: { pts: cur.pts, c: cur.c, w: cur.w, e: cur.e } });
    cur.pts = cur.pts.slice(-2);   // a long line continues from where the last piece ended
  };
  cv.addEventListener("pointerdown", (e) => { cv.setPointerCapture(e.pointerId); cur = { pts: pos(e), c: color, w: size, e: erase }; line(cur); });
  cv.addEventListener("pointermove", (e) => {
    if (!cur) return;
    const [x, y] = pos(e), n = cur.pts.length;
    if (Math.abs(x - cur.pts[n - 2]) + Math.abs(y - cur.pts[n - 1]) < 2) return;
    cur.pts.push(x, y); line({ ...cur, pts: cur.pts.slice(-4) });
    if (cur.pts.length >= MAX_PTS * 2 - 2) flush();
  });
  const end = () => { if (cur) { flush(); cur = null; } };
  cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);

  const swatch = (c) => h("button", { class: "swatch", style: { background: c }, title: c, onclick: () => { color = c; erase = false; sync(); } });
  const eraser = h("button", { class: "small", onclick: () => { erase = !erase; sync(); } }, "Eraser");
  const sync = () => eraser.classList.toggle("pri", erase);
  const bar = h("div", { class: "draw-bar glass" },
    ["#ffffff", "#000000", "#ff453a", "#ff9f0a", "#ffd60a", "#30d158", "#0a84ff", "#bf5af2"].map(swatch),
    h("input", { type: "color", value: color, oninput: (e) => { color = e.target.value; erase = false; sync(); } }),
    h("input", { type: "range", min: 1, max: 40, value: size, style: { width: "110px" }, oninput: (e) => (size = +e.target.value), title: "Brush size" }),
    eraser,
    h("button", { class: "small", title: "Undo my last line", onclick: () => {
      const last = [...(S.docs.draw || [])].reverse().find((x) => sameName(x.by, S.me.name));
      if (last) send({ t: "rm", coll: "draw", id: last.id });
    } }, "Undo"),
    isMod() && h("button", { class: "small danger", onclick: () => confirm("Erase the whole board for everyone?") && send({ t: "mod", op: "cleardraw" }) }, "Clear all"));

  el.append(h("div", { class: "draw" }, bar, h("div", { class: "draw-wrap" }, cv)));
  needBoard("draw"); redraw();
  return on("docs:draw", (it) => {
    if (it && !it.removed && mine.has(it.id)) { mine.delete(it.id); return; }   // my own line is already drawn
    redraw();
  });
}
