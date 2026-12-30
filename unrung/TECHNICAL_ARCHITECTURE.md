# Technical Architecture

**No runtime or build dependencies.** Node 22.18+ is all that is needed: it runs TypeScript directly, and provides
SQLite, HTTP and crypto. The browser side is plain WebGL2, Web Audio and DOM.

```
shared/   Pure TypeScript. No DOM, no Node. Used by client AND server
  data/     Chimes, items, quests, dialogue, merchants, enemies (content as data)
  rules/    Player-state operations: inventory, cultivation, chimes, shop, quests, save format
  sim/      Character controller and the combat simulation (enemy AI, damage, projectiles)
  world/    Terrain height function, layout, colliders, zones
  net/      Message types and validators
client/   gfx (renderer), world (meshes), char (rigs, animation), audio, ui, net (co-op), game (loop, camera, input)
server/   HTTP + WebSocket (RFC 6455), rooms, SQLite store
scripts/  build.ts: strips types, bundles to one self-contained HTML file
tests/    unit (node --test), e2e (Playwright)
```

## Decisions
| Decision | Reason |
|---|---|
| Own WebGL2 renderer, not Three.js | Nothing to install, about 1/10 the size, and full control of the art style |
| Own character controller, not Rapier | Needs only capsule vs. height field, boxes and cylinders. Runs headless in tests and on the server |
| Plain DOM UI, not React | A dozen panels that redraw on demand |
| One `CombatSim` for solo and co-op | Solo runs it in the page; the server runs the same class. Same rules, one set of tests |
| Raw WebSockets, not Colyseus | Four-player rooms; the framing code is small and tested |

## Frame
Shadow atlas (2 cascades) → opaque into multisampled HDR → resolve colour and depth → water, particles →
ambient occlusion → bloom → light shafts → tone map and grade. Quality presets scale each stage.

## Trust model
* **Solo** state is local to the browser. It is never sent to the server, so editing it cannot affect anyone else.
* **Co-op** state belongs to the server. Clients send *intent* (move, strike, sound chime, offer trade). The server checks speed
  and bounds, owns cooldowns, breath, damage, drops, currency and trades, rate-limits each socket and caps message size.
  Identity is a random token, stored hashed.

## Co-op session
The server runs an expedition at 30 steps a second and sends snapshots; the client shows others about 0.13 s behind and predicts its own
moves. A dropped player keeps their place for 60 seconds, and the client retries by itself. Trades are one database transaction,
and any change to an offer breaks both seals. Browser connections are accepted only from the server's own page or `ORIGINS`.

## Assets
Everything is generated at start-up from code, listed in `asset-manifest.json` and checked by a unit test.

## Saves
`{version, savedAt, checksum, data}` in three slots, each with a backup. A write is read back and validated before the backup
rotates. Loading validates every field, migrates old versions and falls back to the backup.
