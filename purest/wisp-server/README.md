# Purest WISP relay

Purest (like GUST) fetches pages with libcurl.js in the browser and sends the traffic through a WISP relay.
Public relays come and go, which is the main reason pages fail to load. Running your own makes it reliable.

1. Put this folder in its own GitHub repo (or use a Render "Web Service" with this folder as the root).
2. Build command: `npm install`   Start command: `npm start`
3. Your relay is `wss://YOUR-APP.onrender.com/wisp/` (any path works; keep the trailing slash).
4. Put that one line in `purest/wisp-url.txt`, then run `node tools/build-purest.mjs` and deploy the site.
   (Or, without rebuilding: in Purest, Settings -> WISP -> paste it as the server.)

Free hosts sleep when idle, so the first page after a quiet spell can take ~30 seconds.
Don't run this on Cloudflare Workers: they cap outbound connections far below what a web page needs.
