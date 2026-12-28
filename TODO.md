# What is missing, and how to do it

What works is in the [README](README.md#what-works). This list is in the order that makes sense. The
facts were read in the decompiled client (`Tet4.exe` 1.3.4) unless a line says "not read yet": look
those up first. Message names are those of tet4-server's `messages.txt`; fields without a name are `_1`,
`_2` ... by their place.

## 1. Loose ends of rooms and the ordinary game

- **Out of the game while others play:** the original lets you practise then. `drawButtons` and
  `practise` in `room.js` allow it only between games.
- **A new grade:** the level-up picture over the result board, sound `TE_BG_RatingLevelUp`; `TE_BG_lose2`
  for a lower one. The bonus digits and the bar of the board are empty, too.
- **Games that do not count:** `Room_OrderTypeAbnormalEndTetris` from the host, `void` in the report,
  text 5716.
- **Happy Cube:** with a new bag, by chance, the O of that bag is the cube; two lines at once with it →
  `Room_GaeaGameValueSvcKorToS` "HappyCubeEvent".
- **Music:** `TE_BG` "hurryup" while the alarm of the own field is on (`Board.warn`). Which track the
  original picks for a game: not read yet.
- **Places during a game:** `Room_OrderTypeRankOfMeTetris`.
- **Keys tab:** numpad A is what `keys.js` has. B: 5 turns clockwise, 8 drops. C: 1–6 are the items, 7
  and 9 turn. What the box for the reversed turn changes: not read yet.
- **Maps tab:** a list of the maps, with their kind (`kind`: 1 신규, 2 추천, 3 인기) and level. So far only
  the arrows choose. When the tips change by themselves: not read yet.

## 2. Games with items (아이템전)

- A cleared line can hold an item: a cell from 0x10 is item number + 0x10. Which one comes depends on
  the lines of the clear: 1–2, 3–5, 6–8, 9–10 or more, with weights for each item (0x642580, 11 numbers
  an item) and a chance of 30, 50, 75, 80 or 100 of 100.
- Numbers and times (ms): 0 플러스 1 row, 1 플러스2 2 rows, 2 폭탄, 3 스피드업 10000, 4 다크 3600, 5 아이템삭제,
  6 트위스트, 7 체인지, 8 리버스 4000, 9 블라인드 6 pieces, 10 마이너스 1, 11 마이너스2 2, 12 거울 3000, 13 커트 top
  4 rows, 14 10톤, 15 드롭, 16 파워, 17 클리어, 18 슬로우 10000, 19 방패 3000, 20 디스펠, 21 증폭 5000,
  22 트리플 3000. 증폭 makes the effect stronger: 2 and 4 rows, 5400 ms and so on.
- Keys: 1–6 or Q W E A S D use the item on a player, ~ or V on anyone, T or R drops it, Tab changes the
  order.
- Messages, all relayed: `ItemGet`, `ItemUse`, `ItemApply`, `ItemReflect`, `ItemRemove`, `ItemStole`,
  `ItemStolen`, `Ton10`, `CheckBomb`, `SwitchMatrix`, `SwitchResult`.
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

## 4. Watching (관전 모드)

- `Room_OrderTypeSetSpeedLevelTetris`; what each `kind` means is in `messages.txt`. The button repeats
  its request every 3 seconds until it is acknowledged.
- Who watches gets the fields by `Room_OrderTypeBasicDataTetris` from each player.

## 5. The lobby

- Changing the arena, the profile (내정보), the nickname, missions, emblems and titles.
- Friends, whispers and blocking: a line to the account port, `/10455`, with
  `{"op": "friends", "name": ..., "ticket": ...}`; see `tools/friends.py` of tet4-server.
- Invitations: `Channel_InviteGameToMemberToS` and its answers, 15 seconds; menus on a player's name.
- The line of an operator's notice runs 1 pixel every 16 ms.
- Options: the same `options.js` as in a room; the sound button.

## 6. Shop and My Items

- The screens are in `shop.pack`. Messages `Shop_*` and `Item_*`; products and prices come from the
  server. The original's goods for real money are not sold.

## 7. Single Mode

- The screens are in `single.pack`. Messages `Room_OrderTypeAutoEnterSingleModeRoomTetris*`,
  `Room_OrderTypeSingleMode*`; the server's part is done and in PROTOCOL.md. `Play` can be used as it
  is; the points of each mode: not read yet.

## 8. Under the hood

- Check Firefox 115, Safari 18.4 and a weak computer.
- Tests: `rules.js` and `play.js` run in Node without a page; two pages can play each other in
  Playwright and compare their fields.
- `convert.py` leaves out the two particle effects (`.hef`). `animation.js` draws the usual blends
  only.
- A lost connection ends in the sign-in; the original's messages for it are not shown.
