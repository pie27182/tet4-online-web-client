import assert from "node:assert/strict";
import test from "node:test";
import {
    BOMB_CELL, BOMB_LOW, EXPLODING, ITEM_CELL, ITEM_GARBAGE, ITEM_RULES, ITEM_SOUNDS,
    MOST_ITEMS, NO_ITEM, POWER_PICTURE, SHIELD_BLOCKS, THRESHOLDS, WEIGHTS,
    addItem, applyItemGet, applyItemRemove, blast, chooseTarget, clearField, cutTop,
    deleteItemCells, dropField, explodeBomb, fieldEffect, itemGroup, itemLevel, itemSlots,
    itemsInRows, powerField, riseRows, rollItem, rotateItems, setFieldParts, shiftDown,
    stackHeight, switchField, tenTons, tickBombs, twistField, useTargets,
} from "../src/items.ts";
import { Field, HAPPY_CELL, Piece, TON10, cellsOf } from "../src/rules.ts";
import { LOOKAHEAD, Play, resetBag } from "../src/play.ts";
import { snapshot } from "../src/watch.ts";

const fieldWith = (cells) => {
    const field = new Field();
    for (const [c, r, v] of cells) field.set(c, r, v);
    return field;
};
const cellsOfField = (field) => {
    const out = [];
    for (let r = -20; r < 20; r++) for (let c = 0; c < 10; c++) {
        const v = field.at(c, r);
        if (v) out.push([c, r, v]);
    }
    return out;
};

test("item tables match ITEMS.md", () => {
    assert.equal(WEIGHTS.length, 23);
    assert.deepEqual(THRESHOLDS, [30, 50, 75, 80, 100]);
    assert.deepEqual(WEIGHTS[0], [30, 10, 5, 0, 2]);
    assert.deepEqual(WEIGHTS[9], [0, 10, 15, 0, 0]);
    assert.deepEqual(WEIGHTS[21], [1, 1, 1, 5, 10]);
    assert.deepEqual(WEIGHTS[22], [1, 1, 1, 5, 10]);    // 0x642580 record 22
    const totals = [0, 1, 2, 3, 4].map((group) =>
        WEIGHTS.reduce((sum, row) => sum + row[group], 0));
    assert.deepEqual(totals, [106, 131, 131, 85, 104]); // CTetItemManager ctor 0x4c0930
    assert.equal(WEIGHTS.length, ITEM_RULES.length);
    assert.equal(ITEM_SOUNDS.length, 23);
    assert.deepEqual(ITEM_RULES[0], [0, 1, 2]);
    assert.deepEqual(ITEM_RULES[7], [0, 1, 1]);
    assert.deepEqual(ITEM_RULES[9], [0, 1, 2]);
    assert.deepEqual(ITEM_RULES[10], [1, 0, 2]);
    assert.deepEqual(ITEM_RULES[21], [1, 0, 0]);
    assert.deepEqual([...SHIELD_BLOCKS].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 8, 9]);
    assert.equal(MOST_ITEMS, 12);
    assert.equal(POWER_PICTURE.length, 200);
});

test("combo groups and item rolls follow 0x4e24e0 and 0x4c09b0", () => {
    assert.equal(itemGroup(0), 4);
    assert.equal(itemGroup(1), 0);
    assert.equal(itemGroup(2), 0);
    assert.equal(itemGroup(3), 1);
    assert.equal(itemGroup(5), 1);
    assert.equal(itemGroup(6), 2);
    assert.equal(itemGroup(8), 2);
    assert.equal(itemGroup(9), 3);
    assert.equal(itemGroup(10), 3);
    assert.equal(itemGroup(11), 4);

    let rolls = [0.30, 0.0];                        // 30 <= 30 and first item
    let rng = () => rolls.shift();
    assert.equal(rollItem(1, rng), 0);
    rolls = [0.31];                                 // 31 > 30: none
    rng = () => rolls.shift();
    assert.equal(rollItem(1, rng), NO_ITEM);
    rolls = [0.99, 0.0];                            // group 4 always passes 100
    rng = () => rolls.shift();
    assert.equal(rollItem(11, rng), 0);

    // Pick every weighted item in group 4, including Triple (22).
    const weights = WEIGHTS.map((row) => row[4]);
    const total = weights.reduce((a, b) => a + b, 0);
    assert.equal(weights[22], 10);
    for (let item = 0; item < 23; item++) {
        if (!weights[item]) continue;
        const before = weights.slice(0, item).reduce((a, b) => a + b, 0);
        let calls = 0;
        const pick = () => (calls++ === 0 ? 0 : (before + 0.5) / total);
        assert.equal(rollItem(20, pick), item);
    }
    // Triple has a positive weight in all five combo groups.
    for (const [group, combo] of [[0, 1], [1, 3], [2, 6], [3, 9], [4, 11]]) {
        const column = WEIGHTS.map((row) => row[group]);
        const sum = column.reduce((a, b) => a + b, 0);
        const before = column.slice(0, 22).reduce((a, b) => a + b, 0);
        let calls = 0;
        const pick = () => (calls++ === 0 ? 0 : (before + 0.5) / sum);
        assert.equal(rollItem(combo, pick), 22, `group ${group}`);
    }
});

test("item slots, rotation and ItemGet/Remove sync", () => {
    assert.equal(itemSlots(new Set()), 6);
    assert.equal(itemSlots(new Set(["T20040"])), 12);
    const items = [];
    for (let i = 0; i < 7; i++) assert.equal(addItem(items, i, 6), i < 6);
    assert.deepEqual(items, [0, 1, 2, 3, 4, 5]);
    assert.deepEqual(rotateItems([0, 1, 2], 1), [1, 2, 0]);
    assert.deepEqual(rotateItems([0, 1, 2], 2), [2, 0, 1]);
    assert.deepEqual(rotateItems([0, 1, 2], 4), [1, 2, 0]);
    assert.deepEqual(rotateItems([7], 3), [7]);

    const member = { items: [4, 5], turns: 2 };
    assert.equal(applyItemGet(member, 9, 1, 12), true);
    assert.deepEqual(member.items, [5, 4, 9]);
    assert.equal(applyItemRemove(member, 1), 4);
    assert.deepEqual(member.items, [9, 5]);
});

test("item cells in cleared rows are collected, bombs are not items", () => {
    const field = fieldWith([
        [1, 19, ITEM_CELL + 6], [2, 19, 0x2e], [3, 19, 3],
        [4, 18, ITEM_CELL + 22], [5, 18, 15],
    ]);
    assert.deepEqual(itemsInRows(field, [19]), [6]);
    // 0x57d1a0 walks the matrix list in insertion order, not row-major order.
    assert.deepEqual(itemsInRows(field, [18, 19]), [6, 22]);
});

test("twist, shift down, cut, drop, power and clear (0x57f760, 0x57ec00, 0x57ded0, 0x57f840)", () => {
    const field = new Field();
    field.set(0, 0, 5);     // even row: left with wrap
    field.set(9, 1, 6);     // odd row: right with wrap
    field.set(4, -2, 7);    // hidden even row
    twistField(field);
    assert.equal(field.at(9, 0), 5);
    assert.equal(field.at(0, 1), 6);
    assert.equal(field.at(3, -2), 7);

    const shifted = fieldWith([[2, 18, 3], [2, 19, 4], [4, 0, 5], [5, -1, 6]]);
    shiftDown(shifted, 1);
    assert.equal(shifted.at(2, 19), 3);            // 4 fell out
    assert.equal(shifted.at(4, 1), 5);
    assert.equal(shifted.at(5, 0), 6);

    const stack = fieldWith([
        [0, 5, 3], [5, 5, 4], [0, 6, 3], [5, 6, 4], [0, 9, 3],
        [0, 7, 3], [0, 8, 3], [1, 9, 4],
    ]);
    assert.equal(stackHeight(stack), 15);
    cutTop(stack);
    assert.equal(stack.at(0, 5), 0);
    assert.equal(stack.at(0, 8), 0);
    assert.equal(stack.at(0, 9), 3);               // below the four cut rows stays
    assert.equal(stack.at(1, 9), 4);

    const loose = fieldWith([
        [0, 2, 3], [0, 9, 4], [0, 19, 5], [1, 5, 6], [1, 10, 7],
    ]);
    dropField(loose);
    assert.equal(loose.at(0, 17), 3);
    assert.equal(loose.at(0, 18), 4);
    assert.equal(loose.at(0, 19), 5);
    assert.equal(loose.at(1, 18), 6);
    assert.equal(loose.at(1, 19), 7);

    const full = new Field();
    for (let c = 0; c < 10; c++) full.set(c, 19, 1);
    fieldEffect(15, full);
    assert.equal(cellsOfField(full).length, 0);

    const powered = fieldWith([[3, 3, 5]]);
    powerField(powered);
    for (let r = 0; r < 20; r++) for (let c = 0; c < 10; c++) {
        assert.equal(powered.at(c, r), POWER_PICTURE[r * 10 + c]);
    }
    assert.equal(powered.at(3, 3), 0);
    clearField(powered);
    assert.equal(cellsOfField(powered).length, 0);
});

test("delete item cells removes every second item/bomb cell (0x57d6c0)", () => {
    const one = fieldWith([[1, 19, ITEM_CELL + 2]]);
    assert.equal(deleteItemCells(one), 1);
    assert.equal(one.at(1, 19), ITEM_GARBAGE);

    const many = fieldWith([
        [0, 19, ITEM_CELL + 1], [1, 19, ITEM_CELL + 2], [2, 19, BOMB_CELL],
        [3, 19, 3], [4, 19, ITEM_CELL + 9],
    ]);
    assert.equal(deleteItemCells(many), 2);
    assert.equal(many.at(0, 19), ITEM_CELL + 1);     // 1st kept
    assert.equal(many.at(1, 19), ITEM_GARBAGE);      // 2nd loses its item
    assert.equal(many.at(2, 19), BOMB_CELL);         // 3rd kept
    assert.equal(many.at(4, 19), ITEM_GARBAGE);      // 4th loses its item
    assert.equal(many.at(3, 19), 3);
    // amplified: the two remaining special cells lose the second one (the bomb)
    assert.equal(deleteItemCells(many), 1);
    assert.equal(many.at(0, 19), ITEM_CELL + 1);
    assert.equal(many.at(2, 19), ITEM_GARBAGE);
});

test("plus/minus shift and field effect dispatch", () => {
    const field = fieldWith([[4, 2, 5], [4, 19, 6]]);
    assert.equal(fieldEffect(10, field), true);
    assert.equal(field.at(4, 3), 5);
    assert.equal(field.at(4, 19), 0);               // old bottom fell out
    assert.equal(fieldEffect(10, field, true), true); // amplified: two rows
    assert.equal(field.at(4, 5), 5);
    assert.equal(fieldEffect(11, field, true), true); // minus2 amplified: four rows
    assert.equal(field.at(4, 9), 5);
    assert.equal(fieldEffect(4, field), false);
});

test("ten tons crushes its columns, compacts sides and drops (0x57fab0)", () => {
    const field = fieldWith([
        [0, 10, 1], [1, 10, 2], [2, 10, 3], [5, 10, 4], [7, 10, 5], [8, 10, 6],
        [5, 5, 7],                             // above the weight's top stays
        [0, 15, 8],                            // side column compacts left? already col0
        [2, 16, 9],                            // gap at col0/1? row16 has only col2
    ]);
    // Desktop passes the matrix anchor x (4), which crushes columns 4..7; the
    // visual four-wide box is one column to the left.
    tenTons(field, 4, 10);
    // row 10 cells in 4..7 (5 and 7) deleted, 5,5 stays; side cols compact at row16: col2 -> col0
    assert.equal(field.at(0, 16), 0);          // after drop it moved down
    // everything left falls into rows 19; row 19 holds cols 0,1,2 and the right-packed col8 -> 9
    const bottom = Array.from({ length: 10 }, (_, c) => field.at(c, 19));
    assert.equal(bottom[3], 0);
    assert.equal(bottom[4], 0);
    assert.equal(bottom[5], 7);
    assert.equal(bottom[6], 0);
    assert.equal(bottom[0], 9);                // row16 col2 compacted to col0, then fell
    assert.equal(bottom[1], 2);
    assert.equal(bottom[2], 3);
    assert.equal(bottom[7], 0);                // cols 7 was crushed, not compacted
    assert.equal(bottom[8], 0);                // right side compacts to the right: 8 -> 9
    assert.equal(bottom[9], 6);
});

test("switchField moves visible field down so top 7 rows are free", () => {
    const field = fieldWith([[2, 0, 5], [2, 12, 6], [1, -3, 7]]);
    const { visible, hidden } = switchField(field);
    assert.equal(visible[7 * 10 + 2], 5);
    assert.equal(visible[19 * 10 + 2], 6);     // bottom 7 rows lose what fell off? row12 -> row19
    for (let c = 0; c < 10; c++) for (let r = 0; r < 7; r++) assert.equal(visible[r * 10 + c], 0);
    assert.equal(hidden[17 * 10 + 1], 7);      // row -3 is index 17 in hidden
    const target = new Field();
    setFieldParts(target, visible, hidden);
    assert.equal(target.at(2, 7), 5);
    assert.equal(target.at(1, -3), 7);
});

test("bombs count down, blow up and fill the diamond (0x57d640, 0x5809f0, 0x580810)", () => {
    const field = new Field();
    field.set(4, 10, BOMB_CELL);
    for (let tick = 0; tick < 7; tick++) {
        const result = tickBombs(field);
        assert.equal(result.exploded, false);
        assert.equal(result.changed, true);
    }
    assert.equal(field.at(4, 10), BOMB_LOW);
    const boom = tickBombs(field);
    assert.equal(boom.exploded, true);
    assert.equal(field.at(4, 10), 0);          // d = 0: erased for radius 3
    assert.equal(field.at(5, 10), 2);          // d = 1: (1 + 4 + 10) % 7 + 1
    assert.equal(field.at(6, 10), 3);          // d = 2: (2 + 4 + 10) % 7 + 1
    assert.equal(field.at(7, 10), 0);          // d = 3 = radius: erased
    assert.equal(field.at(8, 10), 0);          // outside filled diamond? d4 outside for radius3
    assert.equal(field.at(4, 12), 3);          // inside d=2: (2 + 4 + 10) % 7 + 1

    // Nearby bombs widen the radius and average the centre.
    const cluster = new Field();
    cluster.set(4, 10, EXPLODING);
    cluster.set(6, 10, BOMB_CELL);
    const info = explodeBomb(cluster, 4, 10);
    assert.equal(info.radius, 4);
    assert.equal(info.centerX, 5);
    assert.equal(info.centerY, 10);
    assert.equal(cluster.at(5, 10), 2);        // d = 0, same parity as 4: coloured
    assert.equal(cluster.at(5, 14), 0);        // d = 4 = radius erased
    assert.equal(cluster.at(5, 13), 5);        // d = 3 = radius - 1: coloured
});

test("blast pattern uses the decompiled parity rule", () => {
    const field = new Field();
    blast(field, 5, 10, 4);
    // radius 4: erased if d == 4 or (d parity differs from 4 and d != 3 and d != 2)
    // parity differs when d is odd: d=1,3; d=3 is radius-1, so kept; d=1 erased
    assert.equal(field.at(5, 10), 2);          // d = 0: (0+15)%7+1=2
    assert.equal(field.at(6, 10), 0);          // d = 1 erased
    assert.equal(field.at(7, 10), 4);          // d = 2: (2+15)%7+1=4
    assert.equal(field.at(8, 10), 5);          // d = 3: (3+15)%7+1=5
    assert.equal(field.at(9, 10), 0);          // d = 4 erased
});

test("level changes by speedup and slow (0x4c0790)", () => {
    assert.equal(itemLevel(0, true, false), 5);      // + max(2, 5 - 0)
    assert.equal(itemLevel(2, true, false), 6);      // + max(2, 4)
    assert.equal(itemLevel(4, true, false), 7);      // + max(2, 3)
    assert.equal(itemLevel(10, true, false), 12);    // + max(2, 0)
    assert.equal(itemLevel(14, true, false), 14);
    assert.equal(itemLevel(0, false, true), -1);     // below 4: -1
    assert.equal(itemLevel(3, false, true), 2);
    assert.equal(itemLevel(4, false, true), 1);      // 4 and above: -3
    assert.equal(itemLevel(14, false, true), 11);
    assert.equal(itemLevel(10, true, true), 9);      // speedup +2 then slow -3
});

test("choosing a target follows the four rules (0x4e4400)", () => {
    const make = (seat, team, height, playing = true) => {
        const field = new Field();
        for (let i = 0; i < height; i++) field.set(0, 19 - i, 1);
        return { seat, team, field, playing };
    };
    const members = {
        0: make(0, 0, 2), 1: make(1, 0, 6), 2: make(2, 0, 1),
    };
    const me = members[0];
    // item 0 (bad, alone rule 1 = lowest stack among others)
    assert.equal(chooseTarget(0, me, members), 2);
    // item 2 (bad, alone rule 3 = random among others)
    let pick = 0.9;
    assert.equal(chooseTarget(2, me, members, { rng: () => pick }), 2);
    pick = 0.1;
    assert.equal(chooseTarget(2, me, members, { rng: () => pick }), 1);
    // item 10 (good, alone rule 0 = oneself)
    assert.equal(chooseTarget(10, me, members), 0);
    // item 21 (good, rule 0 everywhere)
    assert.equal(chooseTarget(21, me, members), 0);
    // practice is always oneself
    assert.equal(chooseTarget(0, me, members, { practice: true }), 0);

    const team = {
        0: make(0, 1, 2), 1: make(1, 1, 8), 2: make(2, 2, 6), 3: make(3, 2, 1),
    };
    // plus1 bad, teams rule 2 = highest enemy stack (2 has 6, 3 has 1)
    assert.equal(chooseTarget(0, team[0], team), 2);
    // minus1 good, teams rule 2 = highest own team stack (1 has 8)
    assert.equal(chooseTarget(10, team[0], team), 1);
    // the user's own stack gets a 4 row bonus in supportive team rule 2
    const near = {
        0: make(0, 1, 6), 1: make(1, 1, 8), 2: make(2, 2, 1),
    };
    assert.equal(chooseTarget(10, near[0], near), 0);
    // bad with only teammates: rule 3 falls back to the user's own seat (0x4e45a0)
    const alone = { 0: team[0], 1: team[1] };
    assert.equal(chooseTarget(0, team[0], alone), null);       // rule 2 has no enemy target
    assert.equal(chooseTarget(2, team[0], alone), 0);          // rule 3 returns own seat
    assert.equal(chooseTarget(2, members[0], { 0: members[0] }), 0);
    // Only a completely empty room returns "no target" (0xffffffff).
    assert.equal(chooseTarget(2, make(0, 0, 0), {}), null);
    assert.equal(chooseTarget(0, make(0, 0, 0), {}), null);

    // Desktop rule bounds: lowest-stack starts at 20; highest-stack starts at 0/ -1.
    const full = make(1, 0, 20), meLow = make(0, 0, 1);
    assert.equal(chooseTarget(0, meLow, { 0: meLow, 1: full }, { rng: () => 0.9 }), null);
    assert.equal(chooseTarget(0, meLow, { 0: meLow, 1: full }, { rng: () => 0.1 }), 1);
    const zeros = { 0: make(0, 1, 0), 1: make(1, 2, 0) };
    assert.equal(chooseTarget(0, zeros[0], zeros, { rng: () => 0.9 }), null);
    assert.equal(chooseTarget(0, zeros[0], zeros, { rng: () => 0.1 }), 1);
});

test("Mirror does not get the supportive team self bonus (0x4e48f4)", () => {
    const make = (seat, team, height, mirror = 0) => {
        const field = new Field();
        for (let i = 0; i < height; i++) field.set(0, 19 - i, 1);
        return { seat, team, field, playing: true, mirror };
    };
    const members = { 0: make(0, 1, 6), 1: make(1, 1, 8) };
    assert.equal(chooseTarget(12, members[0], members, { rng: () => 0.9 }), 1);
});

test("triple adds the other targets before the chosen one (0x574ec0)", () => {
    const members = {
        0: { seat: 0, team: 1, playing: true }, 1: { seat: 1, team: 1, playing: true },
        2: { seat: 2, team: 2, playing: true }, 3: { seat: 3, team: 2, playing: true },
        4: { seat: 4, team: 2, playing: false },
    };
    assert.deepEqual(useTargets(2, 2, members[0], members, false), [1, 3, 2]);
    assert.deepEqual(useTargets(2, 2, members[0], members, true), [3, 2]);
    assert.deepEqual(useTargets(2, 1, members[0], members, true), [0, 1]);
    assert.deepEqual(useTargets(7, 2, members[0], members, false), [2]);
    assert.deepEqual(useTargets(17, 2, members[0], members, false), [2]);
    assert.deepEqual(useTargets(22, 2, members[0], members, false), [2]);
    // A non-team triple aimed at oneself does not add every opponent (0x57512b);
    // team mode still adds the target's team mates before the chosen target.
    assert.deepEqual(useTargets(2, 0, members[0], members, false), [0]);
    assert.deepEqual(useTargets(2, 0, members[0], members, true), [1, 0]);
});

test("pieces 7-10 and the ten tons exist with their colours and cells", () => {
    const shapes = [[7, 1, 61], [8, 2, 62], [9, 3, 63], [10, 3, 64]];
    for (const [type, count, colour] of shapes) {
        const piece = new Piece(type);
        const cells = [...cellsOf(piece.box)];
        assert.equal(cells.length, count);
        assert.ok(cells.every(([, , cell]) => cell === colour));
        assert.equal(piece.left, type === 8 || type === 9 ? 4 : 3);
    }
    const heavy = new Piece(TON10);
    assert.equal(heavy.heavy, true);
    assert.equal([...cellsOf(heavy.box)].length, 8);
    assert.ok([...cellsOf(heavy.box)].every(([, , cell]) => cell === 49));
    const play = new Play(new Field(), { moved() {} });
    play.begin();
    play.piece = heavy;
    assert.equal(play.act("clockwise"), false);
    assert.equal(play.act("counterclockwise"), false);
});

test("play keeps item cells and bombs in the next piece and through hold", () => {
    const field = new Field();
    const seen = [];
    const play = new Play(field, {
        moved() {}, held() {}, landed() {}, next() { seen.push(play.piece?.box.slice()); },
    }, 5, { items: true });
    play.begin();
    // Put an item cell and a bomb into queue[0] (the first next piece)
    assert.equal(play.putItem(5), true);
    assert.equal(play.putBomb(), true);
    const box = play.boxAt(0);
    const values = [...box].filter(Boolean);
    assert.ok(values.includes(ITEM_CELL + 5));
    assert.ok(values.includes(BOMB_CELL));
    assert.equal(values.filter((v) => v === ITEM_CELL + 5).length, 1);
    // Hold: swapping keeps the current piece's modifications? First next enters on lock.
    play.drop();
    play.update(200);
    assert.ok(seen.at(-1)?.includes(ITEM_CELL + 5));
    assert.ok([...play.piece.box].includes(BOMB_CELL));

    // Item 14 makes the next piece the ten tons.
    play.makeTon10();
    assert.equal(play.queue[0], TON10);
    const events = [];
    play.events.landed = (piece, landing) => events.push([piece.type, landing.ton10]);
    play.drop();                                    // locks the current (bomb) piece
    play.update(200);                               // enters ten tons
    assert.equal(play.piece.type, TON10);
    const before = cellsOfField(field).filter(([, , cell]) => cell === 49).length;
    play.drop();
    assert.equal(cellsOfField(field).filter(([, , cell]) => cell === 49).length, before);
    assert.deepEqual(events.at(-1), [TON10, true]);
});


test("a blocked ten-tons spawn stays in play instead of ending the game", () => {
    const field = new Field();
    for (let x = 3; x < 7; x++) field.set(x, -2, 5);
    const seen = { moved: 0, stuck: 0, landed: [] };
    const play = new Play(field, {
        moved() { seen.moved++; }, held() {}, stuck() { seen.stuck++; },
        landed(piece, landing) { seen.landed.push([piece.type, landing.ton10]); },
    }, 5, { items: true });
    play.enter(TON10, null, false);
    assert.ok(play.piece);
    assert.equal(play.piece.type, TON10);
    assert.equal(seen.stuck, 0);
    assert.equal(seen.moved, 1);
    // A normal piece colliding at spawn is still stuck.
    const normal = new Play(field, { moved() {}, held() {},
        stuck() { seen.stuck++; } });
    normal.enter(1, null, false);
    assert.equal(normal.piece, null);
    assert.equal(seen.stuck, 1);
});

test("the Happy Cube O takes no item cell, but takes a bomb", () => {
    const play = new Play(new Field(), { moved() {}, held() {}, landed() {} }, 5, { items: true });
    play.begin();
    play.happyQueue[0] = true;
    assert.equal(play.putItem(3), false);
    assert.equal(play.putBomb(), true);
    assert.ok(Array.from(play.boxAt(0)).includes(0x2e));
    assert.equal(play.putBomb(), true);
});

test("speedup and slow change gravity in Play", () => {
    const field = new Field();
    const play = new Play(field, { moved() {}, held() {}, landed() {} }, 5, { items: true });
    play.begin();
    const fall = (ms) => { play.fallen = 0; play.update(ms); };
    let row = play.piece.top;
    fall(999);
    assert.equal(play.piece.top, row);
    play.fast = true;                                // level 0 -> effective level 5: 262 ms
    play.fallen = 0;
    play.update(262);
    assert.equal(play.piece.top, row + 1);
});

test("BasicData carries the item count and all twelve slots", () => {
    const field = new Field();
    field.set(1, 19, 5);
    field.set(2, -1, 6);
    const member = { field, team: 1, rank: 255, lines: 7, combo: 2, items: [3, 10, 22] };
    const data = snapshot(member, 4, true, true);
    assert.equal(data._5, 4);                    // destination seat (wire _5)
    assert.equal(data.to, 2);                    // combo in the last byte (wire to)
    assert.equal(data._13, undefined);
    assert.equal(data._4, 3);
    assert.ok(data._6 instanceof Uint8Array);
    assert.equal(data._6.length, 12);
    assert.deepEqual(Array.from(data._6), [3, 10, 22, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    assert.equal(data._1, 1);
    assert.equal(data._2, 1);                    // exit reservation ("leaving")
    assert.equal(data._3, 1);
    assert.equal(data._11, 255);
    assert.equal(data._12, 7);
    assert.equal(data._7[19 * 10 + 1], 5);       // visible row 19, column 1
    assert.equal(data._8[(20 - 1) * 10 + 2], 6);  // hidden row -1, column 2
    const idle = snapshot({ ...member, items: [] }, 2, false, false);
    assert.equal(idle._4, 0);
    assert.equal(idle._2, 0);
    assert.equal(idle._7.every((cell) => cell === 0), true);
    // Pending tab turns are rotated back out for the wire (0x4e2cc0).
    const rotated = snapshot({ ...member, items: [10, 22, 3], turns: 1 }, 4, true, false);
    assert.deepEqual(Array.from(rotated._6), [3, 10, 22, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test("drop field ignores hidden cells and clears full rows after gravity", () => {
    const field = fieldWith([[0, -1, 5], [0, 18, 6], [1, 18, 7]]);
    for (let c = 0; c < 10; c++) field.set(c, 19, 3);
    const cleared = dropField(field);
    // Column 0 and 1 fall; hidden cells go; the full bottom row is cleared.
    assert.equal(cleared, 1);
    assert.equal(field.at(0, -1), 0);
    assert.equal(cellsOfField(field).length, 2);
});

test("a mirror in a team favours a team mate who has none", () => {
    const make = (seat, team, height, mirror = 0) => {
        const field = new Field();
        for (let i = 0; i < height; i++) field.set(0, 19 - i, 1);
        return { seat, team, field, playing: true, mirror };
    };
    const members = {
        0: make(0, 1, 10, 3000), 1: make(1, 1, 4, 0), 2: make(2, 1, 12, 3000),
    };
    assert.equal(chooseTarget(12, members[0], members, { rng: () => 0.9 }), 1);
    members[1].mirror = 3000;
    assert.equal(chooseTarget(12, members[0], members, { rng: () => 0.9 }), 2);
});

test("a Happy Cube bag roll marks its O and takes no item cell", () => {
    resetBag();
    const values = [0.01, 0.2, 0.5, 0.5, 0.5, 0.5, 0.5];
    const random = () => values.shift() ?? 0.5;
    const play = new Play(new Field(), { moved() {}, held() {}, landed() {} }, 5,
                          { items: true, happy: true, random });
    assert.equal(play.queue[0], 1);                 // the first bag's O became the cube
    assert.equal(play.happyQueue[0], true);
    assert.equal(play.happyUsed, true);
    play.happyQueue[0] = true;
    assert.equal(play.putItem(3), false);           // the Happy Cube takes no item
    play.begin();
    assert.equal(play.piece.happy, true);
    assert.equal([...cellsOf(play.piece.box)].every(([, , cell]) => cell === HAPPY_CELL), true);
});

test("Happy Cube needs the game-start roll and only comes once a game", () => {
    resetBag();
    const plain = new Play(new Field(), { moved() {}, held() {}, landed() {} }, 5,
                           { items: true, happy: false, random: () => 0 });
    assert.equal(plain.happyQueue.some(Boolean), false);
    plain.begin();
    assert.equal(plain.piece.happy, undefined);
    resetBag();
    const lucky = new Play(new Field(), { moved() {}, held() {}, landed() {} }, 5,
                           { items: true, happy: true, random: () => 0 });
    assert.equal(lucky.happyQueue.filter(Boolean).length, 1);
    assert.equal(lucky.happyUsed, true);
    for (let at = 0; at < 30; at++) {
        lucky.draw();
        assert.equal(lucky.drawnHappy, false);     // no second bag may roll it again
    }
});

test("the global 7-bag persists between games and across 7/11-type modes (0x4e7840)", () => {
    resetBag();
    const first = new Play(new Field(), { moved() {}, held() {}, landed() {} }, 5,
                           { random: () => 0 });
    assert.equal(first.queue.length, LOOKAHEAD);     // ten lookahead pieces kept ahead
    // bag [0..6]: draws 0..6 then 0,1,2, leaving [3,4,5,6]
    assert.deepEqual(first.queue, [0, 1, 2, 3, 4, 5, 6, 0, 1, 2]);
    const second = new Play(new Field(), { moved() {}, held() {}, landed() {} }, 5,
                            { random: () => 0 });
    assert.deepEqual(second.queue.slice(0, 4), [3, 4, 5, 6]);
    assert.deepEqual(second.queue.slice(4), [0, 1, 2, 3, 4, 5]);
    // A Painting game consumes whatever remains from the shared bag before refilling 11 types.
    resetBag();
    const painting = new Play(new Field(), { moved() {}, held() {}, landed() {} }, 5,
                              { types: 11, random: () => 0 });
    assert.deepEqual(painting.queue, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const normal = new Play(new Field(), { moved() {}, held() {}, landed() {} }, 5,
                            { types: 7, random: () => 0 });
    assert.equal(normal.queue[0], 10);                // leftover 11-type entry is consumed first
    resetBag();
});

test("item slots increase to twelve with the T20040 emblem", () => {
    assert.equal(itemSlots(new Set()), 6);
    assert.equal(itemSlots(new Set(["T20040"])), 12);
});

test("matrix cell list order is visible then hidden row-major on load (0x57ff50)", () => {
    const visible = new Uint8Array(200), hidden = new Uint8Array(200);
    visible[0 * 10 + 8] = 3;
    visible[5 * 10 + 1] = 4;
    hidden[0] = 5;                              // row -20, col 0
    hidden[19 * 10 + 9] = 6;                    // row -1, col 9
    const field = new Field();
    field.fill(visible, hidden);
    assert.deepEqual(field.orderedCells().map(({ column, row, cell }) => [column, row, cell]),
                     [[8, 0, 3], [1, 5, 4], [0, -20, 5], [9, -1, 6]]);
    const parts = new Field();
    setFieldParts(parts, visible, hidden);
    assert.deepEqual(parts.orderedCells().map(({ column, row, cell }) => [column, row, cell]),
                     [[8, 0, 3], [1, 5, 4], [0, -20, 5], [9, -1, 6]]);
});

test("twist, shift, drop and ten tons keep the matrix list order of survivors", () => {
    // A non-row-major insertion order stays in the same relative list order.
    const twisted = fieldWith([
        [9, 1, ITEM_CELL + 5], [0, 0, ITEM_CELL + 6], [4, -2, ITEM_CELL + 7],
    ]);
    twistField(twisted);
    assert.deepEqual(twisted.orderedCells().map(({ cell }) => cell - ITEM_CELL), [5, 6, 7]);
    assert.equal(twisted.at(0, 1), ITEM_CELL + 5);
    assert.equal(twisted.at(9, 0), ITEM_CELL + 6);
    assert.equal(twisted.at(3, -2), ITEM_CELL + 7);

    const shifted = fieldWith([
        [1, 10, ITEM_CELL + 5], [2, 11, ITEM_CELL + 6], [3, 19, ITEM_CELL + 7],
    ]);
    shiftDown(shifted, 2);
    assert.deepEqual(shifted.orderedCells().map(({ cell }) => cell - ITEM_CELL), [5, 6]);
    assert.equal(shifted.at(1, 12), ITEM_CELL + 5);
    assert.equal(shifted.at(2, 13), ITEM_CELL + 6);

    const dropped = fieldWith([
        [5, 5, ITEM_CELL + 1], [2, 19, ITEM_CELL + 3],
    ]);
    dropField(dropped);
    assert.deepEqual(dropped.orderedCells().map(({ cell }) => cell - ITEM_CELL), [1, 3]);
    assert.deepEqual(itemsInRows(dropped, [19]), [1, 3]);

    const crushed = fieldWith([
        [0, 10, 1], [1, 10, 2], [2, 10, 3], [5, 10, 4], [7, 10, 5], [8, 10, 6],
        [5, 5, 7], [0, 15, 8], [2, 16, 9],
    ]);
    tenTons(crushed, 4, 10);
    assert.deepEqual(crushed.orderedCells().map(({ cell }) => cell), [1, 2, 3, 6, 7, 8, 9]);

    const powered = fieldWith([[9, 19, 3], [1, 0, 4]]);
    powerField(powered);
    const powerOrder = powered.orderedCells().map(({ column, row }) => row * 10 + column);
    assert.deepEqual(powerOrder, [...powerOrder].sort((a, b) => a - b));
});

test("blast keeps old cells and appends new ones in its scan order (0x580810)", () => {
    const field = new Field();
    field.set(5, 10, 3);                         // existing cell at the centre
    blast(field, 5, 10, 2);
    // radius 2 keeps d 0 and 1; the old centre stays first, new d=1 cells follow dy/dx.
    assert.deepEqual(field.orderedCells().map(({ column, row }) => [column, row]), [
        [5, 10], [5, 9], [4, 10], [6, 10], [5, 11],
    ]);
    // Existing cells that are only recoloured do not move in the list.
    const repaint = fieldWith([[9, 19, 3], [2, 10, 5]]);
    blast(repaint, 2, 10, 1);
    assert.deepEqual(repaint.orderedCells().map(({ column, row }) => [column, row]).slice(0, 2),
                     [[9, 19], [2, 10]]);
});

test("item deletion walks the matrix list, not row-major order (0x57d6c0)", () => {
    const field = fieldWith([
        [4, 18, ITEM_CELL + 7], [1, 19, ITEM_CELL + 5], [3, 18, ITEM_CELL + 8],
    ]);
    assert.equal(deleteItemCells(field), 1);
    assert.equal(field.at(4, 18), ITEM_CELL + 7);
    assert.equal(field.at(1, 19), ITEM_GARBAGE);  // second in list order
    assert.equal(field.at(3, 18), ITEM_CELL + 8);
});

test("bombs go off in matrix list order and scan flattened hidden+visible rows (0x57d5e0, 0x5809f0)", () => {
    const field = new Field();
    field.set(5, 10, BOMB_LOW);                 // inserted first, so it goes off first
    field.set(2, 10, BOMB_LOW);
    let blasts = 0;
    const result = tickBombs(field, () => blasts++);
    assert.equal(result.exploded, true);
    assert.equal(blasts, 1);
    // Only the first (right) bomb goes off; its radius-3 blast erases the other at d=3.
    assert.equal(field.at(2, 10), 0);
    assert.equal(field.at(5, 10), 0);           // odd radius erases its centre
    assert.equal(field.at(4, 10), 3);           // (d=1 + 5 + 10)%7+1, centred on col 5

    const two = new Field();
    two.set(1, 5, BOMB_LOW);
    two.set(8, 15, BOMB_LOW);
    let count = 0;
    assert.equal(tickBombs(two, () => count++).exploded, true);
    assert.equal(count, 2);                     // 0x580810 runs per blast

    // 0x5809f0 scans a flat 400-cell buffer: dx=-1 at column 0 wraps to row 9, col 9.
    const wrapped = new Field();
    wrapped.set(0, 10, BOMB_LOW);
    wrapped.set(9, 9, BOMB_CELL);
    const info = explodeBomb(wrapped, 0, 10);
    assert.equal(info.radius, 4);               // the wrapped neighbour widens the blast
    assert.equal(info.centerX, 0);
    assert.equal(info.centerY, 10);             // its scan y is row+dy = 10, not the wrapped row
});


test("ten tons hard drop crushes from its current anchor, not the landing row (0x58031f)", async () => {
    const field = new Field();
    field.set(4, 10, 5);                // in crush columns 4..7
    field.set(5, 5, 6);                 // in crush columns 4..7
    field.set(8, 10, 7);                // outside crush columns
    const landed = [];
    const play = new Play(field, { moved() {}, landed(piece, landing) { landed.push([piece, landing]); } });
    play.enter(TON10);
    play.piece.active = true;
    const before = play.piece.top;
    const rows = field.landing(play.piece) - before;
    play.drop();
    const [piece, info] = landed.at(-1);
    assert.equal(info.ton10, true);
    assert.equal(info.hard, true);
    assert.equal(piece.top, before);    // still at its anchor, not the landing row
    assert.equal(info.hardRows, rows);  // offsetY 1 -> hardRows == rows
    assert.ok(rows > 0);
    tenTons(field, piece.left + 1, piece.top + 1);
    assert.equal(field.at(4, 10), 0);
    assert.equal(field.at(5, 5), 0);
    assert.equal(field.at(9, 19), 7);   // packed right then dropped
});
