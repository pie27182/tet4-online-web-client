// The rules of the game with items (아이템전), read in Tet4.exe 1.3.4:
// the item table (0x642580), rolls (0x4e24e0, 0x4c09b0), choosing a target
// (0x4e4400), the effects on a field and bombs (0x5809f0, 0x57fab0).

import { COLUMNS, HIDDEN, ROWS, Field, itemLevel } from "./rules.ts";
import { gameRandom, randomBelow } from "./random.ts";

export { itemLevel };

export const NO_ITEM = 23;
export const MOST_ITEMS = 12;
export const BASIC_ITEM_SLOTS = 6;
export const EMBLEM_SLOTS = "T20040";
export const ITEM_TEXT = 5300;                  // texts 5300 to 5322 are the item names
export const REFLECT_TEXT = 5226;               // "(반사)"
export const REFLECT_DELAY = 1000;
export const BOMB_DELAY = 1000;

export const ITEM_GARBAGE = 0x0b;               // an item cell without its item (0x57d6c0)
export const ITEM_CELL = 0x10;                  // item cells are 0x10 + item (0x10..0x26)
export const LAST_ITEM_CELL = 0x26;
export const BOMB_CELL = 0x2e;
export const BOMB_LOW = 0x27;
export const EXPLODING = 0xff;

export const WEIGHTS = [
    [30, 10, 5, 0, 2],      // 0 플러스1
    [20, 15, 5, 0, 3],      // 1 플러스2
    [5, 10, 5, 0, 2],       // 2 폭탄
    [5, 10, 5, 0, 0],       // 3 스피드업
    [0, 10, 5, 0, 3],       // 4 다크
    [0, 0, 5, 10, 5],       // 5 아이템삭제
    [0, 4, 10, 10, 4],      // 6 트위스트
    [0, 0, 2, 5, 10],       // 7 체인지
    [0, 15, 10, 0, 0],      // 8 리버스
    [0, 10, 15, 0, 0],      // 9 블라인드
    [25, 8, 4, 0, 2],       // 10 마이너스1
    [18, 16, 5, 0, 3],      // 11 마이너스2
    [0, 0, 3, 10, 3],       // 12 거울
    [0, 5, 10, 0, 3],       // 13 커트
    [0, 5, 10, 0, 3],       // 14 10톤
    [0, 0, 5, 10, 3],       // 15 드롭
    [0, 0, 2, 5, 10],       // 16 파워
    [0, 0, 2, 5, 10],       // 17 클리어
    [0, 5, 10, 5, 4],       // 18 슬로우
    [0, 5, 10, 10, 4],      // 19 방패
    [1, 1, 1, 5, 10],       // 20 디스펠
    [1, 1, 1, 5, 10],       // 21 증폭
    [1, 1, 1, 5, 10],       // 22 트리플 (0x642580 record 22; totals 106/131/131/85/104)
];
export const THRESHOLDS = [30, 50, 75, 80, 100];

// kind: 0 = bad for the target, 1 = good; alone and teams are the rules 0..3.
export const ITEM_RULES = [
    [0, 1, 2], [0, 1, 2], [0, 3, 3], [0, 3, 3], [0, 1, 2],
    [0, 3, 3], [0, 3, 3], [0, 1, 1], [0, 1, 2], [0, 1, 2],
    [1, 0, 2], [1, 0, 2], [1, 0, 2], [1, 0, 2], [1, 0, 2],
    [1, 0, 2], [1, 0, 2], [1, 0, 2], [1, 0, 2], [1, 0, 2],
    [1, 0, 2], [1, 0, 0], [1, 0, 0],
];

export const ITEM_SOUNDS = [
    "item_at_plus01", "item_at_plus02", "tt3ibomb", "item_speedup", "item_dark",
    "item_delete", "item_twist", "item_switch", "item_reverse", "",
    "item_ated_del01", "item_ated_del02", "item_mirror", "item_cut", "tt3ton10drop",
    "item_drop", "item_push", "item_clear", "item_slow", "item_shield",
    "item_dispel", "item_amplify", "item_triple",
];

export const SHIELD_BLOCKS = new Set([0, 1, 2, 3, 4, 5, 6, 8, 9]);
export const TRIPLE_EXCLUDES = new Set([7, 17, 22]);

export const isItemCell = (cell) => cell >= ITEM_CELL && cell <= LAST_ITEM_CELL;
export const isBombCell = (cell) => cell >= BOMB_LOW && cell <= BOMB_CELL;
export const isSpecialCell = (cell) => cell >= ITEM_CELL && cell <= BOMB_CELL;

export const itemGroup = (combo) => {
    if (combo === 1 || combo === 2) return 0;
    if (combo >= 3 && combo <= 5) return 1;
    if (combo >= 6 && combo <= 8) return 2;
    if (combo === 9 || combo === 10) return 3;
    return 4;                           // 0 and 11+: the decompiled default
};

/** The chance test and weighted draw after a clear (0x4e24e0, 0x4c09b0). */
export function rollItem(combo, rng?: () => number) {
    const below = randomBelow(rng);
    const group = itemGroup(combo);
    if (below(100) > THRESHOLDS[group]) return NO_ITEM;
    const weights = WEIGHTS.map((row) => row[group]);
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    if (total <= 0) return NO_ITEM;
    let pick = below(total);
    for (let item = 0; item < weights.length; item++) {
        pick -= weights[item];
        if (pick < 0) return item;
    }
    return NO_ITEM;
}

export const itemSlots = (codes) => codes?.has?.(EMBLEM_SLOTS) ? 12 : BASIC_ITEM_SLOTS;

export const rotateItems = (items, turns = 1) => {
    const list = [...items];
    if (list.length < 2) return list;
    const count = ((turns % list.length) + list.length) % list.length;
    return [...list.slice(count), ...list.slice(0, count)];
};

/** Adds at the end if a slot is free (0x4e5160). */
export function addItem(items, item, limit = MOST_ITEMS) {
    if (items.length >= limit) return false;
    items.push(item);
    return true;
}

// ---- The field's cells

const SIZE = COLUMNS * (HIDDEN + ROWS);
const START = COLUMNS * HIDDEN;                 // index of visible row 0
const indexOf = (column, row) => COLUMNS * (row + HIDDEN) + column;

/** Item cells in cleared rows, in matrix list order (0x57d1a0). */
export function itemsInRows(field, rows) {
    const wanted = new Set(rows);
    const items = [];
    for (const { row, cell } of field.orderedCells()) {
        if (row < -HIDDEN || row >= ROWS || !wanted.has(row)) continue;
        if (isItemCell(cell)) items.push(cell - ITEM_CELL);
    }
    return items;
}

/** After clearing: old rows above move down; the cleared rows are dropped. */
export function removeRows(field, rows) {
    for (const row of [...rows].sort((a, b) => a - b)) field.remove([row]);
}

/** Item 0/1: rows from below with a hole in each (0x57bc80). */
export function riseRows(field, lines, hole) {
    let fits = true;
    for (let line = 0; line < lines; line++) fits = field.rise(hole) && fits;
    return fits;
}

/** Item 5: every second item/bomb cell in list order loses its item (0x57d6c0). */
export function deleteItemCells(field) {
    let toggled = false, count = 0, last = null, removed = 0;
    for (const entry of field.orderedCells()) {
        if (!isSpecialCell(entry.cell)) continue;
        count++;
        last = entry;
        if (toggled) {
            field.set(entry.column, entry.row, ITEM_GARBAGE);
            toggled = false;
            removed++;
        } else toggled = true;
    }
    if (count === 1 && last) {
        field.set(last.column, last.row, ITEM_GARBAGE);
        removed++;
    }
    return removed;
}

/** Item 6: even rows one column left, odd rows one right, wrapping (0x57f760). */
export function twistField(field) {
    const cells = field.cells, order = field.order;
    const next = new Uint8Array(SIZE), nextOrder = new Uint32Array(SIZE);
    for (let row = -HIDDEN; row < ROWS; row++) {
        const left = (row & 1) === 0;
        for (let column = 0; column < COLUMNS; column++) {
            const at = indexOf(column, row), cell = cells[at];
            if (!cell) continue;
            const to = left ? (column + COLUMNS - 1) % COLUMNS : (column + 1) % COLUMNS;
            const dest = indexOf(to, row);
            next[dest] = cell;
            nextOrder[dest] = order[at];
        }
    }
    field.cells = next;
    field.order = nextOrder;
}

/** Items 10/11: all cells move down rows; those over the bottom leave (0x57ec00). */
export function shiftDown(field, rows) {
    const cells = field.cells, order = field.order, next = new Uint8Array(SIZE);
    const nextOrder = new Uint32Array(SIZE), drop = rows * COLUMNS;
    for (let at = 0; at < SIZE; at++) if (cells[at]) {
        const to = at + drop;
        if (to < SIZE) {
            next[to] = cells[at];
            nextOrder[to] = order[at];
        }
    }
    field.cells = next;
    field.order = nextOrder;
}

/** The height of the stack as 0x57d8c0 measures it: 20 less the topmost occupied row. */
export function stackHeight(field) {
    let top = ROWS;
    for (let row = -HIDDEN; row < ROWS && top === ROWS; row++) {
        for (let column = 0; column < COLUMNS; column++) {
            if (field.cells[indexOf(column, row)]) { top = row; break; }
        }
    }
    return ROWS - top;
}

/** Item 13: the top four rows of the stack go (0x57ded0). */
export function cutTop(field) {
    const height = stackHeight(field);
    const top = Math.max(0, Math.min(ROWS - height, ROWS));
    const rows = [];
    for (let row = top; row < Math.min(top + 4, ROWS); row++) rows.push(row);
    if (rows.length) removeRows(field, rows);
    return rows;
}

/** Gravity for each column, then full rows go (0x57f840). */
export function dropField(field) {
    const cells = field.cells, order = field.order, next = new Uint8Array(SIZE);
    const nextOrder = new Uint32Array(SIZE);
    for (let column = 0; column < COLUMNS; column++) {
        let write = ROWS - 1;
        for (let row = ROWS - 1; row >= 0; row--) {
            const at = indexOf(column, row), cell = cells[at];
            if (cell) {
                const to = indexOf(column, write--);
                next[to] = cell;
                nextOrder[to] = order[at];
            }
        }
    }
    field.cells = next;
    field.order = nextOrder;
    const full = field.fullRows();
    if (full.length) removeRows(field, full);
    return full.length;
}

// The picture item 16 puts onto the field (0x646a48, 200 bytes).
export const POWER_PICTURE = Uint8Array.from([
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 2, 2, 2, 3, 3, 2, 2, 2,
    0, 0, 2, 2, 3, 1, 1, 3, 2, 2,
    0, 0, 2, 3, 1, 1, 1, 1, 3, 2,
    0, 0, 3, 1, 1, 1, 1, 1, 1, 3,
    0, 0, 3, 3, 3, 1, 1, 3, 2, 2,
    0, 0, 2, 2, 3, 1, 1, 3, 2, 2,
    0, 0, 2, 2, 3, 1, 1, 3, 2, 2,
    0, 0, 2, 2, 3, 1, 1, 3, 2, 2,
    0, 0, 2, 2, 3, 1, 1, 3, 2, 2,
    0, 0, 2, 2, 3, 1, 1, 3, 2, 2,
    0, 0, 2, 2, 3, 3, 3, 3, 2, 2,
]);

export function powerField(field) {
    field.clear();
    for (let row = 0; row < ROWS; row++) for (let column = 0; column < COLUMNS; column++) {
        const cell = POWER_PICTURE[row * COLUMNS + column];
        if (cell) field.set(column, row, cell);
    }
}

export function clearField(field) {
    field.clear();
}

/** Item 14: the ten tons crushes its four columns from its top down, compacts the
 *  side columns outwards, drops and clears full rows (0x57fab0). */
export function tenTons(field, left, top) {
    const cells = field.cells, order = field.order;
    const grid = new Uint8Array(ROWS * COLUMNS);
    const gridOrder = new Uint32Array(ROWS * COLUMNS);
    const inFour = (column) => column >= left && column < left + 4;
    for (let row = -HIDDEN; row < ROWS; row++) {
        for (let column = 0; column < COLUMNS; column++) {
            const at = indexOf(column, row), cell = cells[at];
            if (!cell) continue;
            if (row < 0 || (row >= top && inFour(column))) continue;
            grid[row * COLUMNS + column] = cell;
            gridOrder[row * COLUMNS + column] = order[at];
        }
    }
    // Columns before the weight pack to the left; those after it to the right.
    for (let column = 1; column < Math.min(left, COLUMNS); column++) {
        for (let row = 0; row < ROWS; row++) {
            const at = row * COLUMNS + column, cell = grid[at];
            if (!cell) continue;
            let empty = 0;
            while (empty < column && grid[row * COLUMNS + empty]) empty++;
            if (empty !== column) {
                const to = row * COLUMNS + empty;
                grid[to] = cell; gridOrder[to] = gridOrder[at];
                grid[at] = 0; gridOrder[at] = 0;
            }
        }
    }
    for (let column = Math.max(left + 4, 0); column < COLUMNS; column++) {
        for (let row = 0; row < ROWS; row++) {
            const at = row * COLUMNS + column, cell = grid[at];
            if (!cell) continue;
            let empty = COLUMNS - 1;
            while (empty > column && grid[row * COLUMNS + empty]) empty--;
            if (empty !== column) {
                const to = row * COLUMNS + empty;
                grid[to] = cell; gridOrder[to] = gridOrder[at];
                grid[at] = 0; gridOrder[at] = 0;
            }
        }
    }
    const next = new Uint8Array(SIZE), nextOrder = new Uint32Array(SIZE);
    for (let row = 0; row < ROWS; row++) for (let column = 0; column < COLUMNS; column++) {
        const at = row * COLUMNS + column, cell = grid[at];
        if (!cell) continue;
        const to = indexOf(column, row);
        next[to] = cell;
        nextOrder[to] = gridOrder[at];
    }
    field.cells = next;
    field.order = nextOrder;
    // Drop the cells of every column and clear full rows (0x57f840).
    return dropField(field);
}

/** The visible 20 rows moved down until the top 7 rows are free (0x572fa0). */
export function switchField(field) {
    const visible = field.cells.subarray(START);
    const hidden = field.cells.subarray(0, START);
    let top = 7;
    for (let row = 0; row < ROWS && top; row++) {
        for (let column = 0; column < COLUMNS; column++) {
            if (visible[row * COLUMNS + column]) { top = Math.min(top, row); break; }
        }
    }
    const shift = Math.max(0, 7 - top);
    return { visible: moveVisible(visible, shift), hidden: Uint8Array.from(hidden) };
}

function moveVisible(visible, shift) {
    if (!shift) return Uint8Array.from(visible);
    const next = new Uint8Array(ROWS * COLUMNS);
    const keep = ROWS - shift;
    next.set(visible.subarray(0, keep * COLUMNS), shift * COLUMNS);
    return next;
}

/** Puts a visible and hidden field from SwitchMatrix/SwitchResult into the field (0x57ff50). */
export function setFieldParts(field, visible, hidden) {
    field.clear();
    if (visible) {
        const cells = visible.subarray?.(0, ROWS * COLUMNS) ?? visible.slice(0, ROWS * COLUMNS);
        for (let row = 0; row < ROWS; row++) for (let column = 0; column < COLUMNS; column++) {
            const cell = cells[row * COLUMNS + column];
            if (cell) field.set(column, row, cell);
        }
    }
    if (hidden) {
        const cells = hidden.subarray?.(0, START) ?? hidden.slice(0, START);
        for (let row = 0; row < ROWS; row++) for (let column = 0; column < COLUMNS; column++) {
            const cell = cells[row * COLUMNS + column];
            if (cell) field.set(column, row - HIDDEN, cell);
        }
    }
}

// ---- Bombs (0x57d640, 0x5809f0, 0x580810)

/** One second of the bombs: 0x27 go off, 0x28..0x2e count down, explosions clear.
 *  `afterBlast` runs after each blast, as 0x580810 calls 0x57f610 and redraws per bomb. */
export function tickBombs(field, afterBlast = null) {
    const cells = field.cells;
    let ticking = false;
    for (let at = 0; at < SIZE; at++) {
        const cell = cells[at];
        if (cell === BOMB_LOW) cells[at] = EXPLODING;
        else if (cell > BOMB_LOW && cell <= BOMB_CELL) {
            cells[at] = cell - 1;
            ticking = true;
        }
    }
    let exploded = false;
    for (;;) {
        let found = null;
        for (const entry of field.orderedCells()) {
            if (entry.cell === EXPLODING) { found = entry; break; }
        }
        if (!found) break;
        explodeBomb(field, found.column, found.row);
        exploded = true;
        afterBlast?.();
    }
    return { changed: ticking || exploded, exploded };
}

/** The blast of one bomb: nearby bombs widen the radius and average the centre.
 *  0x5809f0 walks the flattened 20 hidden + 20 visible rows with no column bound,
 *  so a bomb near an edge can see a cell on the neighbouring row. */
export function explodeBomb(field, column, row) {
    const cells = field.cells;
    let radius = 3, count = 1, sumX = column, sumY = row;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        if (!dx && !dy) continue;
        if (Math.abs(dx) + Math.abs(dy) >= 4) continue;
        const x = column + dx, y = row + dy;
        const at = (y + HIDDEN) * COLUMNS + x;
        if (at < 0 || at >= SIZE) continue;
        const cell = cells[at];
        if ((cell >= BOMB_LOW && cell <= BOMB_CELL) || cell === 0xfe) {
            radius++;
            count++;
            sumX += x;
            sumY += y;
        }
    }
    const centerX = Math.trunc(sumX / count) || 0, centerY = Math.trunc(sumY / count) || 0;
    blast(field, centerX, centerY, radius);
    return { centerX, centerY, radius };
}

/** The diamond of the explosion (0x580810). */
export function blast(field, centerX, centerY, radius) {
    for (let dy = -radius; dy <= radius; dy++) {
        const rest = radius - Math.abs(dy);
        for (let dx = -rest; dx <= rest; dx++) {
            const x = centerX + dx, y = centerY + dy;
            if (x < 0 || x >= COLUMNS || y < -HIDDEN || y >= ROWS) continue;
            const d = Math.abs(dx) + Math.abs(dy);
            const erased = d === radius
                || (((d ^ radius) & 1) !== 0 && d !== radius - 1 && d !== radius - 2);
            field.set(x, y, erased ? 0 : (d + centerX + centerY) % 7 + 1);
        }
    }
}

/** Effects that only change the target's own field (all clients do the same). */
export function fieldEffect(item, field, amplified = false, rng = Math.random) {
    switch (item) {
    case 5:
        deleteItemCells(field);
        if (amplified) deleteItemCells(field);
        return true;
    case 6:
        twistField(field);
        return true;
    case 10:
        shiftDown(field, amplified ? 2 : 1);
        return true;
    case 11:
        shiftDown(field, amplified ? 4 : 2);
        return true;
    case 13:
        cutTop(field);
        return true;
    case 15:
        dropField(field);
        return true;
    case 16:
        powerField(field);
        return true;
    case 17:
        clearField(field);
        return true;
    default:
        return false;
    }
}

// ---- Choosing a target (0x4e4400)

/** The target seat for the first item by the rules 0..3, or null if none. */
export function chooseTarget(item, me, members,
                             { practice = false, rng }: { practice?: boolean; rng?: () => number } = {}) {
    const [, alone, teams] = ITEM_RULES[item];
    const myTeam = me.team || 0;
    const rule = myTeam ? teams : alone;
    if (practice || rule === 0) return me.seat;
    const list = (Array.isArray(members) ? members : Object.values(members))
        .filter((member) => member && member.playing !== false);
    const teamMode = myTeam > 0;
    if (!list.length) return null;
    const kind = ITEM_RULES[item][0];
    const heightOf = (member) => stackHeight(member.field ?? new Field());
    if (rule === 3) {
        // 0x4e44c0: another active player (not me) outside my team. With no
        // candidate left, desktop returns the user's own seat (0x4e45a0), while
        // an empty room is the only case that returns 0xffffffff (null here).
        const pool = list.filter((member) => member.seat !== me.seat
            && !(teamMode && member.team === myTeam));
        if (!pool.length) return me.seat;
        return pool[randomBelow(rng)(pool.length)].seat;
    }
    // The desktop takes rand() & 1 for each candidate (0x4e4400).
    const tieBreak = () => rng ? Number(rng() < .5) : gameRandom.below(2);
    if (teamMode && item === 12) {
        // 0x4e48f4: Mirror first picks the highest stack among team mates without a
        // mirror; only if none has one does it pick among mirrors. Both start at 0.
        let plain = null, plainHeight = 0, mirrored = null, mirroredHeight = 0;
        for (const member of list) {
            if (member.team !== myTeam) continue;
            const height = heightOf(member);
            const tie = tieBreak();
            if (!(member.mirror > 0)) {
                if (height > plainHeight - tie) {
                    plain = member; plainHeight = height;
                }
            } else if (height > mirroredHeight - tie) {
                mirrored = member; mirroredHeight = height;
            }
        }
        return (plain ?? mirrored)?.seat ?? null;
    }
    const pool = kind === 0
        ? list.filter((member) => member.seat !== me.seat
            && !(teamMode && member.team === myTeam))
        : teamMode ? list.filter((member) => member.team === myTeam) : [me];
    if (!pool.length) return null;
    let best = null;
    // 0x4e4620..0x4e48e8: the first candidate starts from 20 for the lowest-stack
    // rule, and from 0 (bad items) or -1 (good team items) for the highest-stack rule.
    let bestHeight = rule === 1 ? 20 : kind === 0 ? 0 : -1;
    for (const member of pool) {
        let height = heightOf(member);
        // Team supportive rule 2 gives the user's own stack a 4 row bonus.
        if (teamMode && rule === 2 && kind === 1 && member.seat === me.seat) height += 4;
        const tie = tieBreak();
        if (rule === 1 ? height < bestHeight + tie : height > bestHeight - tie) {
            best = member;
            bestHeight = height;
        }
    }
    return best ? best.seat : null;
}

/** The slots of a player kept in order, as 0x4e5390 turns them. */
export function applyItemGet(member, item, turns = 0, limit = MOST_ITEMS) {
    member.items = rotateItems(member.items ?? [], turns);
    return addItem(member.items, item, limit);
}

export function applyItemRemove(member, turns = 0) {
    member.items = rotateItems(member.items ?? [], turns);
    return member.items.shift();
}

/** Triple adds the others before the chosen target (0x574ec0). */
export function useTargets(item: number, target: number, me: any, members: Record<number, any>, teamMode = false) {
    const targetMember = members[target];
    if (!targetMember) return [target];
    const list = [target];
    if (TRIPLE_EXCLUDES.has(item)) return list;
    // 0x57512b: in a non-team room, targeting oneself skips the extra-target loop.
    if (!teamMode && me && target === me.seat) return list;
    const others = [];
    for (const member of Object.values(members) as any[]) {
        if (!member || !member.playing || member.seat === target) continue;
        if (teamMode) {
            if (member.team === targetMember.team) others.push(member.seat);
        } else if (member.seat !== me.seat) others.push(member.seat);
    }
    return [...others, target];
}

export function timersOf() {
    return {
        items: [], turns: 0, slots: BASIC_ITEM_SLOTS,
        mirror: 0, shield: 0, speed: 0, slow: 0, reverse: 0, triple: 0,
        amplify: 0, blind: 0, dark: 0, reflections: [],
    };
}
