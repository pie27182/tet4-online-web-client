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

- **Results:** compare the bonus digits, the rating bar and the timing of the results screen.
- **Maps and tips:** the no-item maps all have level 0. Check the level display in other modes
  and when the tips change by themselves.

## 2. Games with items (아이템전)

- Use [ITEMS.md](ITEMS.md) to compare the timing, targeting and stacked effects in a mixed room.

## 3. Race, survival, painting

- Compare map changes and finish order in Race, the host's starting field and LineUp in Survival,
  and skip counts, timeout and the result in Painting. Use one desktop and one browser player.

## 4. The lobby

- Changing the arena from the lobby.
- Check requests, whispers, blocking and invitations with two accounts, including an expired invite.
- Compare the operator's notice, which moves 1 pixel every 16 ms in the desktop client.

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

- Check Firefox 115, Safari 18.4 and a weak computer (the main board falls back to Canvas 2D when
  WebGL2 is unavailable).
- Tests: `src/rules.ts` and `src/play.ts` run in Node without a page (`npm test`); two pages can
  play each other in Playwright and compare their fields.
- The two `.hef` particle effects are parsed from the converted packs and drawn by `src/hef.ts`;
  the full 11/12/13 blend table is in `src/animation.ts` (RgbSub uses Canvas 2D's difference, the
  closest native operation to the D3D subtract mode).
- Compare lock resets after kicks, garbage while a piece falls, T-spin and combo outcomes with the
  same inputs and fields in both clients. Check animation triggers and start offsets separately
  from the frame durations in the `.hsv` files.
