# Local room test
Runs several simulated people against `public/index.html` with a stand-in chat server. Nothing touches the live site.

    python3 tools/test/run.py

Needs Python, the `playwright` package and Chrome or Chromium. Build first: `node tools/build.mjs`.
The account/password checks are switched off **in the test's in-memory copy only**, so this does not test logins.
If a login-code change breaks that patch, the script stops with an assertion.

The run also opens the in-site practice copy (`?pbsandbox=1`) and saves a picture to `tools/test/last-run.png`. Pictures from `assets/` look broken there because the test server does not serve them.

Two more scripts run the **real** login rules or a single feature (they need the same setup):

    python3 tools/test/access.py   # access requests, approve / decline / invite, wrong password
    python3 tools/test/music.py    # PureTube's YouTube Music tab with a pretend music API
    python3 tools/test/puretube.py # welcome screen, hover preview, Watch later / Liked / History, music home (pretend videos)

`node tools/test/google.mjs` checks the Google sign-in routes against a pretend Google.

`python3 tools/test/zoom.py` checks the drawing-board zoom buttons, Move mode and touch drawing while zoomed.

- `touchfb.py`: touch drawing still works if the browser sends no pointer events for touch.
- `gate.py`, `signin.py`, `accounts.mjs`: email accounts.

- `lyrics.mjs` (Worker: LRCLIB timed lyrics with a pretend LRCLIB) and `lyrics.py` (PureTube Music lyrics tab: highlight, auto-scroll, click-to-seek, timing nudge).

- `bugs.mjs` (Worker: bug reports, owner password, rate limits) and `bugs.py` (More menu → Bug reports panel: send, accept, deny, copy, closed list).

- `aiattach.mjs` (Worker: photos go to a vision model, text limits) and `aiattach.py` (AI subtab and Pure AI: attach photo + text file, send, follow-up). `zoom.py` also checks drawing after pinch-zooming.
- `cloak.py` checks the Cloaks panel: about:blank, blob:, file download, tab disguise, panic key.
- `shapes.py` checks every shape, Shade, Blend, replay and syncing to a second person.
- `layers.py` checks drawing-board layers: eraser per layer, paper colours, hide / lock, order, bucket fill, restyling a selected shape, syncing to a second person, deleting a layer, reload.
