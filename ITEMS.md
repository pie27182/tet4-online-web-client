# Games with items

Read in the decompiled client (`Tet4.exe` 1.3.4); addresses are given to look things up. No code for it is
written yet. Lines and combos send garbage exactly as in the mode without items.

## Getting items

- 6 slots, 12 with the emblem T20040. One sees only the own items and those of team mates.
- After a clear an item may come (0x4e3650, 0x4e24e0). The group goes by the **combo count**: 1–2 → 0, 3–5 → 1,
  6–8 → 2, 9–10 → 3, more → 4. If `rand % 100 <= [30, 50, 75, 80, 100][group]`, one is drawn by the weights below.
- It goes into a random cell of the first next piece: item number + 0x10 (not if that piece is the Happy Cube).
- When the row with the cell is cleared and a slot is free, it is added at the end: `ItemGet(item, turns)`, sound
  `item_getitem`. `turns` = how often the order was turned since the last item message; receivers turn that
  player's list so often first.

Weights for the groups 0–4, and whom "use on anyone" chooses: kind (bad for the target, or good), rule
alone, rule in teams.

| Item | Weights | Kind | Alone | Teams |
|---|---|---|---|---|
| 0 플러스1 | 30 10 5 0 2 | bad | 1 | 2 |
| 1 플러스2 | 20 15 5 0 3 | bad | 1 | 2 |
| 2 폭탄 | 5 10 5 0 2 | bad | 3 | 3 |
| 3 스피드업 | 5 10 5 0 0 | bad | 3 | 3 |
| 4 다크 | 0 10 5 0 3 | bad | 1 | 2 |
| 5 아이템삭제 | 0 0 5 10 5 | bad | 3 | 3 |
| 6 트위스트 | 0 4 10 10 4 | bad | 3 | 3 |
| 7 체인지 | 0 0 2 5 10 | bad | 1 | 1 |
| 8 리버스 | 0 15 10 0 0 | bad | 1 | 2 |
| 9 블라인드 | 0 10 15 0 0 | bad | 1 | 2 |
| 10 마이너스1 | 25 8 4 0 2 | good | 0 | 2 |
| 11 마이너스2 | 18 16 5 0 3 | good | 0 | 2 |
| 12 거울 | 0 0 3 10 3 | good | 0 | 2 |
| 13 커트 | 0 5 10 0 3 | good | 0 | 2 |
| 14 10톤 | 0 5 10 0 3 | good | 0 | 2 |
| 15 드롭 | 0 0 5 10 3 | good | 0 | 2 |
| 16 파워 | 0 0 2 5 10 | good | 0 | 2 |
| 17 클리어 | 0 0 2 5 10 | good | 0 | 2 |
| 18 슬로우 | 0 5 10 5 4 | good | 0 | 2 |
| 19 방패 | 0 5 10 10 4 | good | 0 | 2 |
| 20 디스펠 | 1 1 1 5 10 | good | 0 | 2 |
| 21 증폭 | 1 1 1 5 10 | good | 0 | 0 |
| 22 트리플 | 1 1 1 5 10 | good | 0 | 0 |

Rules (0x4e4400): 0 oneself; 1 the lowest stack, 2 the highest one, 3 a random one, among the others (bad) or the
own team (good). With no candidate left, rule 3 falls back to the user's own seat; only an empty room returns
no target. Alone and practising: oneself.

## Using them

- Keys (0x4e57e0): 1–6 use the first item on the player of that seat; Q W on the upper two small fields, A S D on
  the lower three, E on oneself; ~ or V on anyone; T or R throws it away, `ItemRemove(turns)`; Tab puts the first
  one at the end. The reverse effect swaps only left and right.
- `ItemUse(seat; _1 target, _2 item, _3 turns, _4 amplified, _5 a further throw of a triple)` (0x4e3bb0, 0x574ec0),
  sound `item_use`. With triple (not items 7, 17, 22) also at all others, or at the target's whole team; the
  chosen one last. In a non-team room a triple aimed at oneself skips the other targets.
- On oneself: `ItemApply(item, amplified)` at once. The target, if it plays (0x576400): with a mirror on, and if it is not
  from the own team, waits 1000 ms, then `ItemReflect(from, item)`, sound `item_reflect`; else sends
  `ItemApply(item, amplified)`. Everyone runs the effect on their copy of that player when `ItemApply` comes.
- Chat lines: "%dP → %dP : %s" with text 5300 + item.

## Effects (0x4e3c43)

The shield stops 0–6, 8 and 9. In brackets: amplified.

| Item | Effect |
|---|---|
| 0, 1 | 1 (2), 2 (4) rows of garbage with a random hole; only the own client sends `LineUp` |
| 2 | a cell of the first next piece becomes a bomb, 0x2e (two cells) |
| 3, 18 | 10000 ms faster, slower: level + max(2, 5 − ⌊l/2⌋), at most 14; level − 3 if above 3, else − 1 (0x4c0790) |
| 4 | dark for 3600 (5400) ms |
| 5 | every second item cell loses its item (twice) |
| 6 | even rows one column to the left, odd rows to the right, wrapping, hidden rows too |
| 7 | the visible fields are exchanged, see below |
| 8 | left and right swapped for 4000 ms |
| 9 | next boxes hidden for the coming pieces: counter 6, less one at each landing, over below 2 |
| 10, 11 | the field 1 (2), 2 (4) rows down |
| 12 | mirror 3000 ms, ends a shield |
| 13 | the top four rows of the stack go |
| 14 | the next piece is the ten tons: four wide, cannot turn, takes everything below it (0x57fab0); message `Ton10` |
| 15 | all visible cells fall in their columns, then full rows go |
| 16 | the field becomes the picture at 0x646a48 (200 bytes, to be read by `convert.py`) |
| 17 | empty field |
| 19 | shield 3000 ms, ends a mirror |
| 20 | ends all effects but the mirror |
| 21 | amplify, 5000 ms |
| 22 | triple, 3000 ms |

If the falling piece does not fit afterwards it is pushed up; if it cannot, the player is out.

- **Change** (0x5753c0, 0x576cb0): the user sends `SwitchMatrix(target; own visible, own hidden, target's visible,
  target's hidden)`, each visible field moved down until its upper 7 rows are free. When it comes back, both
  take the other's visible field, the falling piece is thrown away, and each sends `SwitchResult`.
- **Bombs** (0x5809f0): every 1000 ms the own client counts cells 0x27–0x2e down and sends `CheckBomb`; receivers do the
  same. At 0x27 it goes off: radius 3 + number of other bombs within distance 3. A cell at |dx| + |dy| = d goes if
  d = radius, or if d and radius differ in parity and d is not radius − 1; the rest get colour (d + x + y) % 7 + 1.
- **Hold** keeps the items and bombs in a piece.

## Start and pictures

- Over each field stands the letter of its key (`itemmode_key_…`) until that player's first landing.
- In team games the fields are arranged anew (0x57aec0): players sorted by (team − own team) mod 4, oneself first; the n-th
  goes to place [0, 5, 1, 2, 3, 4][n], or [0, 1, 2, 3, 4, 5][n] when six play and the own team has not two.
- Row of items: tiles item + 0x10 of `mino_main.png` from `item_mino_main`; `hsv_item_create` and `_delete` in the
  slot; `itemicon_L` flies to the target in 1300 ms; `hsv_gauge_*`, `itemmode_backshield`, `itemmode_mirror`,
  `hsv_blind_3600/5400`, `itemmode_close1/2` for the effects.
- Sounds, by item: item_at_plus01, item_at_plus02, tt3ibomb, item_speedup, item_dark, item_delete, item_twist, item_switch,
  item_reverse, item_blind, item_ated_del01, item_ated_del02, item_mirror, item_cut, tt3ton10drop, item_drop,
  item_push, item_clear, item_slow, item_shield, item_dispel, item_amplify, item_triple.
- `BasicData` for one who comes later: `_4` the number of items, `_6` the twelve items (pending tab rotations
  undone), `_5` the destination seat and the final byte (`to` in the server table) the combo count (+0x92c);
  `_2` is the sender's leave-reservation flag.
