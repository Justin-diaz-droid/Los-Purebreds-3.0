// games.js - the Games & Tools page: a small arcade (Snake, 2048, Tic-Tac-Toe), the AI, the link checker and placeholders.
import { ls } from "./state.js";
import { h, clear } from "./ui.js";
import { placeholder } from "./placeholders.js";

const best = (k) => +ls.get("best_" + k, "0") || 0;
const setBest = (k, v) => { if (v > best(k)) ls.set("best_" + k, String(v)); };

// ---------- Snake ----------
function snake(box) {
  const N = 20, S = 24, cv = h("canvas", { width: N * S, height: N * S, class: "game-canvas" }), g = cv.getContext("2d");
  const score = h("b", null, "0"), hi = h("span", { class: "muted" }, "Best " + best("snake"));
  let body, dir, next, food, timer, dead, pts;
  const spawn = () => { do food = [Math.floor(Math.random() * N), Math.floor(Math.random() * N)]; while (body.some((p) => p[0] === food[0] && p[1] === food[1])); };
  const reset = () => { body = [[10, 10], [9, 10], [8, 10]]; dir = next = [1, 0]; pts = 0; dead = false; score.textContent = "0"; spawn(); clearInterval(timer); timer = setInterval(tick, 110); };
  function tick() {
    dir = next;
    const hd = [body[0][0] + dir[0], body[0][1] + dir[1]];
    if (hd[0] < 0 || hd[1] < 0 || hd[0] >= N || hd[1] >= N || body.some((p) => p[0] === hd[0] && p[1] === hd[1])) { dead = true; clearInterval(timer); setBest("snake", pts); hi.textContent = "Best " + best("snake"); return paint(); }
    body.unshift(hd);
    if (hd[0] === food[0] && hd[1] === food[1]) { pts++; score.textContent = pts; spawn(); } else body.pop();
    paint();
  }
  function paint() {
    g.fillStyle = "#0b1020"; g.fillRect(0, 0, N * S, N * S);
    g.fillStyle = "#ff453a"; g.fillRect(food[0] * S + 3, food[1] * S + 3, S - 6, S - 6);
    body.forEach((p, i) => { g.fillStyle = i ? "#30d158" : "#a6f5b8"; g.fillRect(p[0] * S + 1, p[1] * S + 1, S - 2, S - 2); });
    if (dead) { g.fillStyle = "rgba(0,0,0,.6)"; g.fillRect(0, 0, N * S, N * S); g.fillStyle = "#fff"; g.font = "28px system-ui"; g.textAlign = "center"; g.fillText("Game over - press Enter", N * S / 2, N * S / 2); }
  }
  const turn = (d) => { if (d[0] + dir[0] || d[1] + dir[1]) next = d; };
  const keys = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] };
  const onkey = (e) => {
    if (e.target.closest && e.target.closest("input,textarea")) return;
    if (keys[e.key]) { e.preventDefault(); turn(keys[e.key]); } else if (e.key === "Enter" && dead) reset();
  };
  let sx, sy;
  cv.addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  cv.addEventListener("touchend", (e) => {
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return dead && reset();
    turn(Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)]);
  });
  addEventListener("keydown", onkey);
  box.append(h("div", { class: "row" }, "Score ", score, hi, h("button", { class: "small", onclick: reset }, "Restart")), cv, h("p", { class: "muted small-text" }, "Arrow keys or WASD. Swipe on a phone."));
  reset();
  return () => { clearInterval(timer); removeEventListener("keydown", onkey); };
}

// ---------- 2048 ----------
function g2048(box) {
  let grid, pts;
  const score = h("b", null, "0"), hi = h("span", { class: "muted" }, "Best " + best("2048")), board = h("div", { class: "g2048" });
  const empty = () => { const e = []; grid.forEach((r, y) => r.forEach((v, x) => !v && e.push([x, y]))); return e; };
  const add = () => { const e = empty(); if (!e.length) return; const [x, y] = e[Math.floor(Math.random() * e.length)]; grid[y][x] = Math.random() < 0.9 ? 2 : 4; };
  const reset = () => { grid = Array.from({ length: 4 }, () => [0, 0, 0, 0]); pts = 0; add(); add(); paint(); };
  const rot = (m) => m[0].map((_, i) => m.map((r) => r[i]).reverse());
  // Pure: slides the board in direction d (0 left, 1 up, 2 right, 3 down) and says what it would score. Changes nothing.
  function tryMove(d) {
    let gain = 0, m = grid;
    const slide = (row) => {
      const a = row.filter(Boolean);
      for (let i = 0; i < a.length - 1; i++) if (a[i] === a[i + 1]) { a[i] *= 2; gain += a[i]; a.splice(i + 1, 1); }
      while (a.length < 4) a.push(0);
      return a;
    };
    for (let i = 0; i < d; i++) m = rot(m);
    m = m.map(slide);
    for (let i = 0; i < (4 - d) % 4; i++) m = rot(m);
    return { m, gain, moved: JSON.stringify(m) !== JSON.stringify(grid) };
  }
  function move(d) {
    const r = tryMove(d);
    if (!r.moved) return;
    grid = r.m; pts += r.gain; add(); paint();
  }
  function paint() {
    score.textContent = pts; setBest("2048", pts); hi.textContent = "Best " + best("2048");
    clear(board);
    grid.flat().forEach((v) => board.append(h("div", { class: "t t" + Math.min(v, 2048) }, v || "")));
    if (!empty().length && ![0, 1, 2, 3].some((d) => tryMove(d).moved)) board.append(h("div", { class: "g-over" }, "No moves left"));
  }
  const map = { ArrowLeft: 0, ArrowUp: 1, ArrowRight: 2, ArrowDown: 3, a: 0, w: 1, d: 2, s: 3 };
  const onkey = (e) => { if (e.target.closest && e.target.closest("input,textarea")) return; if (e.key in map) { e.preventDefault(); move(map[e.key]); } };
  let sx, sy;
  board.addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  board.addEventListener("touchend", (e) => {
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 25) return;
    move(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 0 : 2) : (dy < 0 ? 1 : 3));
  });
  addEventListener("keydown", onkey);
  box.append(h("div", { class: "row" }, "Score ", score, hi, h("button", { class: "small", onclick: reset }, "Restart")), board, h("p", { class: "muted small-text" }, "Arrow keys or WASD. Swipe on a phone."));
  reset();
  return () => removeEventListener("keydown", onkey);
}

// ---------- Tic-Tac-Toe against the computer (it never loses) ----------
function ttt(box) {
  const L = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
  let b = Array(9).fill(""), wins = +ls.get("ttt_w", "0"), ties = +ls.get("ttt_t", "0");
  const win = (s) => { for (const [x, y, z] of L) if (s[x] && s[x] === s[y] && s[y] === s[z]) return s[x]; return s.every(Boolean) ? "tie" : ""; };
  const mm = (s, me) => {   // minimax: returns [score, move]; "O" is the computer
    const w = win(s);
    if (w) return [w === "O" ? 1 : w === "X" ? -1 : 0, -1];
    let top = [me === "O" ? -2 : 2, -1];
    s.forEach((v, i) => { if (v) return; s[i] = me; const r = mm(s, me === "O" ? "X" : "O")[0]; s[i] = ""; if (me === "O" ? r > top[0] : r < top[0]) top = [r, i]; });
    return top;
  };
  const status = h("p", { class: "muted" }), cells = h("div", { class: "ttt" });
  function paint() {
    clear(cells);
    const w = win(b);
    b.forEach((v, i) => cells.append(h("button", { class: "ttt-cell", disabled: !!v || !!w, onclick: () => play(i) }, v)));
    status.textContent = w ? (w === "tie" ? "A tie." : w === "X" ? "You won!" : "The computer won.") : "Your move (X)";
  }
  function play(i) {
    b[i] = "X";
    if (!win(b)) b[mm(b, "O")[1]] = "O";
    const w = win(b);
    if (w === "X") { wins++; ls.set("ttt_w", wins); } else if (w === "tie") { ties++; ls.set("ttt_t", ties); }
    paint();
  }
  box.append(status, cells, h("div", { class: "row" }, h("button", { class: "small", onclick: () => { b = Array(9).fill(""); paint(); } }, "New game"), h("span", { class: "muted small-text" }, "Wins and ties are saved on this device.")));
  paint();
}

const TABS = [
  ["arcade", "🎮 Arcade"], ["ai", "🤖 AI"], ["links", "🔗 Link Checker"], ["linux", "🐧 Linux"], ["emulator", "🕹️ Emulator"], ["upload", "📦 Upload a game"],
];

export function mount(el) {
  let stop = null, active = ls.get("gtab", "arcade"), game = "snake", mine = 0;
  const bar = h("div", { class: "subtabs" }), body = h("div");
  el.append(h("h1", { style: { marginBottom: "12px" } }, "Games & Tools"), bar, body);

  async function show() {
    const n = ++mine;
    if (stop) { try { stop(); } catch {} stop = null; }
    clear(bar); clear(body);
    TABS.forEach(([id, label]) => bar.append(h("button", { class: id === active ? "pri small" : "small", onclick: () => { active = id; ls.set("gtab", id); show(); } }, label)));
    if (active === "arcade") {
      const box = h("div", { class: "col game-box glass" });
      const pick = h("div", { class: "row" }, [["snake", "Snake"], ["2048", "2048"], ["ttt", "Tic-Tac-Toe"]].map(([id, l]) =>
        h("button", { class: id === game ? "pri small" : "small", onclick: () => { game = id; show(); } }, l)));
      body.append(pick, box);
      stop = ({ snake, 2048: g2048, ttt }[game])(box) || null;
    } else if (active === "ai") {
      const m = await import("./ai.js"); if (n !== mine) return; stop = m.mount(body) || null;
    } else if (active === "links") {
      const m = await import("./tools.js"); if (n !== mine) return; m.mountLinkCheck(body);
    } else if (active === "linux") {   // the old Linux page (public/vm/) runs in a frame; its Close button calls window.__pbVm.close()
      window.__pbVm = { close() { active = "arcade"; show(); } };
      body.append(h("iframe", { src: "/vm/index.html", class: "vm-frame glass", title: "Linux", allow: "fullscreen" }));
    } else body.append(placeholder(active));
  }
  show();
  return () => stop && stop();
}
