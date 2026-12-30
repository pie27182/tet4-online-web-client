// The rules of a field, as the original has them: the pieces and how they turn, what fits
// where, full lines, garbage, and what a cleared line sends to the others.

export const [COLUMNS, ROWS, HIDDEN] = [10, 20, 20];        // the hidden rows are above: -20 to -1
export const GARBAGE = 15;
export const HAPPY_CELL = 0x70;             // the four blocks of a Happy Cube piece
export const HAPPY_FACE = 0x71;             // the one block carrying its animated face

// Where a turned piece may go: for each rotation five places [x, y]. The difference between
// those of the old rotation and of the new one is a try, the first that fits is taken.
const USUAL = [
    [[1, 1], [1, 1], [1, 1], [1, 1], [1, 1]],
    [[1, 1], [2, 1], [2, 2], [1, -1], [2, -1]],
    [[1, 1], [1, 1], [1, 1], [1, 1], [1, 1]],
    [[1, 1], [0, 1], [0, 2], [1, -1], [0, -1]],
];
const SQUARE = [[1, 1], [1, 2], [0, 2], [0, 1]].map((place) => Array(5).fill(place));
const LONG = [
    [[1, 1], [0, 1], [3, 1], [0, 1], [3, 1]],
    [[1, 1], [2, 1], [2, 1], [2, 0], [2, 3]],
    [[1, 1], [3, 1], [0, 1], [3, 2], [0, 2]],
    [[1, 1], [1, 1], [1, 1], [1, 3], [1, 0]],
];
const SMALL_3 = [                            // types 8, 9 and 10: the exact table at 0x643550
    [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]],
    [[0, 0], [0, 1], [1, 0], [1, 1], [1, 1]],
    [[0, 0], [-1, 1], [1, 1], [0, 2], [0, 2]],
    [[0, 0], [-1, 0], [0, 1], [-1, 1], [-1, 1]],
];
const SMALL_4 = [
    [[0, 1], [0, 1], [1, 2], [1, 2], [1, 2]],
    [[0, 1], [1, 1], [0, 2], [0, 2], [0, 2]],
    [[0, 1], [1, 2], [0, 1], [0, 1], [0, 1]],
    [[0, 1], [0, 2], [1, 1], [1, 1], [1, 1]],
];
const SMALL_5 = [
    [[1, 1], [2, 1], [0, 1], [1, 1], [1, 1]],
    [[1, 1], [1, 1], [1, 1], [1, 0], [1, 2]],
    [[1, 1], [0, 1], [2, 1], [1, 1], [1, 1]],
    [[1, 1], [1, 1], [1, 1], [1, 2], [1, 0]],
];
// The kicks of the eleven standard/small shapes (0x643550, 40 bytes per type).
const KICKS = [
    USUAL, SQUARE, LONG, USUAL, USUAL, USUAL, USUAL,
    [[[1, 1], [1, 1], [1, 1], [1, 1], [1, 1]],
     [[1, 1], [1, 1], [1, 1], [1, 1], [1, 1]],
     [[1, 1], [1, 1], [1, 1], [1, 1], [1, 1]],
     [[1, 1], [1, 1], [1, 1], [1, 1], [1, 1]]],
    SMALL_3, SMALL_4, SMALL_5,
];

const PIECES = [                            // rows of the box, colour, side of the box
    { name: "T", rows: ["0100", "1110"], colour: 7, side: 3, places: KICKS[0] },
    { name: "O", rows: ["0110", "0110"], colour: 3, side: 3, places: KICKS[1] },
    { name: "I", rows: ["0000", "1111"], colour: 5, side: 4, places: KICKS[2] },
    { name: "L", rows: ["0010", "1110"], colour: 2, side: 3, places: KICKS[3] },
    { name: "J", rows: ["1000", "1110"], colour: 6, side: 3, places: KICKS[4] },
    { name: "Z", rows: ["1100", "0110"], colour: 1, side: 3, places: KICKS[5] },
    { name: "S", rows: ["0110", "1100"], colour: 4, side: 3, places: KICKS[6] },
    // The four small shapes of the original's table at 0x6434a0 (colours 0x643708 + 1);
    // 8 and 9 spawn one column further right, as their offsets at 0x643550 say.
    { name: "1", rows: ["0000", "0100"], colour: 61, side: 3, places: KICKS[7] },
    { name: "2", rows: ["1100", "0000"], colour: 62, side: 2, places: KICKS[8], dx: 1 },
    { name: "3", rows: ["1000", "1100"], colour: 63, side: 2, places: KICKS[9], dx: 1 },
    { name: "4", rows: ["0000", "1110"], colour: 64, side: 3, places: KICKS[10] },
    // The ten tons (0x4e6530): four wide, two high, colour tile 0x31, cannot turn.
    { name: "10t", rows: ["1111", "1111"], colour: 49, side: 4, places: LONG, heavy: true },
];
// The box offsets of each rotation (0x643550/0x643551), used by the hard-drop score:
// landingRow - piece.y + 1 is rows - offsetY + 1 in box-top terms.
export const OFFSET_Y = [
    ...KICKS.map((places) => places.map((rotation) => rotation[0][1])),
    [1, 1, 1, 1],                          // ten tons has no rotation entry
];
export const OFFSET_X = [
    ...KICKS.map((places) => places.map((rotation) => rotation[0][0])),
    [1, 1, 1, 1],
];
export const PIECE_TYPES = PIECES.length;
export const T = 0;
export const O = 1;
export const TON10 = 11;
export const SMALL = [7, 8, 9, 10];
export const SHAPES = PIECES.length;

export class Piece {
    type: number;
    rotation: number;
    offsetX: number;
    offsetY: number;
    rotated: boolean;
    box: number[];
    left: number;
    top: number;
    heavy: boolean;
    happy?: boolean;
    active?: boolean;
    lowest?: number;
    ground?: number;
    delays?: number;
    grounded?: boolean;
    turn?: number;
    lastFailX: number;

    constructor(type: number, box: any = undefined) {
        const { rows, colour, dx = 0, heavy } = PIECES[type];
        this.type = type;
        this.lastFailX = 0;
        this.rotation = 0;
        this.offsetX = OFFSET_X[type]?.[0] ?? 1;
        this.offsetY = OFFSET_Y[type]?.[0] ?? 1;
        this.rotated = false;
        this.box = box ? Array.from(box)
            : [...rows.join("").padEnd(16, "0")].map((cell) => Number(cell) && colour);
        this.left = 3 + dx;                 // where the box is
        this.top = -2 + Number(!rows[1].includes("1"));
        if (heavy) this.heavy = true;
    }

    /** Its box back in the orientation of rotation 0 (as hold stores it, 0x57c1d2). */
    canonicalBox() {
        const { side } = PIECES[this.type], last = side - 1;
        let box = this.box, rotation = this.rotation;
        while (rotation-- > 0) {
            const next = Array(16).fill(0);
            for (let row = 0; row < side; row++) for (let column = 0; column < side; column++) {
                next[4 * row + column] = box[4 * column + last - row];
            }
            box = next;
        }
        return box;
    }

    /** Its box and the five places for it, turned once. */
    *turned(clockwise) {
        const { side, places } = PIECES[this.type], last = side - 1;
        const rotation = (this.rotation + (clockwise ? 1 : 3)) % 4, box = Array(16).fill(0);
        for (let row = 0; row < side; row++) for (let column = 0; column < side; column++) {
            box[4 * row + column] = clockwise ? this.box[4 * (last - column) + row]
                : this.box[4 * column + last - row];
        }
        for (const [number, [x, y]] of places[this.rotation].entries()) {
            const [newX, newY] = places[rotation][number];
            yield {
                rotation, box, left: this.left + x - newX, top: this.top + y - newY, number,
                offsetX: OFFSET_X[this.type]?.[rotation] ?? 1,
                offsetY: OFFSET_Y[this.type]?.[rotation] ?? 1,
            };
        }
    }
}

/** What a box holds: [column, row, cell] of each of its cells. */
export function* cellsOf(box) {
    for (let at = 0; at < 16; at++) if (box[at]) yield [at % 4, at >> 2, box[at]];
}

export class Field {
    cells: Uint8Array;
    /** Cell order of the desktop matrix's list (0x57f0b0 appends at the tail). */
    order: Uint32Array;
    nextOrder: number;

    constructor() {
        const size = COLUMNS * (HIDDEN + ROWS);
        this.cells = new Uint8Array(size);
        this.order = new Uint32Array(size);
        this.nextOrder = 1;
    }

    clear() {
        const size = COLUMNS * (HIDDEN + ROWS);
        this.cells = new Uint8Array(size);
        this.order = new Uint32Array(size);
        this.nextOrder = 1;
    }

    /** 0x57ff50 loads visible rows first, then hidden rows, both row-major. */
    fill(cells, hidden = null) {
        this.clear();
        for (let row = 0; row < ROWS; row++) for (let column = 0; column < COLUMNS; column++) {
            const cell = cells[row * COLUMNS + column];
            if (cell) this.set(column, row, cell);
        }
        if (hidden) for (let row = -HIDDEN; row < 0; row++) for (let column = 0; column < COLUMNS; column++) {
            const cell = hidden[(row + HIDDEN) * COLUMNS + column];
            if (cell) this.set(column, row, cell);
        }
    }

    at(column, row) {
        return this.cells[COLUMNS * (row + HIDDEN) + column];
    }

    set(column, row, cell) {
        const at = COLUMNS * (row + HIDDEN) + column;
        const old = this.cells[at];
        this.cells[at] = cell;
        if (!cell) this.order[at] = 0;
        else if (!old) this.order[at] = this.nextOrder++;
    }

    /** Occupied cells in the matrix list's insertion order. */
    orderedCells() {
        const list = [];
        for (let at = 0; at < this.cells.length; at++) {
            const cell = this.cells[at];
            if (!cell) continue;
            list.push({ column: at % COLUMNS, row: Math.floor(at / COLUMNS) - HIDDEN,
                        cell, order: this.order[at] });
        }
        list.sort((a, b) => a.order - b.order);
        return list;
    }

    isFree(column, row) {
        return column >= 0 && column < COLUMNS && row >= -HIDDEN && row < ROWS
            && !this.at(column, row);
    }

    /** The collision mask of 0x57bf40: 1 for bounds, 2 for an occupied cell. */
    collision({ box, left, top }) {
        let mask = 0;
        for (const [x, y] of cellsOf(box)) {
            const column = left + x, row = top + y;
            if (column < 0 || column >= COLUMNS || row < -HIDDEN || row >= ROWS) mask |= 1;
            else if (this.at(column, row)) mask |= 2;
        }
        return mask;
    }

    fits(piece) {
        return this.collision(piece) === 0;
    }

    /** 0x5804f0 puts every cell that fits, hidden rows included (normal lock, remote put). */
    put({ box, left, top }) {
        for (const [x, y, cell] of cellsOf(box)) {
            if (this.isFree(left + x, top + y)) this.set(left + x, top + y, cell);
        }
    }

    /** 0x57f2b0 puts only the visible part (rows 0..19) where cells are free. */
    putVisible({ box, left, top }) {
        for (const [x, y, cell] of cellsOf(box)) {
            const row = top + y;
            if (row >= 0 && this.isFree(left + x, row)) this.set(left + x, row, cell);
        }
    }

    /** The row where a piece would land. */
    landing(piece) {
        let { box, left, top } = piece;
        while (this.fits({ box, left, top: top + 1 })) top++;
        return top;
    }

    fullRows() {
        const rows = [];
        for (let row = -HIDDEN; row < ROWS; row++) {
            const at = COLUMNS * (row + HIDDEN);
            if (this.cells.subarray(at, at + COLUMNS).every(Boolean)) rows.push(row);
        }
        return rows;
    }

    /** Takes full rows out; those above come down, list order kept. */
    remove(rows) {
        for (const row of rows) {
            const end = COLUMNS * (row + HIDDEN);
            this.cells.copyWithin(COLUMNS, 0, end);
            this.cells.fill(0, 0, COLUMNS);
            this.order.copyWithin(COLUMNS, 0, end);
            this.order.fill(0, 0, COLUMNS);
        }
    }

    /** One more row of garbage from below. False if cells had to go out at the top. */
    rise(hole) {
        const row = Array.from({ length: COLUMNS }, (_, column) => column === hole ? 0 : GARBAGE);
        return this.riseRow(row);
    }

    /** One more row of one's own cells from below (Survival's pattern lines). */
    riseRow(cells) {
        const lost = this.cells.subarray(0, COLUMNS).some(Boolean);
        this.cells.copyWithin(0, COLUMNS);
        this.order.copyWithin(0, COLUMNS);
        const base = COLUMNS * (HIDDEN + ROWS - 1);
        for (let column = 0; column < COLUMNS; column++) {
            const cell = cells[column] ?? 0;
            this.cells[base + column] = cell;
            this.order[base + column] = cell ? this.nextOrder++ : 0;
        }
        return !lost;
    }

    /** A T that was turned into its place: 2, or 1 if it did not need much for it, or 0. */
    spin({ type, left, top, rotation, turn, rotated }) {
        if (type !== T || !turn || !rotated) return 0;
        const corners = [[0, 0], [2, 0], [0, 2], [2, 2]];
        if (corners.filter(([x, y]) => !this.isFree(left + x, top + y)).length < 3) return 0;
        return (turn === 2 || turn === 3) && rotation !== 2 ? 1 : 2;
    }
}

// ---- What cleared lines are, and what they send

export const NOTHING = 15;
const [SPIN, TETRIS, LONE] = [2, 3, [11, 12]];

/** The number of what was cleared: 0 to 3 lines, 4 a tetris after another, 5 to 10 with a T
 *  turned in (again after another from 8 on), 11 and 12 the same without lines, 13 and 14 the
 *  small one. `again`: the last ones were such, too. */
export function kindOf(lines, spin, again) {
    if (!lines) return spin ? LONE[SPIN - spin] : NOTHING;
    if (spin && spin < SPIN && lines === 1) return again ? 14 : 13;
    if (spin) return lines + (again ? 7 : 4);
    return lines - 1 + (lines === TETRIS + 1 && again ? 1 : 0);
}

const SENT = [                              // by that number, for 2, 3 and more players
    [0, 1, 2, 4, 5, 2, 4, 6, 3, 5, 7, 0, 0, 2, 3],
    [0, 1, 2, 3, 4, 2, 3, 4, 3, 4, 5, 0, 0, 2, 3],
    [0, 0, 1, 2, 3, 1, 2, 3, 2, 3, 4, 0, 0, 1, 2],
];
const COMBO = [                             // by the number of pieces that cleared, one by one
    [0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4],
    [0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 3],
    [0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 2],
    [0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1],
];
const of = (table, players) => players < 2 || players > 6 ? null
    : table[Math.min(players - 2, table.length - 1)];

// The original multiplies by these float32 constants in x87 and truncates towards zero
// (0x4e2110, 0x4e22e0, constants 0x5f14b8..0x5f14cc, truncation 0x5b1850).
const FACTORS = [1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6].map(Math.fround);

/** From a minute on more is sent, every quarter of a minute. */
function more(lines, seconds) {
    const band = seconds < 60 ? 0 : Math.min(1 + Math.floor((seconds - 60) / 15), FACTORS.length - 1);
    return Math.trunc(lines * FACTORS[band]);
}

export const sent = (kind, players, seconds) => {
    const row = of(SENT, players);
    return row ? more(row[kind] ?? 0, seconds) : 0;
};
export const sentByCombo = (count, players, seconds) => {
    const row = of(COMBO, players);
    return row ? more(row[Math.min(Math.max(count, 0), 10)], seconds) : 0;
};

/** How many holds a room allows: 5, plus 6, super 7 (0x591b40, 0x591bd0); an item lifts it. */
export const holdLimit = (rules, unlimited) =>
    unlimited ? 0xFFFFFFFF : rules?.[5] === "S" ? 7 : rules?.[5] === "P" ? 6 : 5;

// ---- Falling

export const MOST_LEVEL = 14;
export const levelOf = (lines) => Math.min(Math.floor(lines / 10), MOST_LEVEL);

/** Milliseconds for a row. Tet4 0x4c0880 stores seconds as a float before converting. */
export const fallTime = (level) => Math.trunc(Math.fround((0.8 - 0.007 * level) ** level) * 1000);

// ---- Items that change the level (0x4c0790)

/** The effective gravity level while speedup (fast) and slow are active. */
export function itemLevel(level, fast = false, slow = false) {
    if (level < 0) level = 0;
    if (fast) level += Math.max(2, 5 - Math.floor(level / 2));
    if (slow) level -= level < 4 ? 1 : 3;
    return Math.min(level, MOST_LEVEL);
}
