# tet4-online-web-client

A browser client for [tet4-server](https://github.com/pie27182/tet4-server) and the 2012 game
(`Tet4.exe` 1.3.4). Open the page, sign in and play in the same rooms and by the same
messages as the players with the Windows client. The project's goal is exact **1:1 gameplay
parity with the desktop client** — identical physics, mechanics, timing, rules, scoring,
items, modes, multiplayer behavior and results, with no advantage for either side. See
[PARITY.md](PARITY.md) for the parity policy every contributor must follow. Plain TypeScript
modules built by Vite, with no framework and no runtime dependencies; fields use Canvas 2D
with a WebGL2 fast path, sound uses Web Audio, and game timing runs in a Web Worker.

## What works

| | |
|---|---|
| Sign-in | English sign-in, registration and first nickname, automatic choice of an arena |
| Language | The sign-in and settings windows are in English; the game is Korean by default like the desktop client, or English from the settings window |
| Lobby | rooms, sorting, quick join and its options, players, chat, making rooms, passwords, lobby music |
| Rooms | up to six players, maps, teams, chat, watching, practice between games and after elimination |
| Controls | your own keys, DAS, ARR and SDF as in the desktop launcher; numpad A, B and C, reversed rotation, hold and ghost. Settings persist in this browser. On touch devices (or with `?touch=1` to test on a desktop) the whole screen is one multi-touch pad with no on-screen buttons: drag left/right to move, drag down and hold to soft drop (also together with sideways movement), flick down to hard drop, flick up to hold, tap the left/right side to rotate counterclockwise/clockwise; several fingers can drag and rotate at once. Distances scale with the screen and text selection/browser callouts are suppressed during play while buttons remain clickable |
| Settings | music, effects, volume, ghost and reverse rotation from the lobby and the room |
| Games | No Item (노템전), Item, Race, Survival and Painting |
| Social | friends, invitations, whispers and blocking |
| Single Mode | Marathon, 40 lines at a speed of your choice, and Ultra; your five best results and your rank |
| Shop and My Items | shop tabs, buying with TP, gifts, emblems and titles, missions, clubs, Happy Cubes, profile and nickname change |

See [TODO.md](TODO.md) for missing features and scenarios that still need comparison with
the desktop client.

Checked in Chromium, also in one room with the Windows client. Not checked yet: Firefox and Safari. The
page needs Chrome or Edge 109, Firefox 115 or Safari 18.4.

## Host it

For a public link like `https://play.example.org`, see [Deploy on port 443](DEPLOY.md).
The following steps run a local copy. Check `python3 -m tet4server --help` in the server
folder for `--web`. If it is missing, use the [server revision with browser support](DEPLOY.md#server).

The layout, sounds and game data come from a local copy of the desktop client and Python 3.10 or
later. In Korean the exact original bitmaps are shown for static artwork and controls (pixel-for-pixel
and fastest); dynamic text, fields, inputs and lists remain native HTML/Canvas. In English, captioned
pictures are redrawn as HTML/CSS with live text so they can be translated.

Convert and build locally, then deploy only `dist/`. The converter leaves the original game
intact, keeps its original artwork, and omits obsolete service notices. Replace old deployments
with a fresh build so stale images are not served.

1. Install the build tools and convert the game's files, once, and again after an update that
   changes `convert.py`, `src/words.ts` or `public/look/`:

   ```bash
   npm install
   python3 -m pip install pillow
   python3 convert.py /path/to/the/game
   ```

   Conversion writes the generated `public/game/` assets; they are not committed.

2. Build the client:

   ```bash
   npm run build
   ```

   For live development use `npm run dev` and open the printed Vite URL.

3. Start the server with the built client, and open `http://localhost:8080`:

   ```bash
   cd /path/to/tet4-server
   python3 -m tet4server --db tet4.db --web /path/to/tet4-online-web-client/dist
   ```

The server gives out the page and accepts WebSockets for every channel at this one address.
Checks: `npm test` (game rules and protocol logic in Node), `npm run typecheck`, and
`npm run check` for all three plus a production build.

The game's files belong to their owners. Whether you may offer them on a public site is for you to
settle.

## Files

| File | What it does |
|---|---|
| `convert.py` | the game's screens, pictures, animations, effects, sounds, maps and texts → `public/game` |
| `src/` | TypeScript source; `src/main.ts` is the entry point |
| `public/look/`, `src/words.ts`, `src/draw.ts` | what the page draws in place of pictures, see [look/README.md](look/README.md) |
| `src/main.ts` | sign-in, and the way into the lobby |
| `src/lobby.ts`, `dialogs.ts`, `grades.ts` | the lobby and its windows |
| `src/room.ts`, `maps.ts`, `board.ts`, `board-layer.ts`, `watch.ts`, `watched.ts` | rooms, choosing maps, Canvas 2D/WebGL2 fields, watching games and showing one's own field to desktop players who watch |
| `src/play.ts`, `rules.ts`, `keys.ts`, `items.ts`, `modes.ts` | the player's own game; rules and tables; keys and item/mode logic |
| `src/gesture.ts`, `touch.ts`, `touch.css` | phone playfield gesture recognition and touch overlay controls |
| `src/net.ts`, `codec.ts` | the connection; the messages as bytes |
| `src/screen.ts`, `controls.ts`, `animation.ts`, `hef.ts` | the game's layouts as DOM elements and Canvas 2D/WebGL animations, including `.hef` particle effects |
| `src/sound.ts`, `options.ts`, `ticks.ts` | Web Audio effects and streaming music; saved options; the Web Worker game clock |

How to work on it: [CONTRIBUTING.md](CONTRIBUTING.md); the gameplay parity policy is in
[PARITY.md](PARITY.md). The fonts are [Mona S and NeoDunggeunmo](public/fonts/LICENSE.txt).
