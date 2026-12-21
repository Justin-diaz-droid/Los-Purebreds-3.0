# ProxyBred WISP relay

ProxyBred (like GUST) fetches pages with libcurl.js in the browser and sends the traffic through a WISP relay.
Public relays come and go, which is the main reason pages fail to load. Running your own makes it reliable.

1. Put this folder in its own GitHub repo (or use a Render "Web Service" with this folder as the root).
2. Build command: `npm install`   Start command: `npm start`
3. Your relay is `wss://YOUR-APP.onrender.com/wisp/` (any path works; keep the trailing slash).
4. Put that one line in `proxybred/wisp-url.txt`, then run `node tools/build-proxybred.mjs` and deploy the site.
   (Or, without rebuilding: in ProxyBred, Settings -> WISP -> paste it as the server.)

Free hosts sleep when idle, so the first page after a quiet spell can take ~30 seconds.
Don't run this on Cloudflare Workers: they cap outbound connections far below what a web page needs.

## If sites answer with errors (DuckDuckGo "Oops...", YouTube stuck on grey boxes)

That means the relay connected but the site refused it. Sites block the shared servers that public relays run on, and
often block cloud hosts like Render too. A relay on a home internet connection is much less likely to be blocked.

Run it on a computer at home that stays on:

1. Install Node.js, then in this folder run `npm install` and `npm start` (listens on port 5001).
2. Install `cloudflared` (free) and run: `cloudflared tunnel --url http://localhost:5001`
3. It prints an address like `https://random-words.trycloudflare.com`. Your relay is `wss://random-words.trycloudflare.com/wisp/`
4. In ProxyBred: Settings -> WISP -> paste it as the server. No rebuild needed.

That address changes each time you restart the tunnel. For a fixed address, use a named Cloudflare Tunnel on a domain you own, then put it in `proxybred/wisp-url.txt` and rebuild.
