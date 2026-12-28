# Contributing

## Where the facts come from

This client does what the original one does. Before you write how something behaves, look it up, in this
order:

1. **The decompiled client.** Times, tables, places on the screen, which message is sent when.
2. **The game's own files.** Screens, pictures, animations and texts come out of them by `convert.py`;
   do not draw or type them again.
3. **The running client**, with [tet4-server](https://github.com/pie27182/tet4-server) at
   `--log-level DEBUG`: the log shows every message with its fields.

If you cannot find it, leave it out and say so. Do not guess: a wrong message spoils the game of
everyone in the room.

The messages are described in tet4-server, in `tet4server/client/messages.txt` and `docs/PROTOCOL.md`.
This client loads that same file, so there is no second list to keep.

## How the code is written

- Plain JavaScript modules that a browser runs as they are. No packages, no framework, no build step.
- One file, one subject. Short functions with names that say what they do.
- Comments say why, or what one cannot see in the code. Numbers from the original have names.
- Screens are elements of the page; only fields and animations are drawn on canvases, and only when
  something has changed. Weak computers have to keep up.
- Everything in the repository is in English. The game's texts stay as they are.

## Before a pull request

Run `node --test test/*.mjs` with Node 22.12 or newer for the game checks. No install step is needed.

1. Play it in two browser windows with two accounts of your own server.
2. If messages have changed, play it beside the original client, too, and compare both screens: fields,
   garbage, results.
3. Say in the pull request what you have checked, and where the facts are from.

Never commit the game's files or anything made of them (`site/game` is ignored), decompiled code,
recordings, passwords or session tickets.
