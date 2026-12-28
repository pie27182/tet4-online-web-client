# Native UI

The XML owns position, size, grouping and visibility. Game code still uses those original object
names. A skin changes only the drawing. A label is a real text node. The same element handles all
pointer states, so highlighting a button never downloads another image or changes its hit box.

## Replace one family

1. Find the object by name in the desktop XML under `Tet4/Tet4Channel/xml` or `Tet4/xml`.
   Inspect its file at actual size. A button has four columns in the order idle, disabled, hover,
   pressed. A radio or check box adds the four checked states. A tile uses the XML split.
2. In `skins/<family>.txt`, put the lowercase filename, CSS classes joined with dots and an optional
   label on one line. For example, `btncreateroom.png lobby-key.make 방만들기`.
   Use a full lowercase path relative to the game directory for ambiguous names. Use a literal
   `\n` for a line break. Keep one stable font, width and baseline across states.
3. Style the family in `site/<family>.css`. Link a new file from `index.html`. Use a plain span for
   the caption and pseudo-elements for the rim, bevel, shadows and marks. Match gradients by sampling
   a vertical strip away from the letters. Check thin edges, the shape of the highlight, the
   direction of the grain and letter spacing at 100% zoom. For a panel with several labels, use
   one class and a template with the same id in `index.html`. See `make-box`.
4. Run `python3 convert.py /path/to/game` after a mapping change. The converter replaces the picture
   reference before it collects the files for the pack. CSS and HTML edits need only a reload.
   Keep the detailed illustrations, emblems and animated effects where a simple shape loses detail.
   Never commit the converted assets or reference screenshots.
5. On a local server, use one Chromium window with a 1024 × 768 viewport, scale 1. Check sign-in,
   first nickname, lobby, room creation, tabs, practice and exit. Exercise hidden and disabled
   controls too. Look for overflow, duplicate labels, clicks blocked by decoration, missing files
   and console errors. Toggle music twice. Reload and verify stored options. Run
   `node --test test/*.mjs` before committing.

The CSS, templates and skin lists have no runtime dependencies. Keep the hot path for falling
pieces in the existing canvas code. Avoid measuring layout or updating a whole screen per frame.
