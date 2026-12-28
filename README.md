# tet4-online-web-client

A browser client for [tet4-server](https://github.com/pie27182/tet4-server), the server of the 2012
Hangame Tetris (`Tet4.exe` 1.3.4). Open the page, sign in, play: in the same rooms and by the same
messages as the players with the Windows client. Plain JavaScript, no framework, no build step.

## What works

| | |
|---|---|
| Sign-in | English sign-in, registration and first nickname, automatic choice of an arena |
| Lobby | rooms, sorting, quick join and its options, players, chat, making rooms, passwords |
| Rooms | up to six players, maps, teams, chat, watching, practice between games and after elimination |
| Games | the mode without items (노템전), with hold, ghost, garbage, combos, T-spins and results |

Not yet: items, race, survival, painting, the shop, My Items, profiles, friends, invitations,
most options, Single Mode. The buttons for them do nothing, and the client stays out of rooms of the
other modes. [TODO.md](TODO.md) says how to do each of these.

Checked in Chromium, also in one room with the Windows client. Not checked yet: Firefox and Safari. The
page needs Chrome or Edge 109, Firefox 115 or Safari 18.4.

## Host it

Run the converter again when updating from a version without the sign-in pictures.

For a public page on **HTTPS port 443**, follow [Deploy the web client](DEPLOY.md).
Players open a link such as `https://play.example.org`. All channels use that same address.
The steps below run a private copy on one computer.

The pictures, sounds and texts come from the game itself, and they are not in this repository. You need
a folder with the original client, and Python 3.10 or later.

1. Convert the game's files, once (it takes a few seconds):

   ```bash
   python3 -m pip install pillow
   python3 convert.py /path/to/the/game
   ```

2. With the two repositories next to each other, start the server in its own terminal.

   ```bash
   cd ../tet4-server
   python3 -m tet4server --db tet4.db
   ```

3. In the web client's folder, start the local page and open `http://127.0.0.1:3000`.

   ```bash
   python3 -m pip install aiohttp
   python3 serve.py
   ```

   This uses the server's own Python modules and listens on loopback only. If you run
   several channels, pass the same `--channels` count to both commands.

For versions of tet4-server with built-in web support, steps 2 and 3 can be replaced by
one command in the server's folder. Open `http://localhost:8080`.

```bash
python3 -m tet4server --web /path/to/tet4-online-web-client/site
```

The game's files belong to their owners. Whether you may offer them on a public site is for you to
settle.

## Files

| File | What it does |
|---|---|
| `convert.py` | the game's screens, pictures, animations, sounds, maps and texts → `site/game` |
| `site/main.js` | sign-in, and the way into the lobby |
| `site/lobby.js`, `dialogs.js`, `grades.js` | the lobby and its windows |
| `site/room.js`, `board.js`, `watch.js` | rooms, drawing the fields and watching games |
| `site/play.js`, `rules.js`, `keys.js` | the player's own game; the rules and tables; the keys |
| `site/net.js`, `codec.js` | the connection; the messages as bytes |
| `site/screen.js`, `controls.js`, `animation.js` | the game's own layouts as elements of the page |
| `site/sound.js`, `options.js`, `ticks.js` | sounds and music; what the player chose; the clock of a game |

How to work on it: [CONTRIBUTING.md](CONTRIBUTING.md). The fonts are [Galmuri](site/fonts/LICENSE.txt).
