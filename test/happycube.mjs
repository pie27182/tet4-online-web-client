import assert from "node:assert/strict";
import test from "node:test";

// room.js pulls in the visual modules; give them the few browser pieces they read at import time.
globalThis.devicePixelRatio = 1;
globalThis.Worker = class { postMessage() {} terminate() {} };
globalThis.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
globalThis.addEventListener = () => {};
const noop = () => {};
const context = {
    clearRect: noop, drawImage: noop, scale: noop, translate: noop, save: noop, restore: noop,
    rotate: noop, measureText: () => ({ width: 0 }), fillText: noop, set globalAlpha(value) {},
};
globalThis.document = {
    documentElement: { lang: "" }, addEventListener: noop, removeEventListener: noop,
    createElement: () => ({ style: { setProperty: noop }, dataset: {}, classList: { add: noop, toggle: noop },
                            append: noop, getContext: () => context }),
    querySelector: () => null, querySelectorAll: () => [],
};

const { Room } = await import("../site/room.js");
const { snapshot } = await import("../site/watch.js");
const { Field, HAPPY_CELL, HAPPY_FACE, Piece, cellsOf } = await import("../site/rules.js");

const happyBox = (mutate = null) => {
    const box = new Piece(1).box.map((cell) => cell ? HAPPY_CELL : 0);
    if (mutate) mutate(box);
    return box;
};

const makeRoom = (modeLetter = "N", painting = null) => {
    const field = new Field();
    const room = Object.create(Room.prototype);
    Object.assign(room, {
        modeLetter, painting, practising: false, happyGroup: null,
        field, awarded: [], plays: [], sends: [],
        play: { field },
        seat: 0,
        channel: { send: (name, values) => room.sends.push([name, values]) },
        lobby: { cubes: 5, screen: { text: (name, text) => room.sends.push(["text", name, text]) } },
        screen: { items: {
            hsv_gain_happycube: { animation: { play: (...args) => room.plays.push(["hsv_gain_happycube", ...args]) } },
            happyc_effect_f: { animation: { play: (...args) => room.plays.push(["happyc_effect_f", ...args]) } },
            hsv_happycube: { animation: { play: (...args) => room.plays.push(["hsv_happycube", ...args]) } },
        } },
        drawPoints() { this.pointsDrawn = (this.pointsDrawn ?? 0) + 1; },
        awardHappyCube(count = 1) {
            this.awarded.push(count);
            return Room.prototype.awardHappyCube.call(this, count);
        },
    });
    Object.defineProperty(room, "me", { get() { return { field: room.field, board: { draw() {} } }; } });
    return room;
};

const lockHappy = (room, left = 3, top = 18, mutate = null) => {
    const piece = { box: happyBox(mutate), left, top, happy: true };
    room.field.put(piece);
    room.trackHappyCube(piece);
    return piece;
};

const markers = (field) => Array.from(field.cells).filter(
    (cell) => cell === HAPPY_CELL || cell === HAPPY_FACE);

test("Happy Cube locks one face block; clearing both of its rows awards once", () => {
    const room = makeRoom();
    lockHappy(room);
    assert.equal(room.field.at(5, 18), HAPPY_FACE);
    assert.equal(room.field.at(4, 18), HAPPY_CELL);
    assert.equal(room.field.at(4, 19), HAPPY_CELL);
    assert.equal(room.field.at(5, 19), HAPPY_CELL);
    assert.equal(markers(room.field).length, 4);
    room.settleHappyGroup(true);                    // no lines removed yet
    assert.equal(room.happyGroup.active, true);
    assert.deepEqual(room.awarded, []);

    room.field.remove([18, 19]);
    room.settleHappyGroup(true);
    assert.equal(room.happyGroup, null);
    assert.deepEqual(room.awarded, [1]);
    assert.equal(markers(room.field).length, 0);
});

test("clearing only one row removes the tracker, turns the rest to O blocks and never awards", () => {
    const room = makeRoom();
    lockHappy(room);
    room.field.remove([18]);
    room.settleHappyGroup(true);
    assert.equal(room.happyGroup, null);
    assert.deepEqual(room.awarded, []);
    assert.equal(markers(room.field).length, 0);
    assert.equal(room.field.at(4, 19), 3);
    assert.equal(room.field.at(5, 19), 3);

    room.field.remove([19]);
    room.settleHappyGroup(true);
    assert.deepEqual(room.awarded, []);
});

test("a spin without lines keeps an intact Happy Cube tracked for a later clear", () => {
    const room = makeRoom();
    lockHappy(room);
    room.settleHappyGroup(true);                    // the gated call of a spin with no rows
    assert.equal(room.happyGroup.active, true);
    assert.equal(markers(room.field).length, 4);
    room.field.remove([18, 19]);
    room.settleHappyGroup(true);
    assert.deepEqual(room.awarded, [1]);
});

test("a non-line removal of a Happy block clears the group silently", () => {
    const room = makeRoom();
    lockHappy(room);
    room.field.set(4, 18, 0);                      // bomb, item or Ton10 removed one block
    room.settleHappyGroup(false);
    assert.equal(room.happyGroup, null);
    assert.deepEqual(room.awarded, []);
    assert.equal(markers(room.field).length, 0);
    assert.equal(room.field.at(5, 18), 3);
    room.field.remove([19]);
    room.settleHappyGroup(true);
    assert.deepEqual(room.awarded, []);
});

test("Painting awards when the whole Happy O footprint is inside the mask, then clears the tracker", () => {
    const mask = new Uint8Array(200);
    for (let row = 18; row <= 19; row++) for (let col = 4; col <= 5; col++) mask[row * 10 + col] = 1;
    const room = makeRoom("H", { mask });
    lockHappy(room);
    assert.deepEqual(room.awarded, [1]);
    assert.equal(room.happyGroup, null);
    assert.equal(markers(room.field).length, 0);
    assert.equal(room.field.at(5, 18), 3);          // the blocks stay as ordinary O blocks

    mask[19 * 10 + 5] = 0;
    const outside = makeRoom("H", { mask });
    lockHappy(outside);
    assert.deepEqual(outside.awarded, []);
    assert.equal(outside.happyGroup, null);
    assert.equal(markers(outside.field).length, 0);
    assert.equal(outside.field.at(4, 18), 3);
});

test("a bomb in a Happy O counts as the fourth block and still leaves three faces", () => {
    const room = makeRoom("Y");
    lockHappy(room, 3, 18, (box) => {
        // top-right is the face corner in the clean piece; overwrite the bottom-right instead
        box[2 + 4 * 1] = 0x2e;
    });
    assert.equal(room.field.at(5, 19), 0x2e);
    assert.equal(markers(room.field).length, 3);
    assert.equal(room.happyGroup.markers, 3);
    assert.equal(room.happyGroup.total, 4);
    room.settleHappyGroup(true);
    assert.equal(room.happyGroup.active, true);

    room.field.set(5, 19, 0);                       // the bomb alone goes off
    room.settleHappyGroup(false);
    assert.equal(room.happyGroup, null);
    assert.deepEqual(room.awarded, []);
    assert.equal(markers(room.field).length, 0);

    const clearing = makeRoom("Y");
    lockHappy(clearing, 3, 18, (box) => { box[2 + 4 * 1] = 0x2e; });
    clearing.field.remove([18, 19]);
    clearing.settleHappyGroup(true);
    assert.deepEqual(clearing.awarded, [1]);
});

test("the award plays the field burst and HUD effect, updates both counts and sends the event", () => {
    const room = makeRoom();
    Room.prototype.awardHappyCube.call(room, 1);
    assert.deepEqual(room.plays, [["hsv_gain_happycube", 0, 1], ["happyc_effect_f", 0, 1]]);
    assert.equal(room.lobby.cubes, 6);
    assert.equal(room.pointsDrawn, 1);
    assert.deepEqual(room.sends[0], ["Room_GaeaGameValueSvcKorToS",
        { values: [{ name: "HappyCubeEvent", value: 1, _2: "" }] }]);
    assert.deepEqual(room.sends.at(-1), ["text", "text_happycube_count", 6]);
});

test("snapshots sent to watchers replace Happy Cube markers with the ordinary O colour", () => {
    const field = new Field();
    const piece = { box: happyBox(), left: 3, top: 18 };
    field.put(piece);
    field.set(5, 18, HAPPY_FACE);
    const snap = snapshot({ field, items: [] }, 2, true, true);
    assert.equal(Array.from(snap._7).filter((cell) => cell === HAPPY_CELL || cell === HAPPY_FACE).length, 0);
    assert.equal(snap._7[18 * 10 + 4], 3);
    assert.equal(snap._7[18 * 10 + 5], 3);
});
