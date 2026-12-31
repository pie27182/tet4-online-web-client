# Desktop parity policy

## The goal: one game, two clients

This repository is a browser reimplementation of the original Windows client,
**`Tet4.exe` version 1.3.4**. The goal is exact, 1:1 parity with the desktop client in the
**gameplay** of Tetris: the same physics, mechanics, timing, rules, randomizer, scoring,
items, modes, multiplayer simulation and results. A browser player and a desktop player in
the same room must have the same game, with no advantage, disadvantage or behavioral
difference for either side.

The desktop client is the specification. The web client is not a modern Tetris client, a
rebalanced remake or a cleaned-up interpretation of Tet4. Where Tet4 differs from modern
Guideline/SRS behavior, **Tet4 wins**. Where Tet4 has a quirk, asymmetry, unusual table,
legacy behavior or bug that affects gameplay, the web client must reproduce the same
behavior rather than "fixing" it.

## What counts as gameplay

Parity is required for everything that can change what happens in a game, when it happens,
or what the clients send and store about it, including:

- the game tick/frame order and delta-time handling;
- randomizer/7-bag state and persistence, next-piece queue/lookahead, preview, hold queue,
  Happy Cube rolls and item cells/bombs in queued pieces;
- piece types, shapes, colours, bounding boxes, pivots/rotation centres, spawn location and
  orientation, rotation states and all kick tables;
- gravity/fall speed, G/20G, soft drop and SDF, firm/sonic drop, hard drop, hard-drop
  landing and scoring formula, ghost piece/TLS;
- DAS, ARR, initial DAS burst, repeat timing, soft-drop wake-up, spawn freeze, entry delay
  and held/locked key behavior;
- collision, wall kicks, floor kicks, slides, twists, tucks, overhangs, zangi-moves,
  manual lock, lock delay, lock resets/step resets/caps and grounded state;
- line detection, line-clear order/delay, hidden rows, top out/block out/lock out,
  placement of blocked pieces and post-clear gravity;
- T-Spin/3-corner/Mini/All-Spin detection, kick-index rules, base scoring, soft/hard-drop
  points, levels and goals, combos, Back-to-Back, Perfect Clear/Bravo, attack tables,
  float32 factors and time bands, garbage sending/receiving/blocking and target rules;
- every item: drop weights, rolls, slots, use/apply/get/remove/reflect, targets and triple
  rules, timers, shields/mirrors, bombs, field effects, ten-tons, SwitchMatrix/
  SwitchResult and any interaction with hold, queue, matrix or pieces;
- every mode: No Item, Item, Race, Survival, Painting/Shadow, practice and Single Mode
  (Marathon, 40 Lines, Ultra), including maps/patterns, timers, skips, goals, endings,
  ranks and results;
- multiplayer behavior: wire byte layouts and field meanings, sender/echo filtering,
  event order, remote state updates, late-join/watch snapshots, countdown/start
  synchronization, detection of dead/non-playing senders, void/abnormal-end handling and
  all reported figures/records;
- anything else that affects fairness, determinism or identical play between browser and
  desktop clients.

Browser-only concerns such as DOM layout, Canvas/WebGL rendering, audio playback plumbing,
storage of user settings, localization and input-device adaptation are allowed, but they
must not change the underlying gameplay rules, values, timing, state transitions or wire
semantics. They must not grant a browser player any mechanical advantage.

## Piece randomness

Tet4 1.3.4 starts the local CRT RNG with `_time64` (0x4d0c50). The bundled MSVCR90
`rand` (RVA 0x74f4d) uses a 32-bit multiply by 214013, an addition of 2531011 and the
15-bit result `(state >> 16) & 0x7fff`. Tet4 removes `rand() % remaining` from its
ordered bag (0x4e7840). `?seed=123` supplies a fixed local starting state for comparisons.

| Code | When it advances the local RNG |
|---|---|
| 0x4d0c50 | Seeds from local epoch seconds on application startup |
| 0x57ffe0, 0x56eb50 → 0x57d020 | Clears the bag for the local matrix reset. The CRT state is kept |
| 0x4e29e0 → 0x580bd0 → 0x57fd20 | After the countdown, the first active matrix update fills its empty piece slots |
| 0x57be10, 0x56ea60 → 0x4e7840 | Every bag draw calls `rand` once, including the last entry |
| 0x4c49d0, 0x4c4200 | Game-start Happy Cube eligibility and the conditional roll at bag refill |
| 0x4b90d0 → 0x4b8e40 | Ordinary game music draws once when enabled, even if the first track is fixed |
| 0x4e3650 | A nonzero clear or combo attack draws a hole |
| 0x4c09b0, 0x4e6260 | Item chance, a conditional weighted choice, then a cell choice if the next piece can hold the item |

In an isolated machine-code check, the CRT seed 0 gives the first ten pieces
`3451620153` with game music disabled, or `5426130604` when enabled, even with the
first-track override. The check executes the shipped `srand`, `rand`, bag reset and
music selection instructions with in-memory game option values and a stub for audio
playback. The bag trace follows the verified remove-by-index rule. Other local draws
are held equal in this check.

When all participants support it, a mapless Item or No Item room can use a
[server-confirmed shared seed](https://github.com/pie27182/tet4-server/blob/main/docs/PROTOCOL.md#shared-piece-seed-for-capable-clients).
The shared queue starts with an empty bag each round and draws from a dedicated CRT
stream. Local effects do not advance it. The desktop ignores this extension and
continues playing with its original bag. Mixed rounds use the local randomizer.

## Sources of truth, in order

1. **The desktop executable and decompilation**: `/path/to/Tet4.exe` 1.3.4 and the
   decompiled `Tet4.exe.c`. Functions, tables, constants, offsets and control flow here
   are authoritative. For subtle conditions or decompiler artifacts, verify against the
   original binary's disassembly.
2. **The original game's files**: XML layout/UI data, original text tables, maps and
   assets shipped with the desktop client.
3. **The server protocol schema** (`tet4server/client/messages.txt` and server client
   code) for wire field layout and transport compatibility only. Server field names or
   assumptions are not evidence of desktop client gameplay behavior.

Hard Drop Tetris Wiki terminology (playfield/matrix, active piece, spawn, orientation,
rotation centre/pivot, kick offset, gravity, soft drop/SDF, hard drop, DAS, ARR, entry
delay/ARE, lock delay, lock reset, slide, twist, tuck, T-Spin/Mini, combo, B2B, etc.) is
useful for precise discussion, but it is **vocabulary only**. Never import Guideline or SRS
rules without proving that Tet4 1.3.4 actually has them.

If the binary, decompilation and assets do not establish a behavior, do not invent one.
Leave it out or ask for evidence first. A plausible or convenient behavior is not parity.

## Non-negotiable rules for contributors

- **Do not modify the desktop client, its binary, its assets or the decompilation** to make
  parity easier. The change belongs in this web client.
- **Do not add features, rules, items, scoring tweaks, balance changes, quality-of-life
  changes, extra options or "modern" behavior** just because they seem better or are found
  in other Tetris games. If the desktop does not do it, the web client must not do it in
  gameplay.
- **Do not "fix" a desktop quirk or bug.** If Tet4 has an unusual score, timer, kick,
  ordering, field layout, target rule, timer rounding or arbitrary limit, match it exactly.
- **Do not change existing behavior without evidence.** A refactor or cleanup must preserve
  every observable gameplay result and wire value. Do not silently alter constants, table
  rows, ordering, state transitions, random draw counts or timing.
- **Do not add alternative gameplay behavior** behind a hidden flag, convenience default or
  browser-only path. Practice, touch input, Single Mode and room play must follow the same
  desktop mechanics and values.
- **Do not treat existing tests as proof of parity.** Tests can encode wrong assumptions
  too. Verify the expected value against the binary/decompilation and update tests when the
  evidence shows they are wrong.
- **Do not report unverified behavior as matching.** State exactly what was checked and
  what evidence is still missing.

## What a gameplay change must include

Every gameplay or protocol change should include:

1. **Desktop evidence**: function name/address, offsets/constants/tables or disassembly
   for the desktop rule being matched. Explain any Tet4-specific or surprising behavior.
2. **Minimal reproduction or unit test** pinning the desktop behavior, including edge cases
   when relevant (multiple players, teams, OUT/WAITING states, combo/level/time boundaries,
   bag exhausted, hidden rows, zero/one/overflow values, remote events).
3. **Exact wire/state check** when the change affects messages, result figures, snapshots or
   shared game state, ideally with byte-level/golden assertions.
4. **A parity note** in the pull request explaining what was compared and how, including
   live desktop comparison when the behavior is runtime/animation dependent.
5. **Green checks**: `npm run check` (typecheck, `npm test`, production build).

When a behavior cannot be fully verified from static evidence, compare the running web
client with the original desktop client using the same inputs, fields, tick conditions and
room situation before calling it done.

## Definition of done

For the same initial state, player inputs and timing, the browser client must produce the
same pieces, fields, movement, locks, clears, scores, timers, item effects, mode outcomes,
rankings, results and wire fields as `Tet4.exe` 1.3.4 — including when Tet4's behavior is
unusual. If a change would make web and desktop games differ, it is not ready.
