# Los Purebreds 3.0

A group chat website: home screen, chat (public + private), gallery, polls, tier lists, drawing board, Hall of Shame, small games,
an AI, a link checker, bug reports and PureTube. It runs on Cloudflare Workers. This is a ground-up rewrite of the earlier 3.0 code base (same version number, new code).

## Layout (about 70 files)

```
src/                     server (vm.js serves the Linux page files) (Cloudflare Worker, JavaScript)
  worker.js                routes requests
  room.js                  chat room: logins, history, who is online, boards, moderation (Durable Object, SQLite)
  store.js                 accounts, bans, profile pictures, bug reports (Durable Object, SQLite)
  ai.js  linkcheck.js  youtube.js  util.js
public/                  the site (no build step: plain ES modules)
  index.html
  css/   base  shell  chat  apps
  js/    main (router) state net ui login settings placeholders scare
         home chat gallery polls tiers shame draw games ai tools media
  assets/                only pictures and sounds the code uses
tools/
  make-owner-key.mjs       makes the ADMIN_VERIFIER secret for the owner password
  check_project.py         checks file count, imports and unused assets  (python3 tools/check_project.py)
wrangler.jsonc  package.json
```

## Run and deploy

```
npm install
npx wrangler dev        # local (the AI needs a Cloudflare login; everything else works offline)
npx wrangler deploy
```

Settings (Worker variables / secrets):

| Name | What it does |
| --- | --- |
| `ROOM_CODE` | The code new people need to create an account. Default `lospurebro`. **Set your own as a secret.** |
| `ADMIN_VERIFIER` | Owner login. Run `node tools/make-owner-key.mjs`, then `npx wrangler secret put ADMIN_VERIFIER`. |
| `YT_API_KEY` | Optional. Makes PureTube use the official YouTube API. |
| `INVIDIOUS` | Optional. Comma separated https:// video servers to use instead of the built-in list. |

The Worker needs the `AI` binding (already in wrangler.jsonc) for Games & Tools > AI.

## How it works

- **The room is the server.** In the old code the first browser was the "host". Now the `Room` Durable Object keeps the history and the boards, so nothing breaks when someone leaves.
- **Accounts** are username + password. The browser turns the password into a PBKDF2 hash; only a hash of that is stored. Eight wrong tries lock the account for 10 minutes.
- **Roles:** member, mod (set by the owner), owner (unlocked in Settings with the owner password). Mods kick, ban, clear. Only the owner makes mods, deletes Hall of Shame posts and triggers the jumpscare.
- **Bans** follow the name and the browser (a random id kept on the device).
- **Boards** (gallery, polls, tier lists, shame, drawing) are `put` / `rm` records of the room. The server checks the shape and who may change what (`COLLS` in `room.js`).
- Add a new section: write `public/js/<name>.js` exporting `mount(el)` (it may return a cleanup function) and add a line to `VIEWS` in `main.js`.

## Old accounts (restoring them)

The old site never kept passwords on the server: the accounts were hashes inside the browsers that used it (`pb_reg` in each browser's local storage). They can be brought over because the new site runs on the **same address**:

1. Deploy, create your own account, and unlock owner mode (Settings > Account).
2. Settings > **Import old accounts** > "Import from this browser". Do this in your own browser first (the old host's browser has the full list), then on any other browser that used the old site. Use "Copy this browser's data" and paste it on another device if you want. Already-imported names are skipped; mods and bans come along.
3. People sign in with their **old name and password**. The first time they type it, the account is upgraded to the new password format. Anyone whose browser still has the old saved login is signed in automatically.

Limits: only names that had a password are accounts. Names are lowercase until the person signs in with the capitals they want. Old email-code accounts (the PureTube email login) and chat history were separate and are not imported. Nobody can sign up over an imported name.

## Placeholders (removed in the rewrite)

These features of the old code are gone; `public/js/placeholders.js` explains each one and the app shows a placeholder card where it used to be:
Emulator, Upload a game, Pure AI voice assistant, PureTube Music/lyrics, PureTube library + Google sign-in sync, channel pages and comments,
other layouts (Discord, iOS, Canvas, Docs, Chromebook, liquid-glass engine), email sign-up, Make a Quote, live tab editing.
Brought back: every old picture and sound, the animated and OS wallpapers (Settings > Appearance), tab cloaks (Docs, Canvas, Discord icons), the Linux page (`public/vm`, served through `src/vm.js`) and `privacy.html`. Dropped without a placeholder: the old test suite, the esbuild step and the long old README.
