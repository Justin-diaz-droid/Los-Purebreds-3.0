# Los Purebreds 3.0

A group chat website for Los Purebreds, with a home screen, image gallery, polls, tier lists, games, media and more. It runs on Cloudflare Workers.

## Project structure

```
.github/workflows/    Automation (version bump workflow)
public/
  index.html          The whole front end (page, styles and scripts)
  assets/             Images, icons, sounds and wallpapers used by the site
    favicon.png         Browser tab icon
    mascot_logo.png     The gentleman mascot
    icons/              Home-screen tile icons and top bar tab icons
    jumpscare/          Jumpscare picture and sound
    wallpapers/         Desktop mode backgrounds
src/                  Worker code (server side): the chat relay and the cloud storage
wrangler.jsonc        Cloudflare Workers configuration
README.md             This file
```

## New sign-in screens and Home look (v4)

- **Sign-in screens** (`script#lp-login-v4` has the shared look; `script#v3-js` `start()` draws Welcome back, Welcome, Room code, Create an Account, Sign in and You're all set; `script#px-flow` `loadScr()` draws Loading and Done). Dark wallpaper with liquid-glass blue pills, buttons and fields (the mock-up look). Sizes are written in `u` (1u = 1px of the 1534x918 mock-up) and scaled by `--s`.
- **Create an Account** needs a username of 3+ characters and a password of 5+ (`MINU` / `MINP` in `start()`); older shorter accounts can still sign in. If the name already has a password the screen comes back with "That username is already taken".
- **Loading** has Skip loading and Go to offline mode (view-only); the old Cancel button and the layout picker step are gone (Settings -> Appearance still sets the layout; Settings -> Account has Sign me in automatically).
- **Top bar and Home** (`style#lp-ui-v4-css`, end of the file): liquid-glass bar with a Users Online pill, round icon tabs (open tab = ring, names are tooltips), Search, + and More. Home shows the mascot, a glass "Los Purebreds 3.0" pill and round glass icons (names show on hover and in edit mode). Hide top bar lives in More on every screen size. Tune the glass with `--g4-fill`, `--g4-rim`, `--g4-blur`, `--g4-ring`; fonts are `--f4` (Google Sans, with Google Sans Flex / Outfit as free stand-ins) and `--f4h` (Itim, the handwriting on Home).

## Bans follow the browser

Banning a name also bans the browsers that name has joined from (`reg.bd`, a hashed per-browser id `pb_dev` that the join message carries), so a banned person can't just make a new account or rename. A banned browser that tries a banned name is added too. Unban removes the name and its browsers. This can't stop someone who clears site data or switches browser/device; the host never sees IP addresses.

## Liquid glass engine (`script#lg-engine`)

A JavaScript port of [liquid-rust](https://github.com/al1h3n/liquid-rust) (MIT / Apache-2.0): same presets (regular, clear, clear bar, tinted), same size adaptation, squircle corners (Figma 60 %), Snell refraction with dispersion, frost, the kit's tone mapping, rim lights, shade and hairlines, light from the top. A page can't be read back as a GPU texture, so each element gets (1) a refraction map used by an SVG `feDisplacementMap` inside `backdrop-filter` (Chromium, Edge, Brave, Opera) and (2) an overlay image drawn from the same distance field as the element's own background. Other browsers get the frost blur plus the same lighting. No new files: everything is inside `index.html`.

- **Add or change glass:** edit `LG.RULES` (selector, preset, `bias` = how much more opaque than the slider, `press` = lights up where touched). Login screens use the `root:"shadow"` rules.
- **Settings -> Appearance -> Glass opacity** is the transparency slider (0 ultra clear, 50 default, 100 fully tinted). Reduce Transparency and Increase Contrast are honoured.
- **Only the Los Purebreds layout** (`data-lay="lp"`) gets liquid glass; Discord, Google Docs (`docs`), Canvas and iOS are untouched, and the engine removes itself if the layout changes.
- Chat bubbles stay light CSS blur on purpose (hundreds of them); everything else that was glass uses the engine.

## ProxyBred (its own tab)

A proxy browser built on [GUST](https://github.com/nautilus-os/GUST) by Nautilus Labs (AGPL-3.0). It has its own top bar tab and sidebar row (`<script id="proxybred-tab-js">`, key `proxybred`), which shows `/proxybred/` in an iframe the first time the tab is opened. The tab icon is `public/assets/icons/proxybred.png` (a placeholder: replace the file). The first card in Games & Media -> Proxy also opens the tab. Pages are fetched in the browser with libcurl.js (WebAssembly) through a WISP relay, rewritten, and run in a sandboxed iframe, so their JavaScript, modules, fetch and timers run normally.

- **Files:** `proxybred/gust-upstream.html` (untouched GUST), `tools/build-proxybred.mjs` (every change ProxyBred makes, each must match exactly once), `public/proxybred/index.html` (generated, don't edit), `public/proxybred/source.zip` (AGPL source offer, generated), `proxybred/wisp-server/` (a relay you can deploy), `proxybredWisp` in `package.json`.
- **Rebuild:** `node tools/build-proxybred.mjs` (then `node tools/build.mjs` for the main page). To take a newer GUST, replace `proxybred/gust-upstream.html` and rebuild.
- **Relay:** pages only load if the WISP relay is up. With `proxybredWisp` in `package.json` empty ProxyBred uses GUST's public relay list, which comes and goes. Deploy `proxybred/wisp-server/` (see its README), put its `wss://.../wisp/` address in `proxybredWisp` in `package.json`, and rebuild.
- **Engines:** Scramjet loads pages first (service worker `public/proxybred/sw.js`, glue `proxybred/proxybred-sj.js`, generated files in `public/proxybred/sj/`). GUST takes over if Scramjet can't start, a page times out or answers 403/429/5xx, or you press "Use GUST instead". Form POSTs that GUST itself sends still use GUST. Run `npm install` before rebuilding. Needs https (or localhost). GUST's find, inspector, extensions, ad blocking and media viewers don't act on Scramjet pages.
- **Self-update is off** (upstream's updater would replace ProxyBred with GUST). The built-in card is `PROXYBRED` in `<script id="proxy-js">`; it isn't in the shared list, so it can't be deleted.
- **License:** ProxyBred is AGPL-3.0 because GUST is. Keep `/proxybred/source.zip` published and keep the credits in ProxyBred's Settings -> About.
- Known GUST limits apply: native WebSockets, WebRTC and service workers inside proxied pages, and some very heavy sites.

## Layouts

Settings → Layout picks how the site is arranged: **Los Purebreds** (the default), **Google Docs**, or **Canvas**.

The **Canvas** layout copies the school Canvas look: a dark navigation rail on the left (Account = Settings, Dashboard, Courses, Users Online, Changelog, History, Add Tabs, Synergy, Admin Panel and a minimize arrow), a **Courses** tray that slides out with every tab as a link, and a **Dashboard** of course cards. Every tab page gets a Canvas course header (menu button, tab name, Immersive Reader button), a course menu on the left listing the tabs, and a To Do / Recent Feedback sidebar on the right. On the Dashboard, a card's ⋮ button opens Canvas's Color / Move popup (nickname, colour swatches or hex, move to top / earlier / later / bottom); those choices are saved on that device only. Add Tabs only shows when you are allowed to make tabs, and Admin Panel only for owners and mods.

- Synergy and the **View Grades** button both open the Tier List. To point them somewhere else, change `SYNERGY_TAB` and `GRADES_TAB` at the top of `<script id="canvas-js">` in `source/index.html` (use a tab key such as `tier`, `games`, `polls`, `draw`, `gal` or `main`).
- Until an owner edits the homepage icons, the Dashboard shows six cards: Chat Room, Games & Media, Drawing Board, Polls tab, Image gallery, Tier list. Once the owner edits them (✏️ Edit home), those icons are used everywhere.

## Custom jumpscare image and sound (owners)

Owner panel → Quick actions: **Custom image…** and **Custom sound…** (each has its own reset). Any image or audio file works: the image is shrunk and the sound is converted to its first 5 seconds (mono WAV), so both stay under the 1 MB chat frame limit. They are saved on the owner's device and sent along with every jumpscare (Jumpscare everyone, a single person's Scare button, and Preview). Without a custom file the default `assets/jumpscare/` files are used.

## Top bar (Los Purebreds layout)

`<style id="topbar-v7-css">` / `<script id="topbar-v7-js">` at the very end of `source/index.html`. Los Purebreds layout only (`html[data-lay="lp"]`); other layouts get their old header back untouched.

- **One floating island** (the `#hdr` itself, centred, as wide as its content so it grows and shrinks with the tabs): the **LP** badge with the first online avatar(s) and the count (click for the people list), a round arrow, the icon tabs, then **Search**, **+ New tab** and **More** (⋯) on the right.
- **The round arrow** shows / hides the tabs (‹ when open, › when closed). The choice is remembered on this device (`pb_tb7`). Phones start closed, bigger screens start open.
- **Phone (600 px and under):** the tabs wrap to a second line inside the same island, and Search / New tab move into the More menu.
- **Icons:** the tabs show the pictures made for this site (`assets/icons/*.png` for the built-in tabs, a custom tab's own icon for the rest); the bar adds no icons of its own except Search, +, ⌃ and the arrows. The open tab shows its picture plus its name.
- **Floating island:** `#hdrwrap` is fixed to the top and no longer takes up room, so the tab screens fill the whole window. The script marks the first visible page in `#main` with `.tb7-first`, which gets `padding-top: var(--tb7-top)` (the island's bottom edge), so nothing sits under the bar and that page's own background still shows behind and beside the island. Hiding the bar removes the offset.
- **+ New tab** only shows for people who may make tabs (it presses the hidden `.ct-plus` button). Search opens the same search screen as before (`window.__pbOpenSearch`).
- The block's selectors carry 12 throw-away `:not(#_x)` ids on purpose: older rules lower in the file restyle `#hdr` / `#chtabs` and must not win.
- **Hide the island:** the ⌃ button at its right end (phones: "Hide top bar" in the More menu) hides the whole bar through the existing `hide_hdr` setting. While hidden, a "Show bar" handle floats at the top right; it is the old `#hdr-arrow`, restyled.

## Hide / show the message bar and extra motion (Los Purebreds layout)

`<style id="v6-motion-css">` / `<script id="v6-motion-js">` at the very end of `source/index.html`.

- **Message bar toggle.** A small chevron handle sits just above the message bar. Click it (or press **Ctrl + .** / **Cmd + .**) and the bar slides away, the chat grows into the space, and a "Message bar" pill stays at the bottom to bring it back. The choice is remembered on this device (`pb_hide_tray`). Your half-typed draft is kept, the emoji / GIF panels close with the bar, and the bar comes back by itself when you start a reply or open the photo tray. Los Purebreds layout only (`html[data-lay="lp"]`); Home, Games, Draw, Tiers, Shame and custom tabs have no message bar, so no handle shows there.
- **Motion added:** click ripple on buttons, rows and tiles; messages slide in from their own side; reaction chips and the hover pill spring; the send button wakes up when you type; "is typing" counts its dots; the top-of-chat banner draws in and its icon floats; views glide in when you change tab; the top bar, sidebar rows and message bar file in after sign-in; Home tiles pop in one by one, the mascot bobs and tile icons wiggle on hover; avatars lift on hover; the inbox "new" dot pings.
- All of it uses `opacity`, `translate`, `scale` and `rotate` only, so it doesn't fight the older `transform` rules. It is off with the OS "reduce motion" setting, and the idle loops are off in Chromebook mode. Tune timings with `--v6-ez` / `--v6-spring` at the top of the block.

## Drawing board layout, layers and shape styling

In `<script id="draw-js">` / `<style id="draw-css">` in `source/index.html`.

- **Layout.** Options bar on top (board picker, then only the controls the current tool or selection needs, Undo / Redo / Export), a tool rail on the left (Pen, Shapes, Text | Select, Lasso, Eraser, Picture | Bucket, Dropper, Shade, Blend), the board in the middle with a zoom pill (− 100% + Fit), and a right panel with **People on this board**, **Layers** and **Background**. Under 900 px the right panel slides in from the **Layers** button; under 640 px the rail moves to the bottom. Shortcuts: P pen, S shapes, T text, V select, L lasso, E eraser, B bucket, O dropper, H shade, U blend, `[` `]` thickness.
- **Layers.** Every stroke has an optional `ly` (layer id); none = the built-in **Background** layer, so all older drawings keep working. Each layer is painted on its own canvas (`LC`), bottom to top, so the eraser (`er: 1`, drawn as destination-out) only rubs out its own layer. A layer is `{ id, n, o, on, z, k, ts }`: name, maker, order, locked, last change. Newest change wins; only the maker (or the owner of a private board / sub-tab) can rename, lock, move or delete it; deleted ids are kept in `lgone` so they can't come back. Limits: 16 layers per board, 5 per person. Layers travel in `k: "ly"` messages and inside every snapshot (`layers`, `lgone`), are saved with the board, and are part of the sync fingerprint.
- **Per person (not shared):** which layer you draw on, which layers you hid (eye icon), and the Background paper (White / Grid / Dark, `pb_dbg`). Lock **is** shared. Locked or hidden layers can't be drawn on, selected or moved.
- **Bucket fill** looks at white + the layers under it + its own layer, and fills on its own layer, so the same strokes always replay to the same picture.
- **Shape styling.** Shapes have separate **Fill** (`fc`) and **Stroke** (`c`) colours, either can be switched off (`fl`, `st: 0`), a dashed / dotted line (`ds`) and a corner radius (`rd`, rectangles only). Select a shape and the same controls restyle it (undoable). The Shapes pop-out has Basic / Arrows / More; `SHAPE_LIB` still holds the library (never rename a key).
- **Select vs Lasso.** Select drags a box (anything it touches is picked); Lasso follows your hand. Both move / resize / rotate.
- Tests: `python3 tools/test/layers.py` (layers, eraser, fill, hide / lock, order, shape restyle, syncing, reload).

## Drawing board gradient

Tools → Gradient (**G**). Drag inside an area to blend the **Start** colour into the **End** colour across it; a click without dragging goes top to bottom. **Linear** or **Radial**, ⇄ swaps the colours, Shift snaps the angle. It fills the same area the paint bucket would and is stored as a bucket fill with a second colour (`c2`, `gr`, and four numbers in `p`). A tab that hasn't been refreshed shows it as a flat fill.

## Drawing board shapes and syncing

In `<script id="draw-js">` in `source/index.html`.

- **Shapes.** `SHAPE_LIB` holds the library (outlines in a 100 x 100 box, grouped by category). To add one, add `[key, name, path]` to a group; the picker builds itself. Never rename a key: saved drawings use it.
- **Syncing.** Every few seconds a guest sends a fingerprint of the public board and sub-tabs (`dg`); if the host's copy differs, the two swap snapshots. Private boards are re-sent after a reconnect. Everyone needs the same page version, so refresh all devices after a deploy.

## Glass opacity slider, Layouts icon, Shorts icon

`<style id="v7-glass-css">` / `<script id="v7-glass-js">` at the end of `source/index.html`.

- **Settings → Appearance → Glass opacity** is a slider (0-100, default 50, saved on this device as `pb_glass_op`, applies at once, has a live preview and a Reset button). It sets two CSS variables on `<html>`: `--gl-main` (sidebar, top bar, bubbles, message bar: 18% to 90% fill) and `--gl-pop` (More menu, Online list, hover pill, plus / emoji / GIF menus, dialogs: 90% to 100%, always nearly solid because they sit over text). Everything drawn with `--side` (drawing menus, dropdowns, zoom buttons, editor toolbar) is fixed at 97% and does not follow the slider. With "reduce transparency" on in the OS, both become fully solid. `window.__pbGlass.set(n)` does the same from code.
- The More menu, the Online list and the message hover pill used a see-through background, so chat text showed through them; they now use the glass fill with a blur. The default panel opacity is also higher than before (it was 38%, now 54%).
- **Layouts** (More menu and the Layouts window) uses a custom outline icon (`ICON` in `<script id="lm-js">`) instead of the puzzle emoji.
- **PureTube Shorts** row heading uses a drawn Shorts icon (a rounded clip with a play triangle, CSS mask, accent colour) instead of the "▮▶" characters (`#utview .pt-row h4::before`).

## Liquid glass (Los Purebreds layout)

`<style id="v5-glass-css">` at the end of `source/index.html` turns the Los Purebreds layout into frosted, fairly opaque glass: sidebar, header, chat bubbles, home tiles, menus, dialogs and the message bar get a blurred backdrop, a lit rim and a soft shadow, on top of the animated wallpaper. It only applies to the Los Purebreds layout (Docs, Canvas and the others are untouched). To tune it, edit the `--lg-fill` (tint / opacity), `--lg-blur` (frost) and `--lg-rim` (edge light) variables at the top of that block. With "reduce transparency" turned on in the OS, the blur is dropped and the panels become solid.

## Pure AI (BETA): setup, voices and Settings

All of it lives in `<script id="pureai-js">` and `<script id="pureai-settings-js">` in `source/index.html`.

- **Setup sheet** (3 screens: welcome, voice, hands-free). It opens the first time Pure AI is opened on a device. Only **Done** marks it as set up (`pb_pureai_cfg.setup`); after **Not now**, opening Pure AI (including holding Tab) shows setup again. The page behind it is blurred. Settings → Pure AI (BETA) → **Run setup again** shows it again. It is drawn in its own shadow root, so site CSS can't change it.
- **Voices.** Pure AI uses the voices your browser or OS provides (`speechSynthesis`), so what you can pick depends on the device. The accent menu lists only accents the device has (American, British, Australian, Canadian, Irish, Indian, South African, New Zealand). Eight colour dots = eight voices for that accent; if the device has fewer than eight, the extra dots reuse a voice at a different pitch (`PITCHES`). Novelty Apple voices (Bubbles, Zarvox, ...) are hidden (`NOVELTY`).
- **Pace** sets the speaking rate. **Expressivity** varies pitch and pace sentence by sentence (questions lift, exclamations speed up); at 0 the voice is flat. Browsers can't change a voice's real expressiveness, so this is done per sentence.
- **Settings → Pure AI (BETA)** (page registered in `PAGES` in `<script id="sx-js">`): voice picker, Read answers aloud, "Hey Pure AI" wake word, opening sound, Hold Tab to open, Run setup again, Open Pure AI. These save right away and never show the unsaved-changes bar (their control ids start with `pa-`, see the dirty check in `<script id="v3-js">`).
- **Tabs and messages.** Pure AI detects the open tab, summarizes the text on screen (switch: **Summarize tabs automatically**) and follows you when you change tabs. Private messages are only sent after you tap **Summarize tab**; Settings and hidden spoilers are never read. The hover/tap menu of each text message and voice transcript has a Pure‑AI button that summarizes it and lets you ask follow-up questions.
- **Quick buttons.** **Catch me up** (public rooms since your last visit, time kept in `pb_pureai_seen`; first time: the last day). On a message: **Explain**, **Translate**, **Make a reply** (suggestions go in the message box, never sent for you). With a draft typed: **Fix spelling**, **Friendlier**, **Shorter**.
- **Auto translate** (Settings → Pure AI, off by default): translations appear under other people's foreign-language messages in public rooms. Uses the MyMemory translation service, not the AI: one message per request (500 bytes max), stopping at 4,800 characters a day per device; results are cached in `pb_pureai_tr`.
- **Wake word mic** is on only while the page is being used: it closes after 1 second without mouse or touch input. Typing and scrolling by the page itself never turn it on.
- Saved on this device only: `pb_pureai_cfg` (JSON: `setup`, `accent`, `v`, `pace`, `expr`, `chime`, `tab`), plus the older `pb_pureai_voice` and `pb_pureai_wake`.
- **Floating button** (touch screens only, `(hover:none)` or `(pointer:coarse)`): a small Pure AI logo button. Tap opens Pure AI, drag moves it (it snaps to the nearest side and the spot is saved in `pb_pureai_fab`). It hides while Pure AI or the setup sheet is open, and glows faster while Pure AI listens, thinks or speaks. The logo itself (`assets/pure_ai_logo.svg`) animates on its own. Turn it off in Settings → Pure AI (BETA) → Floating button (`pb_pureai_cfg.fab`).
- `window.__pureAIVoice` exposes the voice engine (`say`, `sample`, `dots`, `setup`, ...) if you want to reuse it elsewhere.

## Animations and sound effects

`<style id="v10-life-css">` / `<script id="v10-life-js">` at the end of `source/index.html`. Taps, tabs, menus, switches, typing, sent and received messages, reactions and votes get a small sound and motion; sending, reacting, voting and saving also throw sparkles or confetti. Sounds are generated with Web Audio (no files) and start after the first tap or key press, as browsers require. Switches: Settings → Sound → **Sound effects** (`pb_fx_snd`, `pb_fx_vol`, `pb_fx_type`, `pb_fx_hover`) and Settings → Appearance → **Animations** (`pb_fx_anim`, `pb_fx_bits`). **Mute effect sounds** silences them too, and the OS "reduce motion" setting turns the animations off. Edit the `SOUNDS` table to change how they sound.

## Split view

The **Split view** button on the right edge asks where to put the second tab: Left, Right, Top or Bottom. The arrows in the pane's bar move it later without reloading it, and the divider resizes it. The choice is saved on this device (`pb_split_pos`). Side by side needs a window at least 688 px wide; stacked needs one at least 408 px tall. Code: `<style id="split-css">` / `<script id="split-js">`.

## Start screens and Settings (3.0)

All of this lives in `<style id="v3-css">` / `<script id="v3-js">` at the end of `source/index.html`.

- **Welcome back** card: shown when this device already has the room code, a name and a saved password. Continue signs in, the checkbox is the same setting as Settings → Account → Sign me in automatically (`pb_autologin`), **Switch account** forgets the saved login and opens the setup. The layout chips switch the layout.
- **First-run setup** (3 steps): room code, account, **Pick a layout** (then Finish signs in). Settings → About → **Redo first-time setup** runs it again.
- **Settings** pages: Account, Appearance, Chat, Home & Dashboard, Privacy & Safety, Sound, Devices & Sync, Advanced, About. Every old setting is still there, just sorted into a page (see `catOf` in `<script id="sx-js">`). Scope badges (Syncs to my devices / Everyone sees this / This device only) are added from each label's text, and the Cancel/Save footer becomes the **unsaved changes** bar.
- `public/index.html` was copied from `source/index.html` without minifying; run `node tools/build.mjs` to shrink it.

## Los Purebreds layout look

`<style id="lp-v3-css">` restyles the Los Purebreds layout like the new Settings and setup: Inter font, flat rounded cards instead of the glossy grey plates, rounded-square tab and home icons, and an accent pill on the open tab. It only applies while the layout is Los Purebreds (`<html data-lay="lp">`) and uses the built-in iMessage-style colors.

## Loading and sign-in screens

The loading screen (LP circle, progress bar, percent, Cancel) and the rest of the old Pixel-style sign-in screens (Get started, login, errors) now use the same dark look as Welcome back.

**One sign-in UI.** Every sign-in screen is now drawn by `<script id="v3-js">` (`window.__pbStart`). The old Pixel screens in `<script id="px-flow">` (Get started with the clock, Enter room code, username/password, "Welcome to Los Purebreds") are no longer shown; px-flow only draws the loading bar and hands everything else to `__pbStart`. Which screen appears:

| Device state | Screen |
| --- | --- |
| No room code / no name / setup requested | First-run setup (3 steps) |
| Room code + name + saved password | Welcome back card |
| Room code + name, **no** saved password | Plain "Sign in" form (this case used to fall through to the old Get started screen) |
| Join failed (wrong password, kicked, lost connection) | Welcome back card or Sign in form **with the error shown**, plus "Continue without chat (view only)" for connection errors |

The old px-flow screens remain in the file only as a fallback if v3-js fails to load (`__pbStartReady` is never set).

## Chromebook mode (Lenovo 500e Chromebook 2nd / 3rd gen and similar)

Automatic on ChromeOS (screen up to 1600 px). Settings → Advanced → **Chromebook mode** can set Auto / On / Off, and `?cb=1` / `?cb=0` on the address does the same (remembered as `pb_cb`). Code: `<script id="cb-detect">` (head), `<style id="cb-css">` / `<script id="cb-js">` (end of body), plus the font loader in the head. It sets `<html class="cb">`.

Target hardware: 11.6" 1366x768 touchscreen, 360-degree hinge (laptop / tablet / tent / stand), pen, Celeron N4100-class (Gen 2) or N4500 / N5100 (Gen 3), 4-8 GB RAM, eMMC storage.

- **Lighter to run:** no backdrop blur anywhere; only the three UI font families load at start (the ~100 decorative fonts wait 25 s of idle time, Noto Color Emoji is skipped because ChromeOS has it); pictures decode off the main thread.
- **Touch / tablet mode:** no tap delay, bigger tap targets, no swipe-back or pull-to-refresh by accident, and the viewport meta has `interactive-widget=resizes-content` so the on-screen keyboard resizes the page and the focused field is scrolled into view.
- **Pen:** on the Drawing Board a resting palm or extra finger is ignored while the pen is touching or hovering.
- **Small screen:** the start screens compact themselves when the window is 820 px tall or less (a 1366x768 Chromebook has about 650 px under the shelf and tab strip).
 It is the `.root[data-ld]` block in the `px-flow` script's CSS; 


## Canvas Account picture

`<script id="cv-pfp-js">` puts your profile picture (Settings → Account) in the round Account button of the Canvas rail. With no picture it keeps the blue ball.

## Browser tab per layout

`<script id="tab-v3-js">` sets the tab title and icon from the layout: **Canvas** = "Dashboard" + `assets/favicon_canvas.png`, **Google Docs** = "Los Purebreds - Google Docs" + `assets/favicon_docs.png`, **Los Purebreds** = "Los Purebreds" + `assets/favicon.png`. To change a name, edit the `T` table at the top of that script.

## Changing images and icons

Every image the site uses is a normal file in `public/assets/`. To change one:

1. Open the file's folder on GitHub (for example `public/assets/icons`).
2. Click **Add file → Upload files** and drop in your new image.
3. Give it the **exact same name** as the file it replaces, keep the same format, and keep a similar size and shape.
4. Commit. Once the deploy finishes, the site uses the new image.

| File | Where it shows | Suggested size |
| --- | --- | --- |
| `favicon.png` | Browser tab icon | 128×128 |
| `mascot_logo.png` | Home screen mascot and logo | about 265×280 |
| `icons/home.png` | "Home" tab in the top bar | 96×96 or larger, square |
| `icons/games.png`, `chat.png`, `media.png`, `draw.png`, `shame.png`, `polls.png`, `gallery.png`, `tier.png` | Home-screen tiles and their top bar tabs | 192×192, square |
| `jumpscare/jumpscare.webp` | Jumpscare picture | any |
| `jumpscare/jumpscare.mp3` | Jumpscare sound | any |
| `wallpapers/*.svg` | macOS, ChromeOS and Windows 11 desktop mode backgrounds | any |

**Image not updating?** Browsers cache images. Wait a few minutes after the deploy, then hard-refresh with `Ctrl+Shift+R` (`Cmd+Shift+R` on Mac). Favicons are cached the longest, so reopening the tab or clearing site data helps.

## Editing the homepage icons (owners)

Turn on owner mode (Ctrl + I, or tap the title 5 times on a phone), open the Home tab and press **✏️ Edit home**.

- Tap an icon to change its name, emoji or picture, and where it goes.
- **◀ ▶** move it, **✕** removes it, **+ Add icon** makes a new one, **↺ Reset** brings back the original icons.
- Each icon opens a tab, and can optionally jump straight to a sub-tab inside it (type the sub-tab's name, e.g. `Proxy` in Games or `Music` in Media).
- Changes are saved for everyone in the room, the same way the owner panel's tab names and icons are.

## Deploying

The site is served from the `public/` folder, as set in `wrangler.jsonc`.

- **Automatic:** if the repo is connected to Cloudflare, every push to `main` deploys by itself. Watch progress in the Cloudflare dashboard under **Workers & Pages → your project → Deployments**.
- **Manual:** from the repo folder, run:

  ```bash
  npx wrangler deploy
  ```

## Running locally

```bash
npx wrangler dev
```

Then open the address it prints (usually `http://localhost:8787`).

## Los Purebreds chat look ("Board")

In the Los Purebreds layout the chat is drawn as **cards** (square initial avatar, name, time, text, reply strip, reaction chips) instead of iMessage bubbles, with a blue-and-black palette and a **room info panel** on wide screens (newest pinned message, who's online). The code is `<style id="lp-board-css">` / `<script id="lp-board-js">` in `source/index.html`, and it only applies when the layout is Los Purebreds (`html[data-lay="lp"]`), so the Discord, Docs, Canvas and iOS layouts are untouched. The old iMessage rules are still in the file; this block overrides them. Notes:

- Colors come from the theme variables, so a custom accent color still applies. The surfaces are navy-tinted blacks.
- Custom bubble colors or images people picked in settings don't show in this layout (cards replace bubbles).
- The panel only appears on screens at least 1050px wide, and only on the Chat tab. The Gallery, Polls, Games & Media and other tabs look as before.

### The rest of the Los Purebreds look

`<style id="lp-orig-css">` (right after the Board chat block) carries the same look to everything else in the Los Purebreds layout: sidebar (titled "Los Purebreds" instead of "Messages"), header with an accent hairline, Games & Media, settings and popups, polls. The home screen is deliberately left exactly as it was (the rules skip `body.in-home`). It only changes colors, borders, radii, fonts and hover effects, never the page structure, and only when the layout is Los Purebreds.

## AI (Games & Media → AI)

A seventh sub-tab. People type a question ("1 + 1", "what is Gentoo Linux") or paste code and get a streamed answer. The code is `<style id="ai-css">` / `<script id="ai-js">` in `source/index.html`, plus `aiApi` at the bottom of `src/worker.js` and an `ai` binding in `wrangler.jsonc`.

- **Setup:** it uses Cloudflare Workers AI, so there is no API key. Deploy with the new `wrangler.jsonc` (it has `"ai": { "binding": "AI" }`). Until the binding exists the tab shows a red "Not set up" pill with instructions.
- **Deploying:** replace `src/worker.js`, `wrangler.jsonc` and both `index.html` files (`source/` and `public/`), then redeploy. Until the AI binding exists, the tab shows a red "Not set up" pill. If a deploy fails, the error message says what is wrong; fix that and deploy again.
- **Models:** the buttons come from `AI_MODELS` in `src/worker.js`. They all run on Cloudflare Workers AI, so there are no API keys or extra setup. The page can only pick those names, never an arbitrary model. Cloudflare retires models now and then (the plain `llama-3.1-8b-instruct` went away on May 30, 2026), so if a button stops working, swap in a current id from the Workers AI catalog.
- **Limits:** each visitor is limited to 8 questions a minute and 150 a day, remembered in the Worker's memory (a best-effort limit that resets when the Worker restarts). Messages are capped at 4,000 characters, the last 12 are sent, and answers stop at about 2,000 tokens. Workers AI has a free daily allowance and then charges; watch usage in the Cloudflare dashboard, and for a hard cap add a Cloudflare rate limiting rule on `/api/ai`.
- **What it can't do:** it does not search the web, so it answers from training only and can be wrong. The system prompt asks it to say so for live or recent topics.
- **Layout:** a sidebar on the left (New chat, Search chats, the **Model** list, then saved **Chats**) and a centered "Hi, what's on your mind?" with a pill message box. Once a chat has messages, the greeting goes away and the box sits at the bottom. The arrow button next to New chat hides the sidebar; on phones it is a slide-over drawer. The **+** button inserts a code block into the message box. Colors are the `--ai-*` variables at the top of `<style id="ai-css">`.
- **Privacy:** what people type is sent to Cloudflare's AI service. Chats are saved only in this browser (`pb_ai_chats`, up to 40 chats; the chosen model is `pb_ai_model`, the sidebar state `pb_ai_side`). The ✕ on a chat (press twice) deletes it. Nothing is stored on the server.

## PureTube (Games & Media → PureTube)

A sixth sub-tab after Link Checker. Search or browse trending videos and play them in a plain `<video>` player instead of the Google one. The code is `<style id="utube-css">` / `<script id="utube-js">` in `source/index.html`, plus the `/api/yt/*` routes at the bottom of `src/worker.js` (`trending`, `search`, `video`, `stream`, `thumb`).

- The Worker asks public **Invidious** servers for the data and proxies the video and thumbnails, so the browser only ever talks to your own site. Quality choices are 720p, 360p, and **Embed fallback** (a youtube-nocookie iframe, which does load from Google).
- Public Invidious servers are scarce right now (YouTube keeps blocking them) and several sit behind bot checks that can turn away a Worker. The tab tells you which server failed and why. The built-in list is `YT_INSTANCES` in `src/worker.js` (the official list at docs.invidious.io/instances). The reliable fix is your own server: install Invidious at home or on a small VPS, then set an `INVIDIOUS` variable in the Worker settings to its `https://` address (comma-separated for several).
- If the Worker is turned away (403s), the page automatically asks the same servers straight from your browser (`DIRECT` in the PureTube script). That only helps when those servers let a normal browser in; some use bot checks that need a person to pass them. If you change `YT_INSTANCES` in `src/worker.js`, change `DIRECT` in `source/index.html` (and `public/index.html`) too.
- Needs the Worker. On plain static hosting the tab shows a "couldn't reach the video service" message.
- **Share to chat.** The 📤 Share button (watch page, and the side buttons in Shorts) opens a picker of rooms and private messages and posts the video there without leaving PureTube. The message is plain text (`▶️ PureTube: title`, `by author`, `https://youtu.be/ID`), so nothing changes in the sync format; chats draw it as a thumbnail card, and clicking the card opens the video in PureTube. Code: `<script id="ptshare-js">` at the end of the page.
- **Send a drawing without saving it.** Drawing Board → ⋯ More → 📤 Send to chat opens the same picker (rooms, private messages, and the Image Gallery) and posts the current board as a photo straight from the canvas, with no file downloaded. The picker lives in the same `ptshare-js` script (`window.__pbSendPicture`).
- **Channel pages.** Picture, banner, name and subscriber count come from the YouTube Data API when the `YT_API_KEY` secret is set (`npx wrangler secret put YT_API_KEY`, or Workers dashboard > Settings > Variables and Secrets). Without a key the Worker now reads them from the public channel page instead (`ytScrapeChannel`), so the "no YT_API_KEY secret" note no longer shows unless that fails too.
- **Load more on a channel.** The Videos / Shorts tabs show a **Load more** button (and load by themselves near the bottom). `GET /api/yt/channel?id=UC…&kind=long|short&token=…` returns one page and a `next` token. With a key it pages the channel's uploads playlist (2 quota units a page, tokens start `a:`); without one it uses YouTube's browse feed (`ytBrowse`, tokens start `i:`). The browse feed is unofficial: if YouTube changes it, paging stops until `ytPlItems` is updated, and setting the key is the dependable fix.

- **PureTube Music tab.** A music home with the same sidebar and background as the rest of PureTube; Music home, Explore, Library and New playlist are buttons at the top (playlists live in Library): search box, mood chips (Podcasts, Relax, Sleep, Energize and more), **Song mixes** in columns and an **Albums for you** carousel (full-album videos). Songs play in the same player as every video, and the next one starts when one ends.
- **Apple Music look.** PureTube Music is styled after Apple Music (`<style id="ptmusic-apple-css">` + `<script id="ptmusic-apple-js">` near the end of `source/index.html`, plus `heroCard()` and the new labels in the music script): the home is **Listen Now** with a **Top pick for you** banner (the first trending song, tap to play), then shelves with a "›" after the title, square art with soft shadows and a pink play button on hover; **Browse** (was Explore) shows coloured mood tiles; Library is unchanged. The search box says just "Search". The Now Playing screen glows with a blurred copy of the cover (`--pt-art`, kept up to date by the small script), the side panel tabs are a segmented control, and the bottom bar is translucent with the controls on the left, a rounded now-playing tile in the middle and extras on the right (it falls back to the old three-part layout under 900 px). Accent is Apple Music's pink-red (`--am`).
- **Theme colours in the Los Purebreds layout.** That layout forces its own blue with `!important` rules, which used to block Settings. They now read variables with the old blue as the fallback: `--lp-acc` / `--lp-on` (accent and the text on it), `--lp-tc` (text colour), and `--lp-wc` / `--lp-wi` / `--lp-dim` (wallpaper colour, image and dimming). `applyWall()` / `applyTc()` set them (and clear them on reset) and add `lp-wall-color` / `lp-wall-img` to `<body>`. `<style id="lp-theme-css">` paints the wallpaper from them: a colour re-tints the animated blob wallpaper (CSS `color` blend mode), an image replaces it. A custom bubble colour (inline `--bub`) is no longer overridden. The top bar island follows the accent.
- **First visit.** Before any search, watch, like, subscription or sync sign-in, Home shows "Try searching to get started" with a **Sign in** button (your sync passcode).
- **YouTube comments.** Videos show their YouTube comments and replies under the description. Read-only; needs `YT_API_KEY`.
- **Your music feed.** Music home starts with **Made for you** (songs picked from the artists you play, like and save) and **Listen again**. Only songs played in PureTube Music count, and nothing is recorded while history is paused.
- **Music player.** Songs open a player with Up next, Lyrics (captions switch, the uploader's description and a web search link; there is no lyrics database), and Related tabs, a bottom control bar, playlists and Liked Music.
- **Google sign-in (optional).** Sync & data has a code-based Google sign-in that copies subscriptions and liked videos (view-only). Needs the `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` secrets: see "Turning on Google sign-in for PureTube" at the end of this file.
- **Hover preview.** Resting the mouse on a video plays a muted preview with sound and caption buttons. Off for touch screens and reduced motion.
- **Watch later, Liked videos and Watch history.** Playlist pages with Play all and Shuffle; history grouped by day with search, clear and pause (pause is per device).

## Link Checker (Games tab → Link Checker)

A fifth sub-tab next to Games | Proxy | Media | Music. Paste one link (or many, one per line) and it says whether the link is **Unblocked**, **Likely blocked**, **Blocked**, or **Can't tell**. The code is `<style id="linkcheck-css">` / `<script id="linkcheck-js">` in `source/index.html`, plus one endpoint in `src/worker.js`.

How it decides (it uses two things together):

- **Live test.** Your browser tries to reach the site, and the Worker (`GET /api/linkcheck?u=…`) separately tries from Cloudflare. If the site is up from Cloudflare but your browser can't reach it, your network is blocking it → **Blocked**. The Worker only fetches public http(s) sites on port 80/443 (no IP addresses, no localhost, no logins in the link) and never reads or returns the page body.
- **Filter estimate.** **Filter Controls** turns school filters ON/OFF (iBoss is ON by default; the choice is saved on that device). The link is sorted into categories (games, proxy/VPN, social, AI, …) from a built-in list of known sites plus word patterns, and each ON filter is compared with the categories it usually blocks → **Likely blocked**.

Limits to know about: the estimate is a guess from each product's *typical* defaults, not your school's real policy, and a filter that swaps in its own block page can look reachable. If the site is hosted somewhere without the Worker, the live "site is up" half is skipped and a failed browser test shows **Can't tell**.

To tune it, edit the tables at the top of the script: `FILTERS` (which categories each filter blocks), `DOMAINS` (known sites per category), `ALLOW` (sites that are always fine) and `WORDS` (word patterns). Bulk checking is capped at 50 links (`BULK_MAX`).

## Cloud storage (how tabs, games and chat history sync)

Custom tabs, the games list, media and the public chat history are stored by the Worker itself (the `Store` Durable Object in `src/worker.js`, address `/db/...`). There is no Firebase any more, so there is no separate service or quota to run out of, and school or phone networks that block Firebase are no longer a problem.

- Pages ask one tiny question ("anything new?") every few seconds and only download when something changed.
- **First deploy:** `wrangler.jsonc` now has a second migration (`v2`) that creates `Store`. A normal push to `main` or `npx wrangler deploy` applies it.
- After the first deploy the cloud starts empty. Mod/owner devices re-upload the tabs they have, and the device that hosts the room re-uploads the chat history, so most things come back on their own.
- **Optional: bring the old Firebase data over.** In the Firebase console, open Realtime Database, go to Data, click the three dots next to `lospurebro` (under `rooms`), choose Export JSON, then run:

  ```bash
  curl -X PUT https://YOUR-SITE.workers.dev/db/rooms/lospurebro.json --data @lospurebro.json
  ```
- Free-plan note: every open page makes a small request every ~8 seconds (about 30 seconds when nothing has changed for a while). A big group that keeps the site open all day can pass Cloudflare's free request limit; the Workers Paid plan removes that worry.

## Live editing of tabs and subtabs (like Google Docs)

- **Autosave:** while you edit a custom tab or subtab, your changes save by themselves about 1.5 seconds after you stop typing (and at least every ~4 seconds while you keep typing). The footer shows *Editing…* / *✓ Saved*. **Done** just closes the editor (Ctrl+Enter does the same, Ctrl+S saves right now). There is no Cancel any more, because everything is already saved.
- **Live view:** anyone looking at a page sees other people's changes appear within a few seconds, with a short highlight on the changed paragraphs, a green *✏️ Name is editing…* pill, and a green dot on the tab / subtab being changed.
- **Two people editing at once:** their changes are merged into your editor as they arrive, without moving your cursor. Edits in different paragraphs, or in different places of the same paragraph, are both kept. Only if you both change the exact same words at the same moment does the cloud version win (you'll see a short note).
- **How it works:** a page is still one record in the cloud. Each saved version now also stores which version it was built from (`pv`) and who changed it (`eb`), which is what makes the merge possible. The merge code is in the "LIVE EDITING" section of `public/index.html`; the faster polling is in the `mailbox` script (`liveOn`).
- **Request usage:** while a custom tab is on screen, the page checks for changes every ~2 seconds, slowing to every ~6 seconds after a minute or two of nothing changing. Pages that aren't a custom tab keep the old ~8 second rhythm. On the Workers free plan a big group sitting on custom tabs all day can use a lot of requests; the Workers Paid plan removes that worry.
- Pages full of pictures sync slower, because the whole page is re-sent when it changes.

## Polls where people type their answer

In **Create a poll**, tick **Let people type their own answer (no choices)**. The poll card then shows a text box instead of buttons, and lists everyone's answers underneath (identical answers are counted together, with who said what). Answers and votes can be changed until the poll closes, unless whoever made the poll turned on **Votes are final**. Typed answers are stored with each person's vote, so they sync like normal votes. Older copies of the page that haven't refreshed can't show these polls.

## Deleted message log (owners only)

Owner panel (🛡) → **🗑 Deleted messages**. Lists every public message that gets deleted: who wrote it, which channel or room, what it said, when it was sent, when it was deleted and who deleted it. It has a search box, **Copy** and **Clear log**. Code: the "deleted message LOG" block next to `keepCopy` in `<script id="addon-js">` and the "🗑 deleted message log" block in the owner panel code, both in `source/index.html`.

- **Owners only.** The panel is hidden unless owner mode is on, and the log is only written on owner devices. Turning owner mode off on a device erases that device's log.
- **Saved on the owner's device** (`pb_dellog`, last 300), so it survives reloads. Each owner has their own copy, and Clear log only clears yours.
- **Who deleted it** is known by the host, which tells every connected owner as it happens. When an owner joins, the host also sends what it has kept since it started (up to 400), so deletes made while you were away show up too, unless the host's page was reloaded in between.
- **Not logged:** private chats and group chats, "Clear chat" / "Clear channel", and the text of pictures and voice messages (they show as a label, voice messages with their transcript if there is one).
- `public/index.html` is currently a plain copy of `source/index.html`. Run `node tools/build.mjs` (after `npm i esbuild`) to shrink it again.

## Anti-spam

Runs on the host (next to the word blacklist in `<script id="addon-js">`, `spamFilter`), so editing the page doesn't get around it. **Owners are exempt.** Only new messages count; edits, reactions and poll votes don't. Rules per name (kept across reconnects), tuned by the `SP` table:

| Rule | Default |
| --- | --- |
| Too fast | more than 6 new messages in 8 seconds |
| Repeats | the same message a 4th time within 30 seconds |
| Junk | 25+ of the same character in a row, or 4+ links in one message |
| Cooldown | 3 dropped messages within 60 seconds start a cooldown: 30 seconds, then 2 minutes, then 10 minutes (resets after 30 quiet minutes) |

A dropped message is taken off the sender's screen, the text goes back in their box, and they get a short notice. History a device re-sends in its first 30 seconds after joining (for example after a new host takes over) is not counted. The old per-device check (5 identical messages in a row means a 10 second cooldown) is still there as well.

## Profile cards not loading (fix)

Profiles (bio, status, banner) are relayed by the host, and before this fix they were only pushed once, so a missed message left a card empty ("Nothing here yet") or without its banner. Now (`<script id="prof-js">`):

- **Opening a card asks for it.** Clicking a name or picture sends the host a request (`PQ`). The host answers straight away, or asks the person themselves if it doesn't have their profile (for example after a new host takes over). It only sends back what is newer or missing, so it stays cheap.
- **Loading and retry.** While waiting, the card says "Loading profile…". After 7 seconds it says it couldn't load (the person may be offline) with a **Try again** button, instead of looking like an empty profile.
- **Big banners.** They used to follow 8+ seconds after the rest, one at a time. Requested ones are now sent right away.
- **Missing banners are refilled.** The saved copy on a device drops banners over about 250 KB, and a same-version update used to be ignored, so those banners never came back. Same-version updates are now accepted when they bring a missing banner. A banner that arrives before its profile is kept instead of thrown away.
- **Same person, other device.** Profiles are looked up by the person's main id, so a name used on two devices shows one profile.

## Notes

- Keep `index.html` and the `assets/` folder together inside `public/`.
- Emoji, the small inline UI icons (send, edit, delete) and the loading screen's spinning hat and cane are written in code, so they are not files in `assets/`.
- Never commit passwords, API keys or tokens to this repo.

## Editing the site

- Edit `source/index.html` (readable). `public/index.html` is generated and minified.
- Rebuild: `npm i esbuild` then `node tools/build.mjs`.
- Only `public/` is deployed.

## Themes (removed)

All selectable themes (iMessage, iOS 6, Discord, WhatsApp, TikTok, Roblox, Instagram, Twitter, Android 17, KDE, KitKat, Terminal, Simple, Liquid Glass, macOS, Windows 95, Windows XP, Minecraft, 34, GTA 6) and their CSS, pickers and setup skins were removed. There is no theme setting any more: the layout decides the look (`pbLayoutTheme()` returns `imessage` for Los Purebreds, `gdocs` for Google Docs, `canvas` for Canvas). The Los Purebreds layout keeps its iMessage-style base styling until it is rebuilt as its own layout. Desktop mode (Customize desktop) has its own separate look picker and was left alone.

## Discord layout

Settings → Appearance → Layout → **Discord layout** (`pb_layout = discord`, `<body data-theme="discord">`). Dark mode only. It adds a server rail, a channel list (every tab becomes a `# channel`), a server menu (the old Settings / What's new / admin buttons), a user panel, a top bar with the channel name, a member list on the right (the online roster moves there), Discord-style messages with timestamps and date dividers, and the rounded message box. All of it lives in `<style id="discord-css">` and `<script id="discord-js">` at the end of `source/index.html`; the server rail, search box and top-bar icons are visual only. Tab title: `Discord | #chat | Los Purebreds`, icon `assets/favicon_discord.svg`.

## iOS / iPadOS layout

Settings → Appearance → Layout → **iOS / iPadOS layout** (`pb_layout = ios`, `<html data-lay="ios">`). The site opens on a Liquid Glass home screen: clock and "online now" widgets, every tab as an app icon (Messages, Photos, Games, Polls, Freeform, Tier Lists, Home, any custom tab, plus What's new / admin buttons), a dock (Messages, Photos, Games, Settings), a Search pill, a status bar and a home indicator. Tapping an app zooms it open; the back button or the home indicator zooms it closed. The Messages app uses the iMessage look (`body[data-theme=imessage]`). Wide screens get the iPad layout (6 columns). Code: `<style id="ios-css">` and `<script id="ios-js">` at the end of `source/index.html`.

## PureTube library (For You, likes, saved, history, subscriptions)

Code: `<style id="ptlib-css">` / `<script id="ptlib-js">` in `source/index.html`, plus the `/api/yt/channel` route in `src/worker.js`.

- Everything is saved on the device, separately for each chat name.
- **For You** scores videos from your likes, saves, history, dislikes and subscriptions.
- **Subscriptions:** import `subscriptions.csv` from Google Takeout, or press Subscribe under a video.
- **Sync & data:** optional. A sync passcode (never sent anywhere) makes the encryption key and the storage address. Use the same chat name and passcode on each device. A weak passcode can be guessed, and a forgotten one cannot be recovered.
- **Shorts:** searches for videos up to 3 minutes tagged `#shorts` (some may not be vertical). Swipe, scroll, arrow keys or the buttons change video.
- **Layout:** brand header and side menu. The header font (Oswald) loads from Google Fonts, with a narrow system font as backup.
- **Feed:** videos of 60 seconds or less (or up to 3 minutes tagged `#shorts`) are kept out of the video grid and shown in a Shorts row after the first 6 videos, then every 12.

## Official channel pictures and banners

PureTube gets these from the YouTube Data API. In Google Cloud, enable **YouTube Data API v3** and create an API key restricted to that API.
In Cloudflare, open the Worker, then **Settings → Variables and Secrets**, and add a **Secret** named `YT_API_KEY`. Never commit the key to this repo.

The same key also loads Home, Trending, Load more, search and video descriptions. Without it PureTube relies on public Invidious servers, which often refuse requests.
Searches have a small daily limit on a free key, so only searches you type use it. With the key, videos play in YouTube's own embedded player.

## Inbox: rooms and private messages

The Los Purebreds layout's sidebar is now an **Inbox** (search, **Rooms**, **Private messages**) and the chat is drawn as bubbles (your messages right in indigo, theirs left, tinted with the sender's colour) with a centred chat header. Code: `<style id="inbox-css">` / `<script id="inbox-js">` at the end of `source/index.html`. The Inbox (sidebar and chat header) only shows in the **Chat** tab; Games, Gallery, Polls, Home, Draw and custom tabs don't show it. The sidebar is on by default (one-time `pb_inbox_optin`); Settings → Layout can still hide it.

- **Private messages (1-on-1 DMs are back).** Tap **+** next to *Private messages*, pick someone who is online, and chat. Messages are log entries with `to` (`ch: "dm"`); the host sends them only to the two people. The list shows the last message, its age, an online dot and an accent bar when something is unread. ⋮ → *Hide this chat* removes it from your list until a newer message arrives (this device only). Hidden replies were removed. Group chats are still removed.
- **Rooms (owners).** In owner mode a **+** appears next to *Rooms*: give the room a name and an optional emoji and everyone gets it. Owners can **Rename** or **Delete** a room from the ⋮ menu in its header. Rooms live in the owner registry as `reg.rm` (`[{id, n, e}]`, max 30, synced like homepage icons); their messages carry `ch` = the room id (`r` + 3-30 lowercase letters/digits). The host drops messages sent to a room that doesn't exist. Owner "Clear chat" does not touch rooms. Typing indicators are not sent in rooms.
- **Where it's wired.** `cleanEntry` (accepts plain DMs and room ids), `viewMatch` / `visibleHere` / the row filter (room-aware), `procM` action `room` (add / ren / del), `window.__pbRooms` / `__pbRoomOp`, and `renderDMList()` → `window.__inbox.render()`.
- **Limits.** The Inbox only draws in the Los Purebreds layout (other layouts keep their own sidebars, so DMs and rooms have no list there). You can only start a DM with someone who is online or already in your list. DMs are relayed by the room's host browser, like everything else here, so they are private from other members, not from the host device.

## Inbox fixes (DMs, rooms, other layouts)

- **Sidebar title.** The Inbox used to rename the shared sidebar title to "los purebreds chat" and never put it back, so after switching to Canvas / Docs / Discord it showed on every tab. It now restores "Messages" whenever the layout is not Los Purebreds (`render()` in `<script id="inbox-js">`, also re-run when `data-lay` changes).
- **iOS layout can DM.** iOS has no sidebar, so the Messages app now has a chat-list button (and tapping the title does the same). It opens a sheet with Rooms and Private messages (`window.__inbox.openSheet()`), including **+** for a new private message. Opening a DM or room (e.g. from a notification) opens the Messages app, and the title shows the person or room name.
- **DMs no longer vanish.** Private chats are keyed by a device id; when the host mapped your name onto an older id, chats made under the other id dropped out of the list. Old ids are now remembered (`uidAlias` / `canonU` / `noteUidChange`, saved as `pb_uid_alias`) and count as you everywhere DMs are matched, listed, synced and relayed. Also: new devices now get **all** their private messages (the host used to send only the last 80 messages of any kind), and when browser storage is full the public history is trimmed before any private chat.
- **Editing rooms.** The ⋮ menu closed itself the instant it opened (the click-away handler saw a detached button), which made Rename/Delete/Hide unreachable. Fixed. Owners also get a ✎ button on each room row, and Edit room (name + emoji) / Delete room are proper dialogs instead of `prompt()` / `confirm()` (which some phones and installed web apps block).

- **Notification clicks.** A pop-up for a normal chat message used to switch to channel `""` (not `main`), which the Inbox doesn't recognise, so the old chat layout appeared. Clicking now goes to `main`, the right room, or the right DM, and in the iOS layout it opens the Messages app.

- **Messages bar in Canvas / Docs.** The old "Messages" sidebar showed on every tab in the Canvas and Docs layouts. It now only shows on the chat itself (same tabs the Los Purebreds layout hides it on), because those layouts already have their own tab navigation. Discord keeps it everywhere since its channel list lives there.

## Account log (owners and mods only)

Owner panel and Mod panel both start with **👥 Account log → See how many accounts were created**. It shows the number of accounts now, how many were created today / in the last 7 / 30 days, a 14-day bar chart and the list of recent sign-ups with times. The host browser writes an entry (name + time, never a password) every time a name gets its first password. The log is kept in the host's `pb_acclog` and is sent only to connections that are owners or listed mods (message type `AL`); it is not part of the registry that everybody receives. Accounts that existed before this feature have no dates, so they are shown as a count only. If the host changes, the log continues from whichever owner or mod becomes host, since they keep a copy too.

**Existing accounts are tracked too.** Every account that was made before the tracker existed is added to the log automatically (`backfillAcc`). They have no creation date, so they are listed in their own section, **Existing accounts (made before tracking, date unknown)**, with their **last login**. Last login is recorded for every account (new and old) each time it joins, and an entry follows its account through a rename. The creation counts and the 14-day chart still only count accounts with a known date.

## Mods losing their status (registry recovery)

Anybody can become the host (whoever reconnects first), and the host enforces mods, bans and accounts from the registry saved in *their* browser. A host whose copy was older than the room's (for example somebody who was away when a mod was added) used to wipe those mods, and its next change spread the loss to everyone. Now a client that gets an older (or version-less) registry from the host keeps its own and sends its newer copy back (`RG`); the host adopts it if an owner sent it, if the host's own registry is empty, if two different people sent the same version, or if nobody else is connected. Look for `procRG` in `source/index.html`.

## New accounts

Anyone who knows the room code can make an account: type a new name and a password (at least 4 characters) and press Continue. No owner or mod approval is needed. Banned names are still refused and an existing name still needs its password.

The host creates the account (`newAccount` in `source/index.html`). It only steps the registry version by one, so a host with an out-of-date copy does not overwrite the newer list the rest of the room has; accounts made on it are kept when it takes the newer copy.

Test: `python3 tools/test/access.py` runs the login rules with simulated people.

## Account IDs

Every account has its own random ID (`PB-XXXX-XXXX-XXXX`). **Logging in only takes the name and the password.** The ID is not typed anywhere. The room stores only a hash of each ID (`reg.aid`, same idea as passwords), never the ID itself.

What the ID is for: tracking an account to a device, and guarding the **saved-password / auto-login** path. When a device signs in without a typed password (the password remembered on the device, or Settings → Experimental → Auto login), the host also checks that the ID this device holds *for that exact name* matches. A device that has one account saved can't be pointed at another name and walk in.

- **Rolling out:** an account without an ID is handed one the next time it logs in. A window shows it once. Settings → 🔑 Password has an **Account ID** section (Show / Copy). Logging out forgets it on that device.
- **New device:** just log in with name + password. That device is handed a fresh ID (the old one stops working for saved / auto login on the other device, which then asks for the password once).
- **Saved login refused:** the device is told to type the password; it forgets the saved password.
- **Lost ID:** an owner opens the Owner panel → 👥 Account log → **🔁 Reset an account's ID**; the person gets a new one at their next login.
- Renames carry the ID along. Owners (unlocked with the owner key) are not checked.

## Canvas layout: private-message bar

In the Canvas layout, the Chat Room (and any room or private message) shows the inbox in the left column, the same Rooms + Private messages list as the Los Purebreds layout, with search and the **+** buttons, instead of the old tab list. The ☰ button at the top left of the page hides and shows it (on narrow screens it slides in over the page). Other tabs keep the course-navigation list, and every tab is still under **Tabs** in the left rail. Code: `fillCnInbox` in `canvas-js`, and `window.__inbox.fill` from the inbox module.


## Small animations

`<style id="alive-css">` and `<script id="alive-js">` at the end of `source/index.html`: the spoiler eye blinks, the emoji face winks while the emoji search is open, the + turns, send flies, and icons hop or wiggle. Off with "reduce motion"; idle blinking is off in Chromebook mode.

## Emulator sub-tab (Games & Media)

The Linux virtual machine (`public/vm/`) is an **Emulator** sub-tab at the end of the Games & Media bar (Games | Proxy | Media | Music | Link Checker | PureTube | AI | Emulator). It is no longer its own tab or sidebar row. The code is `<style id="emu-css">` / `<script id="vm-launch">` at the end of `source/index.html`; the frame loads only the first time the sub-tab is opened, and switching to another sub-tab only hides it, so a running machine keeps running. `window.__pbVm.open()` / `.close()` still work (they switch sub-tabs).

The AI sub-tab no longer has its own purple palette: its `--ai-*` variables in `<style id="ai-css">` point at the site theme (`--bg`, `--text`, `--muted`, `--accent`, `--row`, `--line`), so it follows the selected layout and theme.

**Download OS images.** A "⬇ Download OS images" button under the machine list (`public/vm/index.html`, the `OSES` list in the script) opens a dialog with links to each project's official download page: Debian, Arch, Gentoo, Fedora, CachyOS, Ubuntu, Linux Mint, openSUSE, NixOS, Alpine, Windows 11 and macOS. They link to landing pages, not to specific ISO files, so they don't go out of date. To add one, add a `["Name", "note", "https://…"]` row to `OSES`.

## Role tags: OWNER, MOD, TESTER

Next to a name in chat (and on the profile card) the site shows **OWNER** (red), **MOD** (green) and **TESTER** (blue). A person can have more than one: a mod who is also a tester shows **MOD** then **TESTER**. TESTER follows the owner panel's Testers list (`reg.tst`), so adding or removing a tester updates the tag for everyone. "Hide my OWNER / MOD tag" in Settings hides only the OWNER / MOD tag; the TESTER tag stays. The code is `rolesOf` / `tagAll` in the "OWNER / MOD tags" block of `source/index.html`.

## Test Mode button

For owners and testers, the **Test Mode** button (`#tm-btn`, `<script id="test-mode">`) is a row in the **More** dropdown, between Edit history and Settings. In layouts that hide the More button (Discord and iOS), it falls back to the old round floating button at the bottom left. The Google Docs layout uses the dropdown. The test script opens the dropdown before clicking it.

**64-bit (experimental).** The New machine box has an **Open** link to the v86_64 community demo (https://portlandhodl.github.io/v86_64/) in a new tab. It is not hosted by this site and has no access to its data. The built-in machines are still 32-bit v86.

**Image size limit (5 GB).** Uploaded ISO/IMG files can be up to 5 GB (`MAXIMG` in `public/vm/index.html`). The upload is stored in IndexedDB as a file (not read into memory), and the emulator is handed that file, so it reads only the parts it needs. Older uploads stored as ArrayBuffers still work. The browser's own storage quota still applies: private windows allow far less, and the page reports "not enough storage" before storing.

**Loading.** The Emulator sub-tab builds nothing and requests nothing until it is first opened (`<script id="vm-launch">`). After that the frame stays in the page, hidden when you switch sub-tabs or tabs, so a running machine keeps running until the page is refreshed. The sub-tab's icon (a screen with a prompt) is the `"🐧"` entry in the icon list in `<script id="v4-icons-js">`.

## Skip loading

The loading screen (progress bar while signing in) has a **Skip loading** button next to **Cancel**. Skip opens the site straight away and lets the sign-in finish in the background (the sign-in screen is kept hidden by `html.pb-skip`). It also ends the "Signing in as…" pop-up for returning members. If the sign-in fails later, the login screen comes back with the reason. **Cancel** still stops the sign-in. The code is `loadScr` in the start-screen script of `source/index.html`.

## Saving the chat history (freeze fix)

`persist()` / `persistNow()` in `source/index.html` save the chat history to the browser. They used to drop one old message at a time and re-serialise the **whole** history after each one whenever it was over the cap (`HIST_CAP`, 2 million characters) or the browser's storage was full, so a big history froze the page for many seconds (about 17 s for 6,000 messages in testing), and it also saved after every single message. Now each message is serialised once, the messages to drop are chosen in one pass (public history first, then private chats, pinned last, newest always kept), a "storage full" answer drops about 6% at a time, and a burst of saves becomes one save (400 ms later, or right away when the page is hidden or closed). The test script checks that 6,000 messages save in well under 1.5 s.

## Drawing board zoom

Use the − and + buttons (bottom right) to zoom up to 800%; tapping the percentage shows the whole board again. While zoomed, tap the ✥ Move button and drag to move around (tap it again to draw), or use a middle-button drag or Space + drag with a mouse. There is no pinch or mouse-wheel zoom, because it got in the way of touch drawing. Only your own view changes.

## PureTube links and timestamps

In video descriptions, comments and the PureTube Music Lyrics tab, timestamps such as `1:23` jump the player and web links are clickable. Links to a YouTube video open inside PureTube (at the linked time); Ctrl/Cmd-click opens a new tab. Other links open in a new tab. Check: `python3 tools/test/links.py`.

## PureTube sign-in box

The **Sign in** button opens a box with Connect with Google, Log in with email, Create account with email and View rules. Google uses a code approved on another device (nothing opens on this one). Email accounts are handled by `/api/acct/*` in the Store Durable Object and need a mail key: see "Email sign-up setup" at the end of this file. Checks: `node --no-warnings tools/test/accounts.mjs`, `python3 tools/test/signin.py`.

The chat join screen also has **Log in or sign up with email**: it fills your account username as the chat name and a password made from the account (room code still needed). Usernames are 3 to 12 characters so they fit the chat. Check: `python3 tools/test/gate.py`.

## Synced lyrics (PureTube Music)
The Lyrics tab shows timed lyrics from LRCLIB (`/api/yt/lyrics`): the line being sung is highlighted and kept in the middle, and clicking a line jumps the song there. Songs with only untimed lyrics show them as plain text; otherwise the old description/captions view is used. Needs the Worker redeployed.

## Bug reports
More menu → Bug reports. Everyone can send and read reports. The owner (owner mode on, plus the owner password typed into the panel) can Accept (stays open, "Copy issue" button), Deny (closes it), Mark fixed, Reopen or Delete. The password is checked by the Worker (`/api/bugs/*`); optionally set a Runtime variable `OWNER_HASH` to override the built-in hash. Needs the Worker redeployed.

## Photos and files in the AI
The AI subtab (+ button, drag-and-drop, or paste) and Pure AI (paperclip) accept up to 3 photos (shrunk to small JPEGs in the browser) and up to 3 text/code files (first 12,000 characters each). Photos need a model that can see; if the chosen model can't, the Worker uses Llama 4 Scout (Pure AI uses it too, with Gemma as backup). PDFs and Word files aren't read yet. Needs the Worker redeployed.

## Cloaks
More menu → Cloaks. Opens the site inside an `about:blank` tab, a `blob:` tab, or a downloaded `.html` page you open from disk (`file:///`), so the address bar doesn't show the site. Also: tab name/icon disguise (saved in the browser), an optional "send the original tab to a safe page", and a panic key (default `` ` ``) that jumps to a safe URL. Browsers need pop-ups allowed for the two tab options. A website can't create a real `file:` address by itself, so that one is a download.

## More shapes, Shade and Blend (drawing board)
Shapes now include double arrow, right triangle, diamond, parallelogram, trapezoid, pentagon, hexagon, octagon, sparkle, heart, plus, block arrow, speech bubble, cloud, lightning and moon (Tools → Shapes). Two new tools: **Shade** (soft spray that builds up as you go over it) and **Blend** (smudges/softens where colors meet). Both are stored as ordinary strokes, so other people see them, undo works, and replays look the same.

## Email sign-up setup (one time)

Email accounts need a mail service to send the 4-digit code. Without one, the Create account button says email sign-up isn't set up.

1. Make a free account at **Resend** (resend.com) or **Brevo** (brevo.com). Both have free plans.
2. Add and verify the domain you send from (for example the one behind admin@yourdomain). Resend only sends to other people from a verified domain. Brevo may send from a Gmail address but those emails often land in spam.
3. Create an API key.
4. In Cloudflare, open the Worker > Settings > **Variables and secrets** > **Runtime** (not Build), and add:
   - `RESEND_API_KEY` (or `BREVO_API_KEY`) = the key, as a **Secret**
   - `MAIL_FROM` = the sender address, for example `admin@yourdomain.com`
   - optional `MAIL_NAME` = the sender name (default Purebreds)
5. Deploy. Never put the key in GitHub (the repo is public) or in chat.

Notes: the password never leaves the browser; the server keeps a hash. Logging in on a new device turns PureTube sync on there. A forgotten password cannot be recovered, because the data is encrypted with it.

## Turning on Google sign-in for PureTube

Do this once. It is free. Until it's done, the Sync & data page says sign-in isn't set up.

### 1. Google (console.cloud.google.com)
1. Create a new project (any name, for example "Purebreds").
2. APIs & Services > Library > search **YouTube Data API v3** > Enable.
3. Open **Google Auth Platform**. Fill in the app name and your email, and pick **External**.
4. Under **Audience**, choose one:
   - **Testing:** add each person's Gmail as a test user (up to 100). Their sign-in ends after 7 days.
   - **Publish app (In production):** sign-ins aren't cut off after 7 days. Without Google's verification, people see an "unverified app" warning, and there is a lifetime limit of 100 users.
5. Under **Clients** > Create client > type **TVs and Limited Input devices**.
6. Copy the **Client ID** and **Client secret** right away.

### 2. Cloudflare
Workers & Pages > los-purebreds-chat > Settings > Variables and Secrets. Add two entries of type **Secret**:
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`

Press Deploy. Never put the secret in GitHub or in the chat.

### 3. Try it
Upload the new `src/worker.js`, `public/index.html` and `source/index.html`. Open your site, then PureTube > Sync & data > Sign in with Google.

### Good to know
- It copies subscriptions (up to 400) and liked videos (up to 200). It does not copy watch history or Watch later.
- The permission is view-only, so liking or subscribing in PureTube changes nothing on YouTube.
- Signing out also cancels the permission at Google, which can sign that person out on their other devices too.
- You run the Worker, so friends are trusting you with view access to their YouTube account.
- Only type a code you started yourself.
- Videos already copied stay after sign-out. "Delete my PureTube data" removes them.

The test scripts are packed in `tools/tests.zip`. Unzip it inside `tools/` to get `tools/test/` back.

## Lenovo 500e (Chromebook mode) performance layer

On a Chromebook (or with `?cb=1`, or Settings > Advanced > Chromebook mode = On) the page adds `html.cb`. Beyond what it already did (no backdrop blur, touch and pen fixes) it now also:

- starts with the **moving wallpaper off** (only if you never chose; Settings still turns it back on),
- makes the **glass panels near-solid** (backdrop blur is off there, so see-through panels let chat text show through),
- removes the **38 px / 64 px blurs** behind PureTube and the animated blur ring on the Pure AI button,
- shrinks the big soft shadows on pop-ups and the Settings sheet,
- pauses every CSS animation while the tab is hidden.

All of it lives in `<style id="cb-perf-css">` / `<script id="cb-perf-js">` at the very end of `source/index.html`. Edit `source/index.html`, then `node tools/build.mjs`.

## Settings: new look (Home, tabs, live preview, Themes)

`<style id="sv-css">` / `<style id="sv-compact-css">` / `<script id="sv-js">` (end of `source/index.html`, replaces the old `qs-*` quick tiles). It sits on top of the older Settings code: the old cards are *re-hosted* in the new layout (same elements, so every control and handler still works), and the old sidebar / iframe preview are hidden. If the script fails before it moves anything, the old Settings stay.

- **Home:** profile header (opens Account), search, **Quick settings** (8 tiles) and **All settings** (6 categories). The search box shows every card that matches, from any page.
- **Detail view:** `‹ Settings`, tabs **Look · Chat · Privacy · Sound · Account · More**, and **Done**. **More** has chips for Home & dashboard, Pure AI, Devices & sync, Advanced, About. Cards are placed by their `data-cat` (set by `sx-js`).
- **Look:** a mock chat that updates from `draft` (wallpaper colour / image + dimming, message font, bubble colour) plus the pending accent and glass. The **Themes** panel: six presets (wallpaper colour + accent, see `THEMES`), Glass opacity, Image dimming, Accent, Message font. **Keep changes** presses the real Save button; **Reset** puts these back to defaults (still needs Keep). The old Appearance options (layout, wallpaper picture, text colour, cursor ...) are under **More appearance options**.
- **Accent** is new and separate from the wallpaper colour: `pb_accent` (this device only). `applyWall()` is wrapped so the picked accent is re-applied after it runs. Picking a colour by hand in the old colour box clears it. Glass opacity is held as a pending value and written with `__pbGlass.set` on Keep.
- **Done** asks Keep / Discard if there are unsaved changes; Esc still closes without saving.

| Tile | What it drives | Applies |
|---|---|---|
| Do not disturb | unticks `#n-on` and `#n-snd` (remembers them) | on Keep |
| Read receipts | `#rrchk` | on Keep |
| Wallpaper motion | `#wmotion` (shows `#wspeed`) | at once |
| Dark glass | opens Look, focuses Glass opacity | - |
| Sounds | `#n-snd` | on Keep |
| Panic key | `#pk-on` (shows `#pk-key`) | on Keep |
| Compact chat | `html.pb-compact` (`pb_compact`, switch `#pa-compact` in Chat) | at once |
| Pure AI | `#pa-fab` | at once |

A tile whose control is missing hides itself. To add one, add an entry to `TILES` in `sv-js`. Tiles that need Keep show a floating "You have unsaved changes" bar.

## Deleting accounts

Accounts live in the host browser's registry (`reg.acc` plus the data keyed by the same name), so deleting is done there by `dropAccount(name)` (next to `procW` in the main script). It removes the password, Account ID, custom tag, mod / admin / hidden-badge roles, saved synced look, id mapping, account-log entries and any pending request, then kicks anyone logged in under that name. **Bans and mutes are kept** on purpose. The name then has no account, so a new one needs owner approval like any other new name. Messages already sent are not touched.

- **Your own account:** Settings > Account > *Delete account*. You must type your password; it is checked on the host with `hVer(m.a)` even when you are in owner mode (owners get no shortcut for their own account). Then a browser confirm, then you are logged out on that device.
- **Owners:** *Delete account* button on each online member in the Owner panel, and on each row of the Account log (so offline accounts too). Sent as the owner action `delacc`. The host's own account cannot be deleted this way.
- Not covered: the optional PureTube email sign-in (`/api/acct/*` in the worker) is a separate login and is not touched.

## Make it a Quote

`<style id="qt-css">` / `<script id="qt-js">` (end of `source/index.html`). Every text message gets a quote button (❝) in its hover buttons, right after Reply, for your own messages and everyone else's. It opens a window with a 1200x630 picture drawn on a canvas: the sender's profile picture on the left (black and white by default) fading into the background, the message in big centred text, "– Name" and the date, and "Los Purebreds" in the corner.

- Options: Colour / Black & white, Bold, five fonts, four styles (Black, White, Midnight, Ember). They are remembered on this device (`pb_qt`).
- **Send to chat** posts the picture as a normal photo message in the chat you are in (`postMsg`, JPEG kept under the chat's size limit). **Download** saves a PNG. **Copy** puts the PNG on the clipboard.
- Nothing is uploaded unless you press Send to chat. Voice, photo, file and poll messages have no quote button.
- If a profile picture comes from another website and the browser refuses to export it, Download / Send tell you so; people without a picture get a coloured initial.

## Tests and file count

To keep the repository small (46 files), the test scripts live only inside `tools/tests.zip` (it holds the whole `test/` folder). To run them: `cd tools && unzip tests.zip` (creates `tools/test/`), then follow `tools/test/README.md`. Delete the extracted folder afterwards if you commit.
Also removed because nothing used them: `public/assets/ios27/*` and `public/assets/wallpapers/blocks_bg.png`.


## Owner login setup (the owner key is no longer in the code)

The owner password is never stored anywhere. Your browser turns it into a token (PBKDF2), and the Worker keeps only a
*verifier* (a hash of that token) as a **secret**, so neither the password nor the token is on GitHub or in `public/index.html`.

1. `node tools/make-owner-key.mjs` — type a new owner password (12+ characters) twice; it prints the verifier.
2. `npx wrangler secret put ADMIN_VERIFIER` — paste the verifier. (For `wrangler dev`, put `ADMIN_VERIFIER=...` in `.dev.vars`.)
3. Deploy. Open the owner box (Ctrl+I, or tap the title 5 times) and type the password once on each device.

Until `ADMIN_VERIFIER` is set, nobody can unlock owner mode. To change the password, repeat steps 1–2 and unlock again on each device.
The verifier is served at `/api/owner-verifier` so the page can check owner tokens; it does not reveal the token, but a short or
guessable password could still be guessed from it, so use a long one.

## Site images

```
index.html
assets/
  favicon.png            browser tab icon (hat + cane)
  mascot_logo.png        gentleman mascot (home screen + logo)
  icons/
    home.png             "Home" tab icon in the top bar
    games.png chat.png media.png draw.png
    shame.png polls.png gallery.png tier.png     home-screen tiles + their top bar tab icons
  jumpscare/
    jumpscare.webp       jumpscare picture
    jumpscare.mp3        jumpscare sound
  wallpapers/
    macos.svg chromeos.svg windows11_dark.svg windows11_light.svg   desktop-style theme backgrounds
```

### Change an image
Upload a new file into the same folder with the **exact same name** (e.g. `assets/icons/home.png`)
and commit. The site uses it automatically. Keep the same format and roughly the same shape/size
(icons are square, about 192x192 px; the favicon is 128x128 px).

### Put it on GitHub Pages
1. Create a repo and upload `index.html` and the whole `assets` folder (keep them side by side).
2. Repo Settings > Pages > Source: "Deploy from a branch", branch `main`, folder `/ (root)`.
3. Open the link GitHub gives you (it can take a minute or two the first time).

### Image not changing?
Browsers and GitHub Pages cache images. Wait a few minutes and hard-refresh (Ctrl+Shift+R).
Favicons are cached the longest; reopening the tab or clearing site data helps.

### Notes
- Keep `index.html` and `assets/` together. Opening `index.html` straight from your computer
  works for most things, but use GitHub Pages (or any web host) for the full experience.
- Emoji and the small inline UI icons (send, edit, delete, the loading hat + cane) are code,
  not image files, so they are not in `assets/`.

## Email sign-up setup

Email accounts need a mail service to send the 4-digit code. Without one, the Create account button says email sign-up isn't set up.

1. Make a free account at **Resend** (resend.com) or **Brevo** (brevo.com). Both have free plans.
2. Add and verify the domain you send from (for example the one behind admin@yourdomain). Resend only sends to other people from a verified domain. Brevo may send from a Gmail address but those emails often land in spam.
3. Create an API key.
4. In Cloudflare, open the Worker > Settings > **Variables and secrets** > **Runtime** (not Build), and add:
   - `RESEND_API_KEY` (or `BREVO_API_KEY`) = the key, as a **Secret**
   - `MAIL_FROM` = the sender address, for example `admin@yourdomain.com`
   - optional `MAIL_NAME` = the sender name (default Purebreds)
5. Deploy. Never put the key in GitHub (the repo is public) or in chat.

Notes: the password never leaves the browser; the server keeps a hash. Logging in on a new device turns PureTube sync on there. A forgotten password cannot be recovered, because the data is encrypted with it.

## Google sign-in setup

Do this once. It is free. Until it's done, the Sync & data page says sign-in isn't set up.

### 1. Google (console.cloud.google.com)
1. Create a new project (any name, for example "Purebreds").
2. APIs & Services > Library > search **YouTube Data API v3** > Enable.
3. Open **Google Auth Platform**. Fill in the app name and your email, and pick **External**.
4. Under **Audience**, choose one:
   - **Testing:** add each person's Gmail as a test user (up to 100). Their sign-in ends after 7 days.
   - **Publish app (In production):** sign-ins aren't cut off after 7 days. Without Google's verification, people see an "unverified app" warning, and there is a lifetime limit of 100 users.
5. Under **Clients** > Create client > type **TVs and Limited Input devices**.
6. Copy the **Client ID** and **Client secret** right away.

### 2. Cloudflare
Workers & Pages > los-purebreds-chat > Settings > Variables and Secrets. Add two entries of type **Secret**:
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`

Press Deploy. Never put the secret in GitHub or in the chat.

### 3. Try it
Upload the new `src/worker.js`, `public/index.html` and `source/index.html`. Open your site, then PureTube > Sync & data > Sign in with Google.

### Good to know
- It copies subscriptions (up to 400) and liked videos (up to 200). It does not copy watch history or Watch later.
- The permission is view-only, so liking or subscribing in PureTube changes nothing on YouTube.
- Signing out also cancels the permission at Google, which can sign that person out on their other devices too.
- You run the Worker, so friends are trusting you with view access to their YouTube account.
- Only type a code you started yourself.
- Videos already copied stay after sign-out. "Delete my PureTube data" removes them.

---
# Appendix: setup notes (merged from separate files to keep the file count low)

## Email sign-up setup

### Email sign-up setup (one time)

Email accounts need a mail service to send the 4-digit code. Without one, the Create account button says email sign-up isn't set up.

1. Make a free account at **Resend** (resend.com) or **Brevo** (brevo.com). Both have free plans.
2. Add and verify the domain you send from (for example the one behind admin@yourdomain). Resend only sends to other people from a verified domain. Brevo may send from a Gmail address but those emails often land in spam.
3. Create an API key.
4. In Cloudflare, open the Worker > Settings > **Variables and secrets** > **Runtime** (not Build), and add:
   - `RESEND_API_KEY` (or `BREVO_API_KEY`) = the key, as a **Secret**
   - `MAIL_FROM` = the sender address, for example `admin@yourdomain.com`
   - optional `MAIL_NAME` = the sender name (default Purebreds)
5. Deploy. Never put the key in GitHub (the repo is public) or in chat.

Notes: the password never leaves the browser; the server keeps a hash. Logging in on a new device turns PureTube sync on there. A forgotten password cannot be recovered, because the data is encrypted with it.

## Google sign-in setup

### Turning on Google sign-in for PureTube

Do this once. It is free. Until it's done, the Sync & data page says sign-in isn't set up.

## 1. Google (console.cloud.google.com)
1. Create a new project (any name, for example "Purebreds").
2. APIs & Services > Library > search **YouTube Data API v3** > Enable.
3. Open **Google Auth Platform**. Fill in the app name and your email, and pick **External**.
4. Under **Audience**, choose one:
   - **Testing:** add each person's Gmail as a test user (up to 100). Their sign-in ends after 7 days.
   - **Publish app (In production):** sign-ins aren't cut off after 7 days. Without Google's verification, people see an "unverified app" warning, and there is a lifetime limit of 100 users.
5. Under **Clients** > Create client > type **TVs and Limited Input devices**.
6. Copy the **Client ID** and **Client secret** right away.

## 2. Cloudflare
Workers & Pages > los-purebreds-chat > Settings > Variables and Secrets. Add two entries of type **Secret**:
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`

Press Deploy. Never put the secret in GitHub or in the chat.

## 3. Try it
Upload the new `src/worker.js`, `public/index.html` and `source/index.html`. Open your site, then PureTube > Sync & data > Sign in with Google.

## Good to know
- It copies subscriptions (up to 400) and liked videos (up to 200). It does not copy watch history or Watch later.
- The permission is view-only, so liking or subscribing in PureTube changes nothing on YouTube.
- Signing out also cancels the permission at Google, which can sign that person out on their other devices too.
- You run the Worker, so friends are trusting you with view access to their YouTube account.
- Only type a code you started yourself.
- Videos already copied stay after sign-out. "Delete my PureTube data" removes them.

## Assets folder notes (was public/README.md)

### Los Purebreds – site + assets

```
index.html
assets/
  favicon.png            browser tab icon (hat + cane)
  mascot_logo.png        gentleman mascot (home screen + logo)
  icons/
    home.png             "Home" tab icon in the top bar
    games.png chat.png media.png draw.png
    shame.png polls.png gallery.png tier.png     home-screen tiles + their top bar tab icons
  jumpscare/
    jumpscare.webp       jumpscare picture
    jumpscare.mp3        jumpscare sound
  wallpapers/
    macos.svg chromeos.svg windows11_dark.svg windows11_light.svg   desktop-style theme backgrounds
```

## Change an image
Upload a new file into the same folder with the **exact same name** (e.g. `assets/icons/home.png`)
and commit. The site uses it automatically. Keep the same format and roughly the same shape/size
(icons are square, about 192x192 px; the favicon is 128x128 px).

## Put it on GitHub Pages
1. Create a repo and upload `index.html` and the whole `assets` folder (keep them side by side).
2. Repo Settings > Pages > Source: "Deploy from a branch", branch `main`, folder `/ (root)`.
3. Open the link GitHub gives you (it can take a minute or two the first time).

## Image not changing?
Browsers and GitHub Pages cache images. Wait a few minutes and hard-refresh (Ctrl+Shift+R).
Favicons are cached the longest; reopening the tab or clearing site data helps.

## Notes
- Keep `index.html` and `assets/` together. Opening `index.html` straight from your computer
  works for most things, but use GitHub Pages (or any web host) for the full experience.
- Emoji and the small inline UI icons (send, edit, delete, the loading hat + cane) are code,
  not image files, so they are not in `assets/`.

## ProxyBred WISP relay (was proxybred/wisp-server/README.md)

### ProxyBred WISP relay

ProxyBred (like GUST) fetches pages with libcurl.js in the browser and sends the traffic through a WISP relay.
Public relays come and go, which is the main reason pages fail to load. Running your own makes it reliable.

1. Put this folder in its own GitHub repo (or use a Render "Web Service" with this folder as the root).
2. Build command: `npm install`   Start command: `npm start`
3. Your relay is `wss://YOUR-APP.onrender.com/wisp/` (any path works; keep the trailing slash).
4. Put that one line in ``proxybredWisp` in package.json, then run `node tools/build-proxybred.mjs` and deploy the site.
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

That address changes each time you restart the tunnel. For a fixed address, use a named Cloudflare Tunnel on a domain you own, then put it in ``proxybredWisp` in package.json and rebuild.
