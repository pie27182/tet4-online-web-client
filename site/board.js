// A field on the screen: its blocks, the piece that falls, and what flashes over them.

import { Effects } from "./animation.js";
import { canvasOf, drawBlock } from "./blocks.js";
import { COLUMNS, HAPPY_CELL, HAPPY_FACE, NOTHING, ROWS, cellsOf } from "./rules.js";

const GHOST = 0x37 / 0xFF;                  // how much one sees of it
const TARGET_ALPHA = 0.34;                  // Painting's picture behind the field
const OUTSIDE = 0x44;                       // a falling block outside the picture
export const GREY = 0x2F;                   // the blocks of one who is out
const MARGIN = 40;                          // the effects go a little over the field's edge
const MESSAGES = {                          // which part of an animation belongs to which kind
    2: 0, 3: 1, 4: 5, 5: 2, 6: 3, 7: 4, 8: 6, 9: 7, 10: 8, 11: 9, 12: 9, 13: 2, 14: 6,
};

export class Board {
    /** In a group of the room's screen; the player's own is the large one. */
    constructor(screen, group, large) {
        const find = (name) => screen.find(group, name);
        this.screen = screen;
        this.group = group;
        this.large = large;
        this.target = this.mask = null;
        this.items = Object.fromEntries(Object.entries({
            back: "field_back", field: "group_field_matrix", blocks: "group_matrix_mino",
            effects: "group_matrix_effect", block: "mino_field", landed: "hsv_fix",
            dropped: "hsv_harddrop", line: "hsv_linedelete", message: "hsv_collapse",
            combo: "hsv_combo", ones: "hsv_combo_number", level: "hsv_levelup",
            levelBack: "hsv_levelup_back", alarm: "ef_alarm", random: "random_map",
        }).map(([key, name]) => [key, find(name)]));
        this.tens = screen.items[large ? "hsv_combo_number_main1" : this.items.ones.name.replace(
            /\d*$/, (number) => Number(number) + 1)];
        this.size = this.items.block.size[0];
        for (const { type, element } of screen.within(screen.items[group])) {
            element.hidden = type !== "Group" && element !== this.items.back.element;
        }
        this.makeWell();
        this.settled = this.layer();
        this.falling = large && this.layer();
        this.lastField = null;
        this.happyImage = this.loadHappy();
        const { size } = this;
        this.effects = new Effects(this.items.effects.element, -MARGIN, -MARGIN - 9 * size,
                                   COLUMNS * size + 2 * MARGIN, (ROWS + 9) * size + 2 * MARGIN);
    }

    makeWell() {
        const { back, blocks } = this.items;
        const well = document.createElement("div");
        well.className = "board-well";
        well.style.setProperty("--cell-size", `${this.size}px`);
        Object.assign(well.style, {
            left: `${blocks.at[0] - back.at[0]}px`,
            top: `${blocks.at[1] - back.at[1]}px`,
            width: `${COLUMNS * this.size}px`,
            height: `${ROWS * this.size}px`,
        });
        back.element.append(well);
    }

    /** A canvas for the rows from -1 on. */
    layer() {
        const { size } = this, canvas = canvasOf(COLUMNS * size, (ROWS + 1) * size);
        canvas.style.top = `${-size}px`;
        this.items.blocks.element.append(canvas);
        this.items.blocks.element.hidden = false;
        return canvas.getContext("2d");
    }

    /** An object of the field's own group by the beginning of its name. */
    item(prefix) {
        return this.screen.find(this.group, prefix);
    }

    prepare() {
        // Decode the short board effects during the countdown, before the first lock.
        for (const name of ["landed", "dropped", "line"]) {
            this.items[name]?.animation?.load().catch(() => {});
        }
    }

    /** Painting's target picture: a mask behind the blocks, not blocks of the field. */
    setTarget(cells) {
        this.target = cells?.length ? Array.from(cells) : null;
        this.mask = this.target ? Uint8Array.from(this.target) : null;
    }

    /** The four blocks of a Happy Cube are drawn from the original's pictures. */
    loadHappy() {
        const pack = this.screen.pack, size = this.size;
        const path = size === 22 ? "tet4/images/happycube/happycubeblock22_ani.hsv/5"
            : size === 16 ? "tet4/images/happycube/happycubeblock_16.png"
            : "tet4/images/happycube/happycubeblock_12.png";
        if (!(path in (pack?.files ?? {}))) return null;
        const image = new Image();
        image.onload = () => { if (this.lastField) this.draw(this.lastField); };
        image.src = pack.address(path);
        return image;
    }

    draw(field) {
        this.lastField = field;
        const context = this.settled, { size } = this;
        context.clearRect(0, 0, COLUMNS * size, (ROWS + 1) * size);
        if (this.target) {
            context.globalAlpha = TARGET_ALPHA;
            for (let row = 0; row < ROWS; row++) for (let column = 0; column < COLUMNS; column++) {
                const cell = this.target[row * COLUMNS + column];
                if (cell) this.block(context, cell, column, row);
            }
            context.globalAlpha = 1;
        }
        for (let row = this.large ? -1 : 0; row < ROWS; row++) {
            for (let column = 0; column < COLUMNS; column++) {
                const cell = field.at(column, row);
                if (cell) this.block(context, cell, column, row);
            }
        }
    }

    /** The animated face of the Happy Cube, over one of its blocks. */
    face(context, column, row) {
        const image = this.happyImage;
        if (!image?.complete || !image.naturalWidth) {
            drawBlock(context, 3, this.size, column * this.size, (row + 1) * this.size);
            return;
        }
        const { size } = this;
        context.drawImage(image, column * size + (size - image.naturalWidth) / 2,
                          (row + 1) * size + (size - image.naturalHeight) / 2);
    }

    block(context, cell, column, row) {
        const { size } = this;
        if (cell === HAPPY_FACE) {
            this.face(context, column, row);
            return;
        }
        drawBlock(context, cell === HAPPY_CELL ? 3 : cell, size, column * size, (row + 1) * size);
    }

    /** The piece, and its ghost in the row where it would land. */
    drawPiece(piece, landing) {
        const context = this.falling, { size } = this;
        context.clearRect(0, 0, COLUMNS * size, (ROWS + 1) * size);
        if (!piece) return;
        const cells = [...cellsOf(piece.box)];
        context.globalAlpha = GHOST;
        if (landing !== undefined && landing !== piece.top) for (const [x, y, cell] of cells) {
            this.block(context, cell, piece.left + x, landing + y);
        }
        context.globalAlpha = 1;
        let face = null;
        for (const [x, y, cell] of cells) {
            const column = piece.left + x, row = piece.top + y;
            const outside = this.mask && row >= 0 && row < ROWS && column >= 0 && column < COLUMNS
                && !this.mask[row * COLUMNS + column];
            this.block(context, outside ? OUTSIDE : cell, column, row);
            if (piece.happy && !face || piece.happy && (column > face.column ||
                    (column === face.column && row < face.row))) {
                if (!outside) face = { column, row };
            }
        }
        if (piece.happy && face) this.face(context, face.column, face.row);
    }

    showLanded({ box, left, top }, rows) {
        const { size, items, effects } = this, lowest = {};
        for (const [x, y] of cellsOf(box)) {
            if (top + y < 0) continue;
            effects.add(items.landed.animation, 0, (left + x) * size, (top + y) * size);
            lowest[left + x] = Math.max(lowest[left + x] ?? 0, top + y);
        }
        if (rows) for (const [column, row] of Object.entries(lowest)) {
            effects.add(items.dropped.animation, 0, column * size + 18, row * size - 218);
        }
    }

    showLines(rows, kind, last) {
        const { items, size, large } = this;
        if (large) for (const row of rows) if (row >= 0) {
            // Tet4 0x41a3a0 starts the flash 100 ms later, from step zero.
            this.effects.add(items.line.animation, 2, 0, (row + 1) * size, 100);
        }
        if (kind === NOTHING || !(kind in MESSAGES)) return;
        if (large) items.message.element.style.top = `${last * size}px`;
        items.message.animation.play(MESSAGES[kind], 1);
    }

    showCombo(count) {
        const { combo, ones } = this.items, shown = Math.min(count, 99);
        combo.animation.play(0, 1);
        if (shown > 9) this.tens.animation.play(Math.floor(shown / 10), 1);
        ones.animation.play(shown % 10, 1);
    }

    showLevel() {
        this.items.level.animation.play(0, 1, { wait: 300 });
        this.items.levelBack?.animation.play(0, 1);
    }

    /** The red light of a field that is nearly full. */
    warn(on) {
        const { alarm } = this.items;
        if (!alarm || on === !alarm.element.hidden) return;
        if (on) alarm.animation.play(0, 0);
        else alarm.animation.stop();
    }
}
