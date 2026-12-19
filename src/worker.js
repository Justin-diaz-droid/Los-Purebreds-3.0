// Los Purebreds 3.0 - Cloudflare Worker entry point. It only routes requests:
//   /ws?room=main        -> the chat room (Durable Object "Room", see room.js)
//   /api/acct|avatar|bugs -> accounts, pictures and bug reports (Durable Object "Store", see store.js)
//   /api/ai, /api/linkcheck, /api/yt/*  -> small helpers
//   anything else        -> the static site in /public
import { Room } from "./room.js";
import { Store } from "./store.js";
import { aiApi } from "./ai.js";
import { linkCheck } from "./linkcheck.js";
import { ytApi } from "./youtube.js";
import { vmFile } from "./vm.js";
import { CORS } from "./util.js";

export { Room, Store };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const p = url.pathname;

    if (p === "/ws") {
      const room = (url.searchParams.get("room") || "main").replace(/[^\w-]/g, "").slice(0, 64) || "main";
      return env.ROOM.get(env.ROOM.idFromName(room)).fetch(request);
    }
    if (p.startsWith("/api/")) {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
      if (p.startsWith("/api/acct/") || p.startsWith("/api/avatar/") || p.startsWith("/api/bugs/")) {
        return env.STORE.get(env.STORE.idFromName("main")).fetch(request);
      }
      if (p === "/api/ai") return aiApi(request, env);
      if (p === "/api/linkcheck") return linkCheck(request, url);
      if (p.startsWith("/api/yt/")) return ytApi(request, url, env);
      if (p.startsWith("/api/vm/")) return vmFile(request, url, ctx);
      return new Response("not found", { status: 404 });
    }
    return env.ASSETS.fetch(request);
  },
};
