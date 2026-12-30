# Contributing

## The parity rule comes first

The goal of this project is exact **1:1 gameplay parity with the original desktop
`Tet4.exe` 1.3.4**. The web client must reproduce the desktop game's physics, mechanics,
timing, rules, scoring, items, modes, multiplayer simulation and results — not a modernized
or rebalanced Tetris, and not what Guideline/SRS says. If Tet4 has a quirk or bug that
affects gameplay, match it; do not "improve" it. The desktop client and its assets are never
modified to make parity easier, and contributors must not add features, options or
behavior changes on their own. Read [PARITY.md](PARITY.md) before changing anything that
can affect gameplay.

## Where the facts come from

This client does what the original one does. Before you write how something behaves, look it up, in this
order:

1. **The decompiled client.** Times, tables, places on the screen, which message is sent when.
2. **The game's own files.** Use the XML layout, the original text tables and the pictures as
   references. Draw controls in the browser and keep captions as text. See [look/README.md](look/README.md).
3. **The running client**, with [tet4-server](https://github.com/pie27182/tet4-server) at
   `--log-level DEBUG`: the log shows every message with its fields.

If you cannot find it, leave it out and say so. Do not guess: a wrong message spoils the game of
everyone in the room.

The messages are described in tet4-server, in `tet4server/client/messages.txt` and `docs/PROTOCOL.md`.
This client loads that same file, so there is no second list to keep.

## How the code is written

- Plain TypeScript modules bundled by Vite. No UI framework and no runtime dependencies; Canvas 2D,
  a WebGL2 board fast path, Web Audio, and a Web Worker clock are the only browser APIs used beyond the DOM.
- What one sees is ordinary HTML: words and numbers are text, buttons are `<button>`, looks are CSS. All of it can be
  changed in the browser's inspector. Only the fields with falling blocks are canvases, for speed.
- Nothing is drawn while nothing changes, and a key reaches the field in the same frame. Measure with the processor
  slowed down six times: a game has to stay at 60 frames a second.
- One file, one subject. Short functions with names that say what they do.
- Comments say why, or what one cannot see in the code. Numbers from the original have names.
- Screens are elements of the page; only fields and animations are drawn on canvases, and only when
  something has changed. Weak computers have to keep up.
- Everything in the repository is in English. The game's texts stay as they are.

## Before a pull request

Run `npm install` once, then `npm test` for the game checks (`node --test test/*.mjs`) and
`npm run check` for type checking, tests and the production build.

1. For artwork, use `look/measure.py` and `look/check.mjs`, then click through the screen in one
   Chromium window. For timing, test the same keys and field with a fixed clock in Node. Check the
   actual browser events in Chromium with the CPU slowed six times. Use two test accounts for
   multiplayer changes.
2. If messages have changed, play it beside the original client, too, and compare both screens: fields,
   garbage, results.
3. Say in the pull request what you have checked, and where the facts are from.

Never commit the game's files or anything made of them (`public/game/` is ignored), decompiled code,
recordings, passwords or session tickets.
