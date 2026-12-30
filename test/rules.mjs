import assert from "node:assert/strict";
import test from "node:test";
import { Keys } from "../src/keys.ts";
import { Play } from "../src/play.ts";
import {
    Field, GARBAGE, MOST_LEVEL, NOTHING, Piece, T, cellsOf, fallTime,
    holdLimit, kindOf, levelOf, sent, sentByCombo,
} from "../src/rules.ts";

test("pieces keep the original order, colours and spawn places", () => {
    const colours = Array.from({ length: 7 }, (_, type) => {
        const piece = new Piece(type);
        assert.equal(piece.left, 3);
        assert.equal(piece.top, -2);
        assert.equal([...cellsOf(piece.box)].length, 4);
        return [...cellsOf(piece.box)][0][2];
    });
    assert.deepEqual(colours, [7, 3, 5, 2, 6, 1, 4]);        // T, O, I, L, J, Z, S
});

test("turns try all five kicks in order", () => {
    const turned = [...new Piece(0).turned(true)];
    assert.deepEqual(turned.map(({ number }) => number), [0, 1, 2, 3, 4]);
    assert.equal(turned[0].rotation, 1);
    const square = new Piece(1), before = [...cellsOf(square.box)]
        .map(([x, y]) => [square.left + x, square.top + y]).sort().join(";");
    for (const turnedSquare of square.turned(true)) {
        const after = [...cellsOf(turnedSquare.box)]
            .map(([x, y]) => [turnedSquare.left + x, turnedSquare.top + y]).sort().join(";");
        assert.equal(after, before);                        // the square does not move
    }
});

test("clears are numbered and chained like 0x4e1cd0", () => {
    assert.equal(kindOf(0, 0, false), NOTHING);
    assert.equal(kindOf(0, 1, false), 12);
    assert.equal(kindOf(0, 2, false), 11);
    assert.deepEqual([1, 2, 3, 4].map((lines) => kindOf(lines, 0, false)), [0, 1, 2, 3]);
    assert.equal(kindOf(4, 0, true), 4);
    assert.equal(kindOf(3, 0, true), 2);
    assert.deepEqual([1, 2, 3].map((lines) => kindOf(lines, 2, false)), [5, 6, 7]);
    assert.deepEqual([1, 2, 3].map((lines) => kindOf(lines, 2, true)), [8, 9, 10]);
    assert.equal(kindOf(1, 1, false), 13);
    assert.equal(kindOf(1, 1, true), 14);
});

test("the sent-line tables follow 0x6433c8 and 0x6433e4", () => {
    const two = [0, 1, 2, 4, 5, 2, 4, 6, 3, 5, 7, 0, 0, 2, 3];
    const six = [0, 0, 1, 2, 3, 1, 2, 3, 2, 3, 4, 0, 0, 1, 2];
    for (let kind = 0; kind < two.length; kind++) {
        assert.equal(sent(kind, 2, 0), two[kind]);
        assert.equal(sent(kind, 6, 0), six[kind]);
        assert.equal(sent(kind, 5, 0), six[kind]);
    }
    assert.equal(sent(1, 0, 0), 0);                          // outside 2..6 players sends none
    assert.equal(sent(1, 1, 0), 0);
    assert.equal(sent(1, 7, 0), 0);
    assert.equal(sentByCombo(5, 1, 0), 0);
    assert.equal(sentByCombo(5, 7, 0), 0);
});

test("DAS 0 sends left/right twelve times on the initial press (0x6595c4)", () => {
    const actions = [];
    const keys = new Keys((action) => actions.push(action), { speeds: { das: 0, arr: 33, sdf: 33 } });
    keys.press({ code: "ArrowLeft" });
    assert.equal(actions.length, 12);
    keys.release({ code: "ArrowLeft" });
    actions.length = 0;
    keys.press({ code: "ArrowUp" });
    assert.equal(actions.length, 1);
});

test("a failed CCW turn leaves kick index 5 (0x4e6ae0)", () => {
    const full = new Field();
    const play = new Play(full, { moved() {}, held() {}, landed() {}, stuck() {} });
    play.enter(0, null, false);
    for (let row = -20; row < 20; row++) for (let col = 0; col < 10; col++) full.set(col, row, 1);
    play.piece.turn = 2;
    assert.equal(play.turn(false), false);
    assert.equal(play.piece.turn, 5);
    assert.equal(play.field.spin(play.piece), 0);       // failed CCW is not a rotation
    play.piece.turn = 2;
    assert.equal(play.turn(true), false);
    assert.equal(play.piece.turn, 2);
});


test("Painting small shapes use their exact 0x643550 kick tables", () => {
    // Type 8, horizontal domino at the wall: try 1 moves up rather than left.
    const field = new Field();
    field.set(1, 6, 1);
    const play = new Play(field, { moved() {}, held() {}, landed() {}, stuck() {} });
    play.enter(8, null, false);
    const piece = play.piece;
    piece.left = 0; piece.top = 5;
    assert.equal(play.turn(true), true);
    assert.deepEqual([piece.left, piece.top, piece.rotation], [0, 4, 1]);
    // Type 10's kick 3/4 offsets, which differ from the usual three-wide table.
    const turned = [...new Piece(10).turned(true)].map(({ left, top }) =>
        [left - new Piece(10).left, top - new Piece(10).top]);
    assert.deepEqual(turned,
        [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]);
    // The single block has only (1,1) in all rotations.
    const single = new Piece(7);
    for (const one of single.turned(true)) {
        assert.equal(one.left, single.left);
        assert.equal(one.top, single.top);
    }
});

test("a successful turn sets rotated, and horizontal/gravity moves clear it", () => {
    const play = new Play(new Field(), { moved() {}, held() {}, landed() {}, stuck() {} });
    play.enter(T, null, false);
    const piece = play.piece;
    piece.active = true;
    assert.equal(piece.rotated, false);
    assert.equal(play.turn(true), true);
    assert.equal(piece.rotated, true);
    assert.equal(play.move(-1), true);
    assert.equal(piece.rotated, false);
    assert.equal(play.turn(true), true);
    assert.equal(piece.rotated, true);
    assert.equal(play.down(), true);
    assert.equal(piece.rotated, false);
});

test("sent seconds use the original float32 multipliers (0x4e2110, 0x4e22e0)", () => {
    // kind 4 for two players is a back-to-back tetris: 5 base lines.
    assert.equal(sent(4, 2, 59), 5);
    assert.equal(sent(4, 2, 60), 5);                        // 5 * 1.1f = 5.5000001
    assert.equal(sent(4, 2, 74.999), 5);
    assert.equal(sent(4, 2, 75), 6);                        // 5 * 1.2f = 6.0000002
    assert.equal(sent(4, 2, 90), 6);                        // 5 * 1.3f = 6.4999998
    assert.equal(sent(4, 2, 105), 6);                       // 5 * 1.4f = 6.9999999, not 7
    assert.equal(sent(4, 2, 120), 7);                       // 5 * 1.5 = 7.5
    assert.equal(sent(4, 2, 135), 8);                       // 5 * 1.6f = 8.0000001
    assert.equal(sent(4, 2, 999), 8);                       // capped at 1.6
    assert.equal(sent(10, 2, 105), 9);                      // 7 * 1.4f = 9.7999997
    assert.equal(sent(10, 2, 135), 11);                     // 7 * 1.6f = 11.2000002
    assert.equal(sentByCombo(10, 2, 105), 5);               // 4 * 1.4f = 5.5999999
    assert.equal(sentByCombo(10, 2, 135), 6);               // 4 * 1.6f = 6.4000001
    assert.equal(sentByCombo(2, 2, 0), 0);
    assert.equal(sentByCombo(3, 2, 0), 1);
    assert.equal(sentByCombo(4, 2, 0), 1);
    assert.equal(sentByCombo(20, 2, 0), 4);                 // count clamps at ten
});

test("falling times and levels match 0x4c0880", () => {
    const times = [1000, 792, 617, 472, 355, 262, 189, 134, 93, 64, 42, 28, 18, 11, 7];
    times.forEach((ms, level) => assert.equal(fallTime(level), ms));
    assert.equal(fallTime(-1), 1239);                       // slow item at level 0: (0.807)^-1
    assert.equal(MOST_LEVEL, 14);
    assert.equal(levelOf(0), 0);
    assert.equal(levelOf(139), 13);
    assert.equal(levelOf(140), 14);
    assert.equal(levelOf(10000), 14);
});

test("hold limits come from the room options and the item (0x591b40, 0x591bd0)", () => {
    assert.equal(holdLimit("NNNNNNN"), 5);
    assert.equal(holdLimit("NNNNNPN"), 6);
    assert.equal(holdLimit("NNNNNSN"), 7);
    assert.equal(holdLimit("NNNNNPN", true), 0xFFFFFFFF);
    assert.equal(holdLimit("NNNNNSN", true), 0xFFFFFFFF);
    assert.equal(holdLimit(""), 5);

    const events = { moved() {}, held() {}, landed() {} };
    const play = new Play(new Field(), events, holdLimit("NNNNNSN"));
    play.begin();
    // The first hold stores the piece and is free; the limit counts swaps (0x57c25e).
    for (let count = 0; count < 8; count++) {
        assert.equal(play.hold(), true);
        play.drop();
        play.update(200);
        play.update(1);
    }
    assert.equal(play.holds.used, 7);
    assert.equal(play.hold(), false);
});

test("hold redraws after the held piece and swap counter update (0x57c100/vf18)", () => {
    const seen = [];
    const play = new Play(new Field(), {
        moved() {}, landed() {},
        held() {
            seen.push({ used: play.holds.used, held: play.held, box: Array.from(play.heldBox) });
        },
    });
    play.begin();
    const first = play.piece.type;
    assert.equal(play.hold(), true);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].used, 0);                    // storing the first piece is free
    assert.equal(seen[0].held, first);
    assert.deepEqual(seen[0].box, Array.from(new Piece(first).box));

    play.drop();
    play.update(1);
    const second = play.piece.type;
    assert.equal(play.hold(), true);
    assert.equal(seen.length, 2);
    assert.equal(seen[1].used, 1);                    // swapping increments before the redraw
    assert.equal(seen[1].held, second);
    assert.deepEqual(seen[1].box, Array.from(new Piece(second).box));
});

test("held pieces are stored in rotation 0 (0x57c1d2)", () => {
    const play = new Play(new Field(), { moved() {}, held() {}, landed() {} });
    play.begin();
    const piece = play.piece;
    assert.equal(play.act("clockwise"), true);
    assert.equal(piece.rotation, 1);
    assert.equal(play.hold(), true);
    assert.equal(play.held, piece.type);
    assert.deepEqual(Array.from(play.heldBox), Array.from(new Piece(piece.type).box));
});

test("pieces 8 and 9 turn in a 2 by 2 box (0x4e6700)", () => {
    const domino = new Piece(8);
    const [turned] = [...domino.turned(true)];
    assert.deepEqual([...cellsOf(turned.box)].map(([x, y]) => [x, y]), [[1, 0], [1, 1]]);
});

test("soft drop passes the configured SDF to gravity (0x6593a6)", () => {
    const keys = new Keys(() => {}, { speeds: { sdf: 5 } });
    assert.equal(keys.softDrop(), undefined);
    keys.press({ code: "ArrowDown" });
    assert.equal(keys.softDrop(), 5);
    keys.release({ code: "ArrowDown" });
    assert.equal(keys.softDrop(), undefined);

    const play = new Play(new Field(), { moved() {}, held() {}, landed() {} });
    const held = new Keys((action) => play.act(action), { speeds: { sdf: 5 } });
    held.press({ code: "ArrowDown" });
    play.begin();
    let row = play.piece.top;
    play.update(1, held.softDrop());                        // first update drops one row
    assert.equal(play.piece.top, row + 1);
    row = play.piece.top;
    play.update(4, held.softDrop());
    assert.equal(play.piece.top, row);                      // 5 ms has not passed yet
    play.update(1, held.softDrop());
    assert.equal(play.piece.top, row + 1);
});

test("lock starts at first contact below row zero and resets on ground moves (0x4e70f0, 0x57c620)", () => {
    const play = new Play(new Field(), { moved() {}, landed() {} });
    play.enter(T);
    const piece = play.piece;
    piece.active = true;
    piece.top = play.field.landing(piece);
    play.update(500);                                        // first contact does not spend the delay
    assert.equal(piece.ground, 0);
    for (let count = 0; count < 15; count++) {
        play.update(499);
        assert.equal(play.move(count % 2 ? 1 : -1), true);
    }
    assert.equal(piece.delays, 15);
    piece.ground = 400;
    assert.equal(play.move(1), true);                        // 16th ground move: 0x57c620 stores LOCK_TIME
    assert.equal(piece.ground, 0);
    assert.equal(piece.delays, 500);
    play.update(1);
    assert.equal(play.piece, null);
});

test("a hold swap keeps the floor markers but 57fd20 clears contact and lock counters", () => {
    const field = new Field();
    const play = new Play(field, { moved() {}, held() {}, landed() {} });
    play.enter(T);
    const piece = play.piece;
    play.held = T;
    piece.top = 1;
    piece.active = true;
    play.mayHold = true;
    for (let x = 0; x < 10; x++) field.set(x, 3, GARBAGE);
    play.update(1);
    play.update(499);
    assert.equal(piece.ground, 499);
    assert.equal(play.hold(), true);
    const held = play.piece;
    assert.equal(held.lowest, 2);
    assert.equal(held.grounded, true);
    assert.equal(held.ground, 0);
    assert.equal(held.delays, 0);
    play.update(1);
    assert.equal(held.grounded, false);
    assert.equal(held.ground, 0);
});

test("holding Down through a lock accelerates the next piece without a new keydown", () => {
    const play = new Play(new Field(), { moved() {}, landed() {} });
    const keys = new Keys((action) => play.act(action), { speeds: { sdf: 5 } });
    play.begin();
    keys.press({ code: "ArrowDown" });
    play.drop();
    play.update(1, keys.softDrop());
    const row = play.piece.top;
    play.update(1, keys.softDrop());
    assert.equal(play.piece.top, row + 1);
});

test("a T turned into its place spins at three corners, mini from kicks 2 and 3", () => {
    const field = new Field();
    field.set(3, -2, 5);
    field.set(5, -2, 5);
    field.set(3, 0, 5);
    const piece = { type: T, left: 3, top: -2, rotation: 0, turn: 1, rotated: true };
    assert.equal(field.spin(piece), 2);
    assert.equal(field.spin({ ...piece, turn: 2 }), 1);
    assert.equal(field.spin({ ...piece, turn: 3 }), 1);
    assert.equal(field.spin({ ...piece, turn: 2, rotation: 2 }), 2);
    assert.equal(field.spin({ ...piece, turn: 4 }), 2);
    assert.equal(field.spin({ ...piece, turn: 5 }), 2);     // full spin, never mini
    assert.equal(field.spin({ ...piece, rotated: false }), 0);
    assert.equal(field.spin({ ...piece, turn: 0 }), 0);
    assert.equal(field.spin({ ...piece, type: 1 }), 0);
    field.set(3, 0, 0);
    assert.equal(field.spin(piece), 0);                     // only two corners blocked
});

test("garbage rises from below and reports a cell leaving the top", () => {
    const field = new Field();
    assert.equal(field.rise(4), true);
    for (let column = 0; column < 10; column++) {
        assert.equal(field.at(column, 19), column === 4 ? 0 : GARBAGE);
    }
    field.set(2, -19, 3);
    assert.equal(field.rise(4), true);
    assert.equal(field.at(2, -20), 3);                      // rows move up
    assert.equal(field.at(2, -19), 0);
    assert.equal(field.rise(4), false);                     // now that cell leaves the top
    assert.equal(field.at(2, -20), 0);
});

test("the field collision mask separates bounds from occupied cells (0x57bf40)", () => {
    const field = new Field();
    field.set(4, 1, 3);
    assert.equal(field.collision({ box: new Piece(T).box, left: 3, top: 0 }), 2);
    assert.equal(field.collision({ box: new Piece(T).box, left: -1, top: 0 }), 1);
    field.set(0, 1, 3);
    assert.equal(field.collision({ box: new Piece(T).box, left: -1, top: 0 }), 3);
    assert.equal(field.collision({ box: new Piece(T).box, left: 3, top: 5 }), 0);
});

test("a LineUp row pushes the falling piece up once, and bounds end it (0x57f470)", () => {
    const field = new Field();
    const play = new Play(field, { moved() {}, landed() {}, stuck() { stuck++; } });
    let stuck = 0;
    play.enter(T);
    const piece = play.piece;
    piece.left = 3; piece.top = 18;
    // Fill row 19 with garbage so the new line collides with the piece after the shift.
    for (let x = 0; x < 10; x++) field.set(x, 18, GARBAGE);
    field.set(3, 17, GARBAGE);
    play.riseRow(new Uint8Array(10).fill(GARBAGE));
    assert.equal(piece.top, 17);
    assert.equal(stuck, 0);
    const top = new Field();
    const ends = new Play(top, { moved() {}, landed() {}, stuck() { stuck++; } });
    ends.enter(T);
    ends.piece.top = -1;
    top.set(0, -20, GARBAGE);
    ends.riseRow(new Uint8Array(10).fill(GARBAGE));
    assert.equal(ends.over, true);
    assert.equal(stuck, 1);
});

test("hard drop carries the key's hard flag even when the piece moved no rows", () => {
    const seen = [];
    const play = new Play(new Field(), { moved() {}, landed(_, landing) { seen.push(landing); } });
    play.enter(1);
    play.piece.active = true;
    play.piece.top = play.field.landing(play.piece);
    play.drop();
    assert.equal(seen.at(-1).rows, 0);
    assert.equal(seen.at(-1).hard, true);
    play.update(500);                               // spawn freeze ends on this tick
    const gravity = [];
    const down = new Play(new Field(), { moved() {}, landed(_, landing) { gravity.push(landing); } });
    down.enter(1);
    down.piece.active = true;
    down.piece.top = down.field.landing(down.piece);
    down.update(500);                               // first contact starts the lock delay
    down.update(500);
    assert.equal(gravity.at(-1).hard, false);
});

test("normal lock keeps hidden cells; blocked spawn and hold use 0x57f2b0 visible-only placement", () => {
    const locked = new Field();
    const landing = new Play(locked, { moved() {}, landed() {}, stuck() {} });
    landing.enter(T);
    landing.land();
    assert.equal(locked.at(4, -2), 7);
    assert.equal(locked.at(3, -1), 7);
    assert.equal(locked.at(6, -1), 0);

    // Blocked spawn: 0x57fd20 -> 0x57f2b0 drops spawn cells above row 0.
    const spawnField = new Field();
    spawnField.set(4, -1, 5);
    let stuck = 0;
    const spawn = new Play(spawnField, { moved() {}, held() {}, landed() {}, stuck() { stuck++; } });
    spawn.enter(T);
    assert.equal(spawn.piece, null);
    assert.equal(stuck, 1);
    assert.equal(spawnField.at(4, -1), 5);
    assert.equal(spawnField.at(4, -2), 0);
    assert.equal(spawnField.at(3, -1), 0);
    assert.equal(spawnField.at(5, -1), 0);
    // putVisible also skips hidden rows directly, while put writes them.
    const field = new Field();
    field.putVisible({ box: new Piece(T).box, left: 3, top: -2 });
    assert.equal([...field.cells].some(Boolean), false);
    field.put({ box: new Piece(T).box, left: 3, top: -2 });
    assert.equal(field.at(4, -2), 7);

    // Blocked hold swap: 0x57c100 -> 0x57fd20 -> 0x57f2b0.
    const holdField = new Field();
    let heldStuck = 0;
    const held = new Play(holdField, { moved() {}, held() {}, landed() {}, stuck() { heldStuck++; } });
    held.enter(T);
    held.mayHold = true;
    held.held = 1;
    held.heldBox = new Piece(1).box;
    holdField.set(4, -2, 6);
    assert.equal(held.hold(), true);
    assert.equal(held.piece, null);
    assert.equal(heldStuck, 1);
    assert.equal(holdField.at(4, -2), 6);
    assert.equal(holdField.at(4, -1), 0);
    assert.equal(holdField.at(5, -2), 0);
});

test("hard drop T-spin requires the landing row (0x580190); a grounded hard drop still spins", () => {
    const setup = () => {
        const field = new Field();
        field.set(3, 0, GARBAGE);
        field.set(5, 0, GARBAGE);
        field.set(3, 2, GARBAGE);
        field.set(4, 2, GARBAGE);           // support under the T
        return field;
    };
    const above = setup(), seenAbove = [];
    const playA = new Play(above, { moved() {}, landed(_, info) { seenAbove.push(info.spin); } });
    playA.enter(T);
    Object.assign(playA.piece, { left: 3, top: -2, rotation: 0, rotated: true, turn: 2 });
    playA.drop();
    assert.equal(seenAbove.at(-1), 0);

    const grounded = setup(), seenGrounded = [];
    const playB = new Play(grounded, { moved() {}, landed(_, info) { seenGrounded.push(info.spin); } });
    playB.enter(T);
    Object.assign(playB.piece, { left: 3, top: 0, rotation: 0, rotated: true, turn: 2 });
    playB.drop();
    assert.equal(seenGrounded.at(-1), 1);
});

test("SDF 0 drops at most 32 rows in one tick (0x6593f7)", () => {
    const field = new Field();
    const play = new Play(field, { moved() {}, landed() {} });
    play.enter(T);
    play.piece.active = true;
    play.piece.top = -18;
    play.update(1, 0);
    assert.equal(play.piece.top, 14);
    play.update(1, 0);
    assert.equal(play.piece.top, 18);
});
