# Development Roadmap

| Milestone | State | What it contains |
|---|---|---|
| 1. Foundation | Done | Build, renderer, input, saves, error screen, server skeleton |
| 2. Playable world | Done | Mountain, village, academy, market, bamboo, falls, cave, spring, hidden sites; day, night, rain, fog |
| 3. Core gameplay | Done | Movement, camera, staff and chime combat, four enemies including the boss, cultivation |
| 4. Game systems | Done | Satchel, chimes, casting, shops, quests, schedules, deeds, stones, robes |
| 5. Multiplayer | Done | Guests, friends, companies, chat, trade, the Drowned Stair, reconnecting |
| 6. Presentation | Done | Interface, live music, sound, captions, cinematics, touch and gamepad |
| 7. Quality | Partly | Automated suites pass. Not done: a run on real graphics hardware, phones and other browsers, and play by people |

## Next, in order
1. **Measure on real machines.** Frame rate has only been seen on a software renderer. Tune the quality presets from real numbers.
2. **Human playtest** of difficulty, pacing and the first ten minutes. Balance so far is tested against scripted players.
3. Firefox, Safari and a physical phone.
4. Co-op over a real network with delay and loss, and a load test.

## Not in this version
* One region and one chapter. The story ends at the Great Bell.
* No accounts: a co-op guest is a token kept in one browser. Clearing the browser loses it.
* No voice acting, no translation, no text-to-speech.
* One server process. Companies do not move between servers.
* No server-side tools for moderators. Players can mute each other.
