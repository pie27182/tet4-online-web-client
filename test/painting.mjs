// Painting: the picture's colours, and the piece that is skipped. Facts: CTetMatrix_Shadow and
// CTetSceneManager_Shadow in Tet4.exe 1.3.4, and the original client under Wine.
import assert from "node:assert/strict";
import test from "node:test";

const noop = () => {};
globalThis.devicePixelRatio = 1;
globalThis.Worker = class { postMessage() {} terminate() {} };
globalThis.localStorage = { getItem: () => null, setItem: noop, removeItem: noop };
globalThis.addEventListener = noop;
globalThis.Audio = class { pause() {} play() { return Promise.resolve(); } };
globalThis.document = {
    documentElement: { lang: "" }, addEventListener: noop, removeEventListener: noop,
    createElement: () => ({ style: {}, dataset: {}, classList: { add: noop, toggle: noop },
                            append: noop, getContext: () => ({}) }),
    querySelector: () => null, querySelectorAll: () => [],
};

const { Board } = await import("../src/board.ts");
const { Room } = await import("../src/room.ts");
const { Field } = await import("../src/rules.ts");

/** A room without its screen; `me` and the like are getters in the class. */
const roomOf = (values) => Object.create(Room.prototype, Object.fromEntries(Object.entries(values)
    .map(([key, value]) => [key, { value, writable: true, enumerable: true }])));
const [UNPAINTED, MISPLACED, OUTSIDE] = [0x43, 0x42, 0x44];
const PICTURE = new Uint8Array(200);
PICTURE[190] = 7;
PICTURE[191] = 9;

/** A board that notes what it draws instead of drawing it. */
function board(painting) {
    const drawn = {}, layer = (name) => ({
        alpha: 1, clear() { drawn[name] = []; },
        drawCell(cell, size, x, y) { drawn[name].push([cell, x / size, y / size, this.alpha < 1]); },
    });
    const one = Object.assign(Object.create(Board.prototype), {
        size: 22, settled: layer("settled"), falling: layer("falling"), painting: false,
    });
    one.setTarget(PICTURE, painting);
    return { board: one, drawn };
}

test("before a game the picture is seen in its own colours", () => {
    const { board: one, drawn } = board(false);
    one.draw(new Field());
    assert.deepEqual(drawn.settled, [[7, 0, 19, false], [9, 1, 19, false]]);
});

test("in a game the picture is grey until a block takes its colour (0x570870)", () => {
    const { board: one, drawn } = board(true), field = new Field();
    field.set(1, 19, 3);
    field.set(2, 19, 3);
    one.draw(field);
    assert.deepEqual(drawn.settled,
                     [[UNPAINTED, 0, 19, false], [9, 1, 19, false], [MISPLACED, 2, 19, false]]);
});

test("the ghost is crossed out beside the picture, the piece is not (0x56fed0)", () => {
    const { board: one, drawn } = board(true);
    const box = Uint8Array.of(5, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    one.drawPiece({ box, left: 1, top: 3 }, 19);
    assert.deepEqual(drawn.falling, [[5, 1, 19, true], [OUTSIDE, 2, 19, true],
                                     [5, 1, 3, false], [5, 2, 3, false]]);
});

test("the hold key skips the piece in Painting and the others hear of it (0x56eeb0)", () => {
    const sent = [], effects = [];
    const box = Uint8Array.of(5, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    const play = { piece: { box, left: 3, top: 2 }, next() { this.piece = { box, left: 3, top: 0 }; },
                   act() { throw new Error("nothing is held in Painting"); } };
    const room = roomOf({
        modeLetter: "H", seat: 1, play, countdown: 0, painting: { finished: false },
        me: { skips: 4, board: { size: 22, effects: { add: (...one) => effects.push(one) } } },
        screen: { items: { hsv_skip: { animation: "skip" } } },
        report(name, values) { sent.push([name, values]); },
        updatePaintingUI() {}, drawPiece() {}, drawNext() {},
    });
    assert.equal(room.act("hold"), true);
    assert.deepEqual(sent, [["RoomOrderTypeSetSkipCountTetris", { seat: 1, _1: 5 }]]);
    assert.deepEqual(effects, [["skip", 0, 66, 44], ["skip", 0, 88, 44]]);
    assert.equal(play.piece.top, 0);
    room.me.skips = 999;
    assert.equal(room.act("hold"), false);
});
