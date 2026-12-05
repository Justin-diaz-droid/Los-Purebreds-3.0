# Local room test
Runs several simulated people against `public/index.html` with a stand-in chat server. Nothing touches the live site.

    python3 tools/test/run.py

Needs Python, the `playwright` package and Chrome or Chromium. Build first: `node tools/build.mjs`.
The account/password checks are switched off **in the test's in-memory copy only**, so this does not test logins.
If a login-code change breaks that patch, the script stops with an assertion.

The run also opens the in-site practice copy (`?pbsandbox=1`) and saves a picture to `tools/test/last-run.png`. Pictures from `assets/` look broken there because the test server does not serve them.
