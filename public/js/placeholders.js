// placeholders.js - stand-ins for the features of the old code base that were removed in the rewrite.
// Each entry says what the feature was, so it is easy to decide later what to bring back.
// To rebuild one: write its module in public/js/, then replace the placeholder(...) call where it is used.
import { h } from "./ui.js";

export const PLACEHOLDERS = {
  emulator: { icon: "🕹️", title: "Emulator", was: "Retro game emulator inside Games & Media.", note: "Needs an emulator core (for example EmulatorJS) and a place to keep ROMs you own." },
  linux: { icon: "🐧", title: "Linux in the browser", was: "A tiny Linux machine (v86) with the Alpine disc, served through the Worker.", note: "Needs the v86 files again (libv86.js, v86.wasm, BIOS, ISO) and a route in src/worker.js." },
  upload: { icon: "📦", title: "Upload a game", was: "Members could upload their own HTML games and share them in the room.", note: "Needs a new 'games' board in src/room.js and a sandboxed iframe viewer." },
  pureai: { icon: "🎙️", title: "Pure AI voice assistant", was: "Hold Tab to talk to a spoken assistant. (The text AI is still in Games > AI.)", note: "Needs speech recognition + speech synthesis in the browser and a short-answer prompt in src/ai.js." },
  music: { icon: "🎵", title: "PureTube Music", was: "A music tab with timed lyrics from LRCLIB.", note: "Needs the /api/yt/music and /api/yt/lyrics routes back in src/youtube.js." },
  library: { icon: "📚", title: "PureTube library", was: "For You, likes, saved videos, history and subscriptions, plus Google sign-in sync.", note: "Needs a per-user library record in src/store.js and the Google device-flow routes." },
  channels: { icon: "📺", title: "Channel pages & comments", was: "Official channel pictures, banners, Shorts and YouTube comments.", note: "Needs YT_API_KEY and the channel/comment routes in src/youtube.js." },
  layouts: { icon: "🪟", title: "Other layouts", was: "Discord, iOS, Canvas, Google Docs and Chromebook looks, plus the liquid-glass engine.", note: "The rewrite has one layout with a light/dark theme, an accent color and wallpapers." },
  email: { icon: "✉️", title: "Email sign-up & recovery", was: "Sign up with an emailed 4-digit code (Resend or Brevo).", note: "Accounts are username + password only now. A forgotten password cannot be recovered." },
  cloaks: { icon: "🎭", title: "Tab cloaks", was: "Change the tab title and icon so the site looks like another page.", note: "Small to rebuild: set document.title and the favicon link from a saved choice." },
  quote: { icon: "💬", title: "Make a Quote", was: "Turn a message into a quote picture.", note: "Needs a canvas renderer for a chosen message." },
  docs: { icon: "📝", title: "Live editing of tabs", was: "Edit tabs and sub-tabs together like Google Docs.", note: "Needs a shared 'pages' board with per-field merging." },
};

export function placeholder(key) {
  const p = PLACEHOLDERS[key] || { icon: "🧩", title: key, was: "", note: "" };
  return h("div", { class: "placeholder glass" },
    h("div", { class: "big" }, p.icon),
    h("span", { class: "ph-tag" }, "Placeholder · removed in the rewrite"),
    h("h2", null, p.title),
    h("p", null, p.was),
    h("p", { class: "muted small-text" }, p.note));
}
