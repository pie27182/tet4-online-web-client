# What is missing, and how to do it

What works is in the [README](README.md#what-works). This list is in the order that makes sense. The
facts were read in the decompiled client (`Tet4.exe` 1.3.4) unless a line says "not read yet": look
those up first. Message names are those of tet4-server's `messages.txt`; fields without a name are `_1`,
`_2` ... by their place.

## Browser UI

See [look/README.md](look/README.md) for the conversion and comparison steps. Keep replacing groups of simple
controls and labels. Check every state against the local files, including disabled and checked.
Remaining work includes the less common dialogs, results, shop and animated text.

## 1. Loose ends of rooms and the ordinary game

- **A new grade:** the level-up picture over the result board, sound `TE_BG_RatingLevelUp`; `TE_BG_lose2`
  for a lower one. The bonus digits and the bar of the board are empty, too.
- **Happy Cube:** with a new bag, by chance, the O of that bag is the cube; two lines at once with it →
  `Room_GaeaGameValueSvcKorToS` "HappyCubeEvent".
- **Music:** find when the game sets the one-shot override at GameInfo + 0x214
  for track six. The ordinary draw has 19 slots.
- **Maps and tips:** the no-item maps all have level 0. Check the level display in other modes
  and when the tips change by themselves.

## 2. Games with items (아이템전)

- All rules, numbers and messages are in [ITEMS.md](ITEMS.md).
- Pieces 7–10 (a single block, a domino, a corner, three in a line) come only with items; their tables
  belong into `PIECES` in `rules.js`.
- The pictures are converted: `itemmode/*.hsv` in `room.pack`, sounds `TE_SE_item_*`.
- When it works: add `Y` to `PLAYABLE` in `dialogs.js`.

## 3. Race, survival, painting

- Their screens are in `room.pack` (`race`, `survival`, `painting`), their maps in `lobby.pack`.
- Race (R): `GageInfo` tells how far a player is, `MapUpdate` the next map, `IAmClear` the end.
- Survival (S): the host sends the map with its cells (`Room_OrderTypeMapSetTetris`) before the
  others; own `LineUp` messages count, too.
- Painting (H): `RoomOrderTypeSetSkipCount`, `ShadowEnd`, `ShadowTimeover`.
- The rules of the three: not read yet. Look for the classes `CTetMainBody_Race`, `_Survival`,
  `_Shadow`.

## 4. The lobby

- Changing the arena, the profile (내정보), the nickname, missions, emblems and titles.
- Friends, whispers and blocking: a line to the account port, `/10455`, with
  `{"op": "friends", "name": ..., "ticket": ...}`; see `tools/friends.py` of tet4-server.
- Invitations: `Channel_InviteGameToMemberToS` and its answers, 15 seconds; menus on a player's name.
- The line of an operator's notice runs 1 pixel every 16 ms.

## 5. Shop and My Items

- The screens are in `shop.pack`. Messages `Shop_*` and `Item_*`; products and prices come from the
  server. The original's goods for real money are not sold.

## 6. Single Mode

- Matches the original: mode and speed selection, countdown, scoring, levels and music tracks, the
  remaining lines of 40 lines, Ultra's countdown and last-ten-seconds effect, flying score popups,
  Single Mode's own tip pages and GAME TIP panel, records and results (texts, dates, rank and
  percentage), the report's fields, effects and sounds. Ultra's gate of 500 games (or a PC room or
  T10006) is checked by the client; the server does not enforce it.

## 7. Under the hood

- Check Firefox 115, Safari 18.4 and a weak computer.
- Tests: `rules.js` and `play.js` run in Node without a page; two pages can play each other in
  Playwright and compare their fields.
- `convert.py` leaves out the two particle effects (`.hef`). `animation.js` draws the usual blends
  only.
- Compare lock resets after kicks, garbage while a piece falls, T-spin and combo outcomes with the
  same inputs and fields in both clients. Check animation triggers and start offsets separately
  from the frame durations in the `.hsv` files.
- A lost connection ends in the sign-in; the original's messages for it are not shown.
