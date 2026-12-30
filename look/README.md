# Drawing the interface in the browser

CSS can redraw a picture as native HTML and controls for the English interface. In Korean the
client shows the original bitmap directly: this is pixel-identical to the desktop game and avoids
CSS/SVG paint work on weak PCs. Dynamic text, boards, inputs and lists stay native HTML/Canvas in
both languages.

## The parts

| | |
|---|---|
| `public/look/*.css` | how a picture looks: rules by the name of its file, `btncreateroom.png` → `.btncreateroom` |
| `public/look/lobby.svg` | the lobby's backdrop: gradient, mosaic, slanted lines, curves, panels, shadows |
| `src/words.ts` | every drawn picture, with what is written on it: `[words, x, y, class]`. No entry: shown as a picture |
| `src/draw.ts` | gives an element the class and the words |
| `convert.py` | packs every original bitmap (used directly in Korean and by CSS `var(--picture)` in English) |

## Set up, once

    python3 -m pip install pillow numpy
    npm install --prefix look playwright && npx --prefix look playwright install chromium
    python3 look/index.py /path/to/the/game      # look/orig/*.png and look/index.json, which git ignores

## One picture, from start to end

1. Take a picture that is still shown as it is. Leave logos and figures as pictures.
2. Make `look/work/me/` with an empty `look.css` and a `words.js` of `export const WORDS = {\n};`. Git ignores `look/work`.
3. Measure, draw, compare, fit, as described below, until `check.mjs` says GOOD and it looks right.
4. `node look/add.mjs look/work/me AREA` puts the rules into `public/look/AREA.css` and the entries into
   `src/words.ts`. A class of words that several pictures share needs a name
   that no other area uses. Two pictures with one name: `FOLDER-NAME`, as in `look/index.json`.
5. Rows of a scroll bar: `[data-part="0"]` up, 1 track, 2 thumb, 3 down, with the usual pseudo-classes for the states.
   Digits and other strips whose parts differ by their words: `["0|1|2|3|4|5|6|7|8|9", x, y, class]`, one per part.
   For a gradient in letters that also have a shadow, `span::after { content: attr(data-words); }` lies over them with
   `-webkit-background-clip: text`.
   Letters: two pixel fonts in the only sizes in which they are sharp. `strong` (Mona 12, bold) on buttons and titles,
   `plain` (12) for text, `small` (Mona 10), `big` (NeoDunggeunmo 16) on large buttons. Neighbours have the same size, and
   the middle of a word is where the original's is. Its colour, outline and glow, measured in the original, are in
   `public/look/letters.css`: `--ink`, `--edge`, `--ring`.
   A small sign, a logo or a figure is not drawn: `["", x, y, "piece", width, height]` shows that piece of the original's
   picture, in all states of a button. Pictures without words, or with Latin ones only, have no entry: they are shown whole.
6. `python3 convert.py /path/to/the/game`.
7. `node look/check.mjs site NAME` compares what the site has now. Then look at the screen itself, click it, and
   play a round with two accounts.

## What the page makes of it

    <button class="drawn btnenterblue"><span style="left:21.5px;top:7.5px">입장</span><span class="play" …></span></button>

A picture named `btnenterblue` becomes an element with that class, as large as one cell of the picture. A button has 4 cells side
by side: 0 normal, 1 disabled, 2 under the mouse, 3 pressed; a tab, radio button or check box 8: the same four, then checked.
CSS: no pseudo-class, `:disabled`, `:hover:not(:active)`, `:active`, `.checked`, `.checked:hover:not(:active)` … Write only what
changes in a state. A picture with parts gets `data-part="0"`, `"1"` …: `.iconsuperroomz[data-part="1"]`.
LOOK/base.css has what all have in common; read it first. Words are above all layers. You have for each picture the element itself,
`::before`, `::after` (both `position: absolute` already) and the spans.

## Everything has to look RAISED, as in the game

The game's elements are convex: that is what makes them look good, and what gets lost first. For every picture look for all of these
and keep each one that is there: a light line along the upper edge, a darker one along the lower edge, the gloss with its edge in the
middle, the glow or darkening inside along the border, the soft shadow below and around, the rim; boxes that are sunk in have it the
other way round (dark above, light below). Letters are raised, too: a dark or light edge around them, a shadow to one side, lighter
upper strokes. Every picture is different in form, texture, typeface, gradient, shadow and size: measure each one, do not reuse the
layers of the example or of another picture unless the numbers say that they are the same.

## Tools (run them in LOOK)

    python3 measure.py NAME [CELL[,ROW]] [x0,y0,x1,y1]    a cell in numbers: gradient from top to bottom ready for CSS, sides, corner
    python3 zoom.py OUT.png 4 3 NAME.png:0/4 …     look at originals enlarged (4 times, 3 in a row; :cell/cells; @x0,y0,x1,y1)
    node check.mjs work/X NAME …                          draws and compares: numbers, and work/X/check/NAME.png
    python3 view.py work/X NAME …                         several of these on one sheet work/X/view.png: original | drawn | difference x 6
    node dump.mjs work/X NAME STATE x0,y0,x1,y1           pixels of a piece, the original's and yours

zoom.py takes file names of the game: a name in your list may have had capitals or blanks; small letters are fine.

## Compare complete screens

Capture both clients as PNGs at the same size, with the pointer out of the way. Crop the Wine window
border in advance. Use the same language, mode, map, open tab and button state on both clients.

    python3 look/screen-diff.py wine.png chromium.png look/work/lobby

The mask shows white where any RGB channel differs by more than 24 out of 255. Black means the
difference is at or below that threshold. The RGB image shows the absolute difference in each channel,
brightened four times. The command also prints the percentage of differing pixels and the mean
difference in each channel. Use `--threshold 0` for any pixel change or
`--crop LEFT TOP RIGHT BOTTOM` for a region without live text or animation. Record any differences in
screen state before interpreting the numbers. Keep the captures and their comparisons outside Git.

## How to work

1. `measure.py` for the normal state and look at the picture enlarged. Find the layers the artist used: outer shadow or rim, border,
   face with a gradient, gloss on the upper half, inner light line, inner shadow. Do several pictures in one command.
2. Write the rules with the measured numbers. A gradient needs few stops: only where the colour bends or jumps. Two equal places make
   a hard edge (`#1d9bd6 19px, #1f84b8 19px`). Inner shadow: `box-shadow: inset 0 0 4px #003c7853`. Border and rims: `border`,
   `box-shadow: 0 0 0 1px …, inset 0 0 0 1px …`. See-through colours as #rrggbbaa; layers add up, what lies below shines through.
   A fine repeated pattern: `repeating-linear-gradient` or two gradients with `background-size`. Slanted light: a gradient with an angle.
3. `check.mjs`. Then look.
   Good is: ground mean at most 1.5 and "over 24" at most 0.5 %, shown as GOOD. Up to 2.5 is acceptable if the rest is only corners,
   fine noise or a drawn shape. If not, the structure is wrong: look at the difference picture and the worst rows.
4. Words: read them letter by letter from the enlarged picture; write exactly these (Korean stays Korean; keep blanks between letters
   as in 상 점). Place = upper left corner of the text, about 1–2 px above the letters.
   Words have the same size and place in all states unless the original moves them:
   when pressed they usually go 1 px down: `.NAME:active span { translate: 0 1px; }`. Compare cell 0 and 3.
   Text colour of the states: `.NAME:disabled span { color: … }`.
   A paragraph: one entry per line; words of another colour inside a line are an entry of their own with a class.
5. Signs (arrows, crosses, icons): an entry `["", x, y, "close"]` and a rule for the class. Shape: `clip-path: polygon(…)` or
   `clip-path: path("…")`, or some `linear-gradient`s; see `.play` in base.css: the element is the shadow, `::before` the shape in the
   text's colour. Use the same class for the same shape. Write simple shapes; they must look right at 1x and at 2x.
6. A part that is a real painting (a figure, a glass cube, a medal, a logo, a photo) is NOT redrawn: show just that part of the original
   picture in a box of its size: `background: var(--picture) calc(var(--state) * -145px - 12px) -2px; left: 12px; top: 2px; width: 30px;
   height: 30px;` (145 = width of a cell, 12/2 = place of the part), as a sign or as ::after. If the whole picture is a painting, skip it.

## Style of the CSS: a person will read it

- A comment above each picture or family saying what it is, in English, a few words: `/* 방만들기: make a room */`.
- Pictures with the same ground share one rule: `.btnconfirm, .btncancel { … }`; do not write the same thing twice.
- Only hex colours, px, %, deg. Lower case. No `!important`, no ids, no nested rules, no variables of your own unless they save lines.
- Browsers from Chrome 109 on: no `mask` without `-webkit-mask`, no `color-mix`, no nesting.
- Short: a plain button is 5 to 12 lines with all states. Round numbers where it does not change the result (18.95px -> 19px).
- Remove rules and layers that do nothing.

Be economical: measure and check many pictures per command, do not read big outputs, look at sheets of several pictures instead of
one at a time, and do not go below what "good" asks. At most about 5 rounds a picture; then go on and list it in your report.

## What is left

Draw what holds text or is on the screen all the time. Medals, figures, logos, item pictures, banners and effects stay pictures on purpose.
`node look/sheet.mjs OUT.png NAME/PART ...` shows originals above drawings.

- Remaining controls in the shop and Single Mode.
- Weakest so far: `btnradio`, `gameloading`, `popup_superroom*`; pixel letters narrowed by `scale` are a little soft.
- English words: `src/english.ts`. `src/language.ts` finds their places by itself; if one does not fit, choose a shorter word.

## Theme layers

The layout coordinates come from the client XML. The current theme applies them in four layers.

| Layer | Where to edit |
| --- | --- |
| Wallpaper | Set the lobby, room, Single Mode and shop wallpaper variables in [theme.css](../public/look/theme.css). |
| Panels and controls | Use the shared panel, card, border and button variables. Shop cards and purchase surfaces live in [shop.css](../public/look/shop.css). The board well and piece previews live in [game-panels.css](../public/look/game-panels.css). |
| Artwork | Put custom files under `public/` and set their URLs in the theme. The shop and inventory use their catalog poster unless the theme supplies `--ui-shop-poster` or `--ui-inventory-poster`. |
| Text | Keep static captions in [words.js](../src/words.ts) with translations in [english.js](../src/english.ts). Account data, names and prices remain ordinary text from the client or server. |

A wallpaper fills its screen. The shop poster fits a 327 × 404 px box and keeps its aspect
ratio. Use separate artwork for posters and button faces so language changes can update the
captions. When drawing for the 1024 × 768 game viewport, keep labels out of the wallpaper.

For a custom theme, add these values inside the existing `#game` rule and put your images in
`public/theme/`. URLs here are relative to the location of `theme.css`.

    --ui-lobby-wallpaper: url("../theme/lobby.webp");
    --ui-room-wallpaper: url("../theme/room.webp");
    --ui-shop-wallpaper: url("../theme/shop.webp");
    --ui-shop-poster: url("../theme/poster.webp");
    --ui-button-art: url("../theme/button.webp");
    --ui-accent: #ffd26b;

The shared buttons use the same DOM hit area in each visual state. Keep keyboard focus, checked
states and disabled states distinguishable when adapting the CSS. Rebuilding the packs after a
migration removes the old control artwork. Theme changes themselves take effect on reload.
