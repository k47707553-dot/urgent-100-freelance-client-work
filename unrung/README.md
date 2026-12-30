# UNRUNG: The Bells of Mount Hanlu

An original 3D cultivation RPG that runs in the browser: a mountain to explore, bell-spirits to cast and feed, a nine-part story
with two endings, and a server-run co-op descent for one to four players.

## Run it
Needs **Node 22.18 or newer**. There is nothing to install.

```
cd unrung
npm run build      # writes dist/index.html, one self-contained file
npm start          # game and co-op server on http://localhost:8787
```

* **Solo only:** open `dist/index.html` directly. Saves stay in that browser.
* **Co-op:** everyone opens the same server address, then *Play together*. A copy opened from disk can type an address in.
* `npm run dev` rebuilds on every page load.

| Setting | Default | Meaning |
|---|---|---|
| `PORT`, `HOST` | `8787`, all interfaces | Where to listen |
| `UNRUNG_DB` | `data/unrung.db` | SQLite file with co-op guests, friends and satchels. Back this up |
| `ORIGINS` | same host only | Extra sites allowed to open a co-op connection, comma separated |
| `TRUST_PROXY` | off | Set to `1` only behind your own proxy, so limits count real addresses |

For the internet, put it behind a proxy that provides HTTPS and forwards WebSocket upgrades. `GET /health` answers when it is up.

## Controls
WASD walk, Shift sprint, Space jump, left click strike, right click guard, C dodge, 1–4 chimes, Tab lock on, E interact, Q eat,
I K J G M P menus, Esc pause. Gamepads and touch work too. The full list is in Settings.

## Checks
| Command | What it does | Needs |
|---|---|---|
| `npm test` | Unit and server tests | – |
| `npm run typecheck` | Strict type check | TypeScript (`tsc`) on the path |
| `npm run lint` | Lints the bundle that ships | ESLint on the path |
| `npm run e2e` | Plays the game in Chromium, two players included | Playwright, installed globally |

## Documents
[Design](GAME_DESIGN_DOCUMENT.md) · [Architecture](TECHNICAL_ARCHITECTURE.md) · [Roadmap](DEVELOPMENT_ROADMAP.md) ·
[Testing checklist](TESTING_CHECKLIST.md) · [Bugs](BUG_TRACKER.md) · [Asset manifest](asset-manifest.json)
