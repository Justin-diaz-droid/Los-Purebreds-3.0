// scare.js - the owner's jumpscare: a loud picture and sound shown to everybody online for a moment.
import { on } from "./state.js";
import { $ } from "./ui.js";

let timer;
export function showScare() {
  const box = $("#scare"), audio = $("audio", box);
  box.hidden = false;
  try { audio.currentTime = 0; audio.volume = 1; audio.play().catch(() => {}); } catch {}
  clearTimeout(timer);
  timer = setTimeout(hide, 2600);
}
function hide() { const box = $("#scare"); box.hidden = true; try { $("audio", box).pause(); } catch {} }
$("#scare").addEventListener("click", hide);
on("scare", showScare);
