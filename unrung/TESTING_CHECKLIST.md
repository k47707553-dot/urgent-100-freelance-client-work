# Testing Checklist

`auto` = covered by a script that runs on demand. `seen` = looked at in screenshots. `no` = not tested.

| Area | How | Result |
|---|---|---|
| Type check, lint, build | auto | Pass |
| Unit and server tests (49) | auto | Pass |
| Title, New game, Settings, Credits | auto, seen | Pass |
| Walk, run, jump, land, collide | auto | Pass |
| Camera turn, zoom, mouse capture | auto | Pass |
| Main story, rite to ending, both endings | auto (walks between places are skipped) | Pass |
| Combat against every enemy | auto: bristleback and boss in the browser, all four in unit tests | Pass |
| Casting and breakthrough, with their timing games | auto | Pass |
| Satchel, feeding, wearing, map, journal | auto, seen | Pass |
| Buy, sell, trade record | auto | Pass |
| Side quests and repeatables | auto, rules only; not played in the browser | Pass |
| Save, reload, continue, damaged save | auto | Pass |
| Defeat and return | auto | Pass |
| Co-op: connect, friend, invite, chat, trade, descend, see each other move, drop, reconnect, leave | auto, two browsers on one machine | Pass |
| Co-op: a full descent to its rewards | auto, server test only; not played through in browsers | Pass |
| Co-op with three or four browsers | no | – |
| Layout at 390×844, 844×390, 1024×768, 1440×900 | auto, partly seen | Pass |
| Touch stick and buttons | auto, emulated | Pass |
| Gamepad | no | – |
| Every picture quality renders without errors | auto | Pass |
| **Frame rate on a real graphics card** | **no**: only a software renderer was available (about 4 fps there, which says nothing about a GPU) | – |
| Sound: every requested sound exists | auto. **Nobody has listened to the mix** | – |
| Firefox, Safari, physical phones | no | – |
| Screen readers | no. Dialogs, tabs and buttons carry roles and labels | – |
