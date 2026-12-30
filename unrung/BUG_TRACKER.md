# Bug Tracker

Severity: **S1** blocks play or loses data, **S2** a feature is wrong, **S3** looks or feels wrong.

## Open
| # | Sev | Description | Note |
|---|---|---|---|
| O1 | S3 | Low quality still draws about 600 batches in the village | Fine on a desktop card in theory; unmeasured. First thing to look at if phones struggle |
| O2 | S3 | Fonts come from Google Fonts; without a connection the fallback serif is used | By design for now |

## Fixed
| # | Sev | Description and how to reproduce | Cause | Fix | Guard |
|---|---|---|---|---|---|
| 1 | S1 | Mouse stayed captured under a menu opened right after returning to play; clicks landed on the wrong rows | The browser grants capture late, after the menu had already released it | `Input` remembers whether capture is wanted and hands it straight back | e2e "the mouse is captured" |
| 2 | S1 | One refused capture turned off mouse look for the rest of the visit | Any refusal was treated as "not supported" | Only two refusals before the first success count | same |
| 3 | S1 | Firstlight was never given after the rite, so the story stopped | Missing reward | Added to Elder Sui's dialogue | unit "whole story", e2e story |
| 4 | S1 | A player could climb out over the rim | Slope code moved the body after the border check | Border is applied last | unit "the rim" |
| 5 | S2 | Party read "1 of undefined" and nobody could be invited | The bundler exported only the first name of `export const A = 1, B = 2` | Names split, and the build now fails on any import that is not exported | unit "bundler", e2e co-op |
| 6 | S2 | Tapping +1 in a trade soon said "Slow down" | Trade edits shared the friend-request limit | They use the satchel limit | e2e co-op |
| 7 | S2 | Bridge landings could not be walked onto | Banks too steep | Landings flattened, bridge lengthened | unit "every path", "the bridge" |
| 8 | S2 | Rails of the Drowned Stair could be hopped or slipped through | Low rails, wide gap | Raised and closed | unit "Drowned Stair" |
| 9 | S2 | Two dens were inside rocks | Placement | Moved | unit "quest spots" |
| 10 | S2 | Beasts could be hit forever without acting | No recovery from stagger | Short immunity after a stagger | unit "balance" |
| 11 | S2 | Boss fell in half a minute | Too little health | 1500 then 2200 | unit "balance", e2e story |
| 12 | S2 | The boss gave the clapper twice | In both its drops and the quest | Removed from drops | unit "content" |
| 13 | S2 | Panels opened as thin strips or low on the screen | An empty style value cleared the grid; the veil's row grew with its content | Values skipped when empty, row fixed | e2e "nothing spills over" |
| 14 | S3 | The bristleback's warning lane glared and was painted up the player's body | Marking ignored surface direction | Ground only, chevrons, dimmer | seen |
| 15 | S3 | Shadows broke at the edge of the near shadow map | Map chosen by distance, not coverage | Chosen by coverage | – |
| 16 | S3 | Grass filled the camera; boulders hung on cliffs and in the waterfall; the cave was too dark | – | Blades shrink near the lens, boulders bed into slopes, cave relit | seen |
| 17 | S3 | Opening camera stuck behind a tree | Blend restarted halfway | Hard cut with drift | seen |
