// A field on the screen: its blocks, the piece that falls, and what flashes over them.

import { Effects } from "./animation.ts";
import { createBoardLayer, type BoardLayer } from "./board-layer.ts";
import { COLUMNS, HAPPY_CELL, HAPPY_FACE, NOTHING, ROWS, cellsOf } from "./rules.ts";

const GHOST = 0x37 / 0xFF;                  // how much one sees of it
const UNPAINTED = 0x43;                     // a cell of Painting's picture still to fill
const MISPLACED = 0x42;                     // a block that has landed outside the picture
const OUTSIDE = 0x44;                       // the ghost outside the picture
export const GREY = 0x2F;                   // the blocks of one who is out
const MARGIN = 40;                          // the effects go a little over the field's edge
const MESSAGES = {                          // which part of an animation belongs to which kind
    2: 0, 3: 1, 4: 5, 5: 2, 6: 3, 7: 4, 8: 6, 9: 7, 10: 8, 11: 9, 12: 9, 13: 2, 14: 6,
};

export class Board {
    screen: any;
    group: string;
    large: boolean;
    target: number[] | null;
    painting: boolean;
    items: Record<string, any>;
    tens: any;
    size: number;
    settled: BoardLayer;
    falling?: BoardLayer;
    lastField: any;
    happyImage: HTMLImageElement | null;
    effects: Effects;
    /** In a group of the room's screen; the player's own is the large one. */
    constructor(screen, group, large) {
        const find = (name) => screen.find(group, name);
        this.screen = screen;
        this.group = group;
        this.large = large;
        this.target = null;
        this.painting = false;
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
            if (element === this.items.back.element) continue;   // keep its XML visibility
            element.hidden = type !== "Group";
        }
        this.settled = this.layer(large);
        this.falling = large && this.layer(false);
        this.lastField = null;
        this.happyImage = this.loadHappy();
        const { size } = this;
        this.effects = new Effects(this.items.effects.element, -MARGIN, -MARGIN - 9 * size,
                                   COLUMNS * size + 2 * MARGIN, (ROWS + 9) * size + 2 * MARGIN);
    }

    /** The visible 10x20 field; hidden rows are clipped above it. */
    layer(webgl = false): BoardLayer {
        const { size } = this;
        const layer = createBoardLayer(COLUMNS * size, ROWS * size, size, webgl);
        layer.canvas.style.top = "0px";
        this.items.blocks.element.append(layer.canvas);
        this.items.blocks.element.hidden = false;
        return layer;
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

    /** Painting's picture: seen whole before a game, and a place to fill in one. */
    setTarget(cells, painting = false) {
        this.target = cells?.length ? Array.from(cells) : null;
        this.painting = painting;
    }

    /** CTetMatrix_Shadow::m_570870: a landed block takes the colour of the picture under it. */
    shown(cell: number, column: number, row: number): number {
        if (!this.target) return cell;
        const picture = this.target[row * COLUMNS + column];
        if (!this.painting) return picture;
        if (cell) return picture || MISPLACED;
        return picture && UNPAINTED;
    }

    /** CTetSceneManager_Shadow::vf14: the ghost is crossed out where the picture has nothing. */
    ghost(cell: number, column: number, row: number): number {
        const inField = row >= 0 && row < ROWS && column >= 0 && column < COLUMNS;
        const astray = this.target && inField && !this.target[row * COLUMNS + column];
        return astray ? OUTSIDE : cell;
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

    private paint(layer: BoardLayer, cell: number, column: number, row: number) {
        const { size } = this;
        if (cell === HAPPY_FACE) {
            this.face(layer, column, row);
            return;
        }
        layer.drawCell(cell === HAPPY_CELL ? 3 : cell, size, column * size, row * size);
    }

    draw(field) {
        this.lastField = field;
        const layer = this.settled;
        layer.clear();
        for (let row = 0; row < ROWS; row++) {
            for (let column = 0; column < COLUMNS; column++) {
                const cell = this.shown(field.at(column, row), column, row);
                if (cell) this.paint(layer, cell, column, row);
            }
        }
    }

    /** The animated face of the Happy Cube, over one of its blocks. */
    face(layer: BoardLayer, column: number, row: number) {
        const image = this.happyImage;
        if (!image?.complete || !image.naturalWidth) {
            layer.drawCell(3, this.size, column * this.size, row * this.size);
            return;
        }
        const { size } = this;
        layer.drawImage(image, column * size + (size - image.naturalWidth) / 2,
                        row * size + (size - image.naturalHeight) / 2);
    }

    /** The piece, and its ghost in the row where it would land. */
    drawPiece(piece, landing) {
        const layer = this.falling;
        if (!layer) return;
        layer.clear();
        if (!piece) return;
        const cells = [...cellsOf(piece.box)];
        layer.alpha = GHOST;
        if (landing !== undefined && landing !== piece.top) for (const [x, y, cell] of cells) {
            const column = piece.left + x, row = landing + y;
            this.paint(layer, this.ghost(cell, column, row), column, row);
        }
        layer.alpha = 1;
        let face = null;
        for (const [x, y, cell] of cells) {
            const column = piece.left + x, row = piece.top + y;
            this.paint(layer, cell, column, row);
            if (piece.happy && !face || piece.happy && (column > face.column ||
                    (column === face.column && row < face.row))) {
                face = { column, row };
            }
        }
        if (piece.happy && face) this.face(layer, face.column, face.row);
    }

    showLanded({ box, left, top }, hardDrop) {
        const { size, items, effects } = this, lowest: Record<number, number> = {};
        for (const [x, y] of cellsOf(box)) {
            if (top + y < 0) continue;
            effects.add(items.landed.animation, 0, (left + x) * size, (top + y) * size);
            lowest[left + x] = Math.max(lowest[left + x] ?? 0, top + y);
        }
        // 0x581c60 starts the drop trails, and the hard-drop sound, from the key's flag.
        if (hardDrop) for (const [column, row] of Object.entries(lowest)) {
            effects.add(items.dropped.animation, 0, Number(column) * size + 18, row * size - 218);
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
