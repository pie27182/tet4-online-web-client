# tet4-online-web-client

A browser client for [tet4-server](https://github.com/pie27182/tet4-server) and the 2012 game
(`Tet4.exe` 1.3.4). Open the page, sign in and play in the same rooms and by the same
messages as the players with the Windows client. Plain JavaScript, no framework, no build step.

## What works

| | |
|---|---|
| Sign-in | English sign-in, registration and first nickname, automatic choice of an arena |
| Language | Korean, or English with the button beside the sound |
| Lobby | rooms, sorting, quick join and its options, players, chat, making rooms, passwords, lobby music |
| Rooms | up to six players, maps, teams, chat, watching, practice between games and after elimination |
| Controls | your own keys, DAS, ARR and SDF as in the desktop launcher; numpad A, B and C, reversed rotation, hold and ghost. Settings persist in this browser |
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

Convert locally and deploy only `site/`. The converter leaves the original game intact, keeps its
original artwork, and omits obsolete service notices. Replace old deployments with a fresh
conversion so stale images are not served.

1. Convert the game's files, once, and again after an update that changes `convert.py`, `site/words.js` or `site/look/`:

   ```bash
   python3 -m pip install pillow
   python3 convert.py /path/to/the/game
   ```

2. Start the server with them, and open `http://localhost:8080`:

   ```bash
   cd /path/to/tet4-server
   python3 -m tet4server --db tet4.db --web /path/to/tet4-online-web-client/site
   ```

The server gives out the page and accepts WebSockets for every channel at this one address.

The game's files belong to their owners. Whether you may offer them on a public site is for you to
settle.

## Files

| File | What it does |
|---|---|
| `convert.py` | the game's screens, pictures, animations, sounds, maps and texts → `site/game` |
| `site/look/`, `words.js`, `draw.js` | what the page draws in place of pictures, see [look/README.md](look/README.md) |
| `site/main.js` | sign-in, and the way into the lobby |
| `site/lobby.js`, `dialogs.js`, `grades.js` | the lobby and its windows |
| `site/room.js`, `maps.js`, `board.js`, `watch.js` | rooms, choosing maps, fields and watching games |
| `site/play.js`, `rules.js`, `keys.js` | the player's own game; the rules and tables; the keys |
| `site/net.js`, `codec.js` | the connection; the messages as bytes |
| `site/screen.js`, `controls.js`, `animation.js` | the game's own layouts as elements of the page |
| `site/sound.js`, `options.js`, `ticks.js` | sounds and music; what the player chose; the clock of a game |

How to work on it: [CONTRIBUTING.md](CONTRIBUTING.md). The fonts are [Mona S and NeoDunggeunmo](site/fonts/LICENSE.txt).
