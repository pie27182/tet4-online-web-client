import assert from "node:assert/strict";
import test from "node:test";

// room.js pulls in the visual modules; give them the few browser pieces they read at import time.
globalThis.devicePixelRatio = 1;
const workers = [];
globalThis.Worker = class {
    constructor() { this.messages = []; workers.push(this); }
    postMessage(value) { this.messages.push(value); }
    terminate() {}
};
globalThis.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
globalThis.addEventListener = () => {};
globalThis.Audio = class {
    constructor(src) { this.src = src; this.paused = true; this.currentTime = 0; this.volume = 1; }
    pause() { this.paused = true; }
    play() { this.paused = false; return Promise.resolve(); }
};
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

const { Room } = await import("../src/room.ts");
const { Single } = await import("../src/single.ts");
const { Field, NOTHING, TON10 } = await import("../src/rules.ts");
const { tenTons, setFieldParts } = await import("../src/items.ts");

const own = (object, values) => {
    for (const [key, value] of Object.entries(values)) {
        Object.defineProperty(object, key, { value, writable: true, configurable: true, enumerable: true });
    }
    return object;
};

test("a Painting host who is out still sends ShadowTimeover when the rest finish", () => {
    const sent = [];
    const host = { seat: 0, state: 2, shadowDone: false };
    const one = { seat: 1, state: 1, shadowDone: true };
    const two = { seat: 2, state: 1, shadowDone: true };
    const room = own(Object.create(Room.prototype), {
        inGame: true, modeLetter: "H", practising: false, isHost: true,
        seat: 0, play: null, me: host, members: [host, one, two],
        participants: [host, one, two],
        painting: { deadline: 1000, timeoverSent: false, finished: false },
        send(name) { sent.push(name); },
    });
    room.tick(1000);                        // deadline reached, both survivors done
    assert.deepEqual(sent, ["RoomOrderTypeShadowTimeoverTetris"]);
    assert.equal(room.painting.timeoverSent, true);
});

test("stopPlay keeps the timing worker alive only for an active Painting round", () => {
    const workerRoom = own(Object.create(Room.prototype), {
        play: {}, inGame: true, modeLetter: "H", painting: {}, frozen: false,
        keys: { releaseAll() {} }, me: { board: { warn() {} } },
        screen: { items: {} }, drawPiece() {}, setGameEnd() {}, edge: {},
    });
    const worker = workers.at(-1);
    const before = worker.messages.length;
    workerRoom.stopPlay();
    assert.equal(worker.messages.length, before, "no stop message in Painting");
    assert.equal(workerRoom.play, null);
    workerRoom.inGame = false;
    worker.messages.length = 0;
    workerRoom.stopPlay();
    assert.deepEqual(worker.messages.at(-1), false);
});

test("local ten tons reports and crushes matrix anchor coordinates (left+1, top+1)", () => {
    const initial = [[3, 18, 5], [4, 18, 4], [4, 19, 2], [7, 19, 3], [8, 19, 6]];
    const setup = () => {
        const field = new Field();
        for (const [c, r, v] of initial) field.set(c, r, v);
        return field;
    };
    const expected = setup();
    tenTons(expected, 4, 19);               // piece left/top are 3/18; desktop uses 4/19
    const field = setup();
    const reports = [];
    const room = own(Object.create(Room.prototype), {
        modeLetter: "N", rules: "NNNNNNN", me: { landedOnce: true },
        play: { field }, board: { draw() {} }, items: [], participants: [],
        report(name, values) { reports.push([name, values]); },
        settleHappyGroup() {}, warn() {}, drawNumbers() {},
        withItems: false,
    });
    const board = { draw() {} };
    Room.prototype.landed.call(room, { board }, { type: TON10, left: 3, top: 18 },
        { rows: 0, hardRows: 0, lines: [], spin: 0, combo: 0, kind: NOTHING, ton10: true });
    assert.deepEqual(reports, [["Room_OrderTypeTon10Tetris", { _1: 4, _2: 19 }]]);
    assert.deepEqual(Array.from(field.cells), Array.from(expected.cells));
});

test("Dispel clears seven timers but leaves dark and mirror (0x4e3c43 case 0x14)", () => {
    const member = {
        speed: 100, slow: 200, shield: 300, reverse: 400, triple: 500,
        amplify: 600, blind: 6, dark: 1234, darkAmp: true, mirror: 500,
    };
    const room = own(Object.create(Room.prototype), {
        members: [member], me: null,
        isPlayingMember: () => true, updateItemVisuals() {}, playFieldAnim() {},
        screen: { items: {} },
    });
    Room.prototype.applyItemTo.call(room, member, 20, false);
    assert.equal(member.speed, 0);
    assert.equal(member.slow, 0);
    assert.equal(member.shield, 0);
    assert.equal(member.reverse, 0);
    assert.equal(member.triple, 0);
    assert.equal(member.amplify, 0);
    assert.equal(member.blind, 0);
    assert.equal(member.dark, 1234);
    assert.equal(member.darkAmp, true);
    assert.equal(member.mirror, 500);
});

test("Single Marathon gravity and shown/scoring level use lines/10; music changes at raw lines", () => {
    const shown = [];
    const single = own(Object.create(Single.prototype), {
        mode: 0, play: { level: 0 }, mainLevel: 0,
        showLevel() { shown.push(this.mainLevel); },
    });
    single.raiseLevel(5);                   // raw lines 5 changes the music track
    assert.equal(single.play.level, 0);
    assert.equal(single.mainLevel, 0);
    single.raiseLevel(14);                  // shown level 2: 792 ms per row, not level 14
    assert.equal(single.play.level, 1);
    assert.equal(single.mainLevel, 1);
    single.raiseLevel(80);
    assert.equal(single.play.level, 8);
    assert.equal(single.mainLevel, 8);
    assert.deepEqual(shown, [1, 8]);
});

test("room gravity keeps the stored high-water level and Painting stays fixed at 0", () => {
    const shown = [];
    const players = [{ state: 1, lines: 14 }, { state: 1, lines: 0 }];
    const room = own(Object.create(Room.prototype), {
        modeLetter: "N", play: { level: 0 }, mainLevel: 0,
        participants: players, playing: [],
        showLevel() { shown.push(this.mainLevel); },
    });
    room.refreshLevel();
    assert.equal(room.play.level, 1);
    assert.equal(room.mainLevel, 1);
    players[0].state = 2;                   // leader out: +0x224 does not go down
    room.refreshLevel();
    assert.equal(room.play.level, 1);
    assert.equal(room.mainLevel, 1);
    assert.deepEqual(shown, [1]);

    const painting = own(Object.create(Room.prototype), {
        modeLetter: "H", play: { level: 0 }, mainLevel: 0,
        participants: players, playing: [],
        showLevel() { throw new Error("Painting must not level up"); },
    });
    painting.refreshLevel();
    painting.raiseLevel(120);
    assert.equal(painting.play.level, 0);
    assert.equal(painting.mainLevel, 0);
});

test("SwitchMatrix sends shifted visible lists and SwitchResult precedes applying (0x5753c0, 0x576cb0)", () => {
    const sent = [], events = [];
    const me = { seat: 0, state: 1, items: [], field: new Field() };
    const target = { seat: 1, state: 1, items: [], field: new Field() };
    me.field.set(2, 0, 5);
    target.field.set(3, 4, 6);
    const room = own(Object.create(Room.prototype), {
        seat: 0, me, members: [me, target], withItems: true, practising: false,
        play: {}, isPlayingMember: (member) => member.state === 1 || member === me,
        report(name, values) { sent.push([name, values]); },
        applySwitchedField(member, visible) {
            events.push(["apply", member.seat, visible.length]);
            setFieldParts(member.field, visible, null);
        },
        updateItemVisuals() {}, drawPiece() {}, warn() {},
    });
    Room.prototype.startSwitch.call(room, 1);
    assert.equal(sent[0][0], "Room_OrderTypeSwitchMatrixTetris");
    assert.equal(sent[0][1]._0, 0);
    assert.equal(sent[0][1]._1, 1);
    assert.equal(sent[0][1]._2.length, 200);
    assert.equal(sent[0][1]._3.length, 200);
    assert.equal(sent[0][1]._2[7 * 10 + 2], 5); // own top row moved down to row 7
    assert.equal(sent[0][1]._3[7 * 10 + 3], 6); // target row 4 moved down to row 7

    sent.length = 0;
    const ownVisible = new Array(200).fill(0), targetVisible = new Array(200).fill(0);
    ownVisible[7 * 10 + 2] = 5;
    targetVisible[7 * 10 + 3] = 6;
    Room.prototype.receiveSwitchMatrix.call(room, {
        _0: 0, _1: 1, _2: ownVisible, _3: targetVisible,
    });
    assert.equal(sent[0][0], "Room_OrderTypeSwitchResultTetris");
    assert.equal(sent[0][1]._1.length, 200);
    assert.equal(sent[0][1]._1.every((cell) => cell === 0), true);
    assert.equal(sent[0][1]._2[7 * 10 + 3], 6); // sender takes target field
    assert.equal(events.at(-1)[0], "apply");
    assert.equal(sent[0][1]._2[7 * 10 + 3], me.field.at(3, 7));

    // Practice / non-playing state is ignored like 0x4e1000 (state 3).
    sent.length = 0; events.length = 0;
    me.state = 0; // practice member keeps isPlayingMember true via room callback
    Room.prototype.receiveSwitchMatrix.call(room, {
        _0: 0, _1: 1, _2: ownVisible, _3: targetVisible,
    });
    assert.equal(sent.length, 0);
    assert.equal(events.length, 0);
});

test("reflected Change reports ItemReflect first and leaves a 1 ms mirror timer (0x574e10, 0x4e2ef0)", () => {
    const sent = [];
    const me = { seat: 0, state: 1, items: [], field: new Field(), mirror: 3000, team: 0 };
    const attacker = { seat: 1, state: 1, items: [], field: new Field(), team: 0 };
    const room = own(Object.create(Room.prototype), {
        seat: 0, me, members: [me, attacker], withItems: true, practising: false,
        play: {}, isPlayingMember: (member) => member.state === 1,
        report(name, values) { sent.push([name, values]); },
        startSwitch(target) { sent.push(["switch", target]); },
        animateItem() {}, updateItemVisuals() {},
    });
    Room.prototype.triggerReflect.call(room, { from: 1, item: 7, timer: 0 });
    assert.deepEqual(sent.map(([name]) => name), [
        "Room_OrderTypeItemReflectTetris", "switch",
    ]);
    assert.deepEqual(sent[0][1], { _1: 1, _2: 7 });
    assert.equal(sent[1][1], 1);
    assert.equal(me.mirror, 1);

    // A dead original sender stops the reflection without consuming the timer.
    const dead = { seat: 2, state: 2, items: [], field: new Field(), team: 0 };
    const room2 = own(Object.create(Room.prototype), {
        seat: 0, me, members: [me, dead], withItems: true, practising: false,
        play: {}, isPlayingMember: (member) => member.state === 1,
        report() { throw new Error("must not report"); },
        startSwitch() { throw new Error("must not switch"); },
        animateItem() {}, updateItemVisuals() {},
    });
    me.mirror = 1234;
    Room.prototype.triggerReflect.call(room2, { from: 2, item: 7, timer: 0 });
    assert.equal(me.mirror, 1234);
});


test("landing sends PolyMinoPut, then GarbageSend, then CheckCollapse (0x580190, 0x4e3650, 0x4e35a0)", () => {
    const field = new Field();
    for (let x = 0; x < 10; x++) { field.set(x, 18, 5); field.set(x, 19, 5); }
    const reports = [];
    const me = { state: 1, field, lines: 0, combo: 0, blind: 0, landedOnce: true };
    const room = own(Object.create(Room.prototype), {
        modeLetter: "N", rules: "NNNNNNN", withItems: false, practising: false,
        me, members: [me], seat: 0, time: 0, play: null,
        participants: [{ state: 1 }, { state: 1 }, { state: 1 }],
        report(name, values) { reports.push([name, values]); },
        settleHappyGroup() {}, warn() {}, drawNumbers() {},
        addLines() {}, refreshLevel() {}, updateItemVisuals() {},
        attack(lines, kind) {
            if (!lines) return;
            this.report("Room_OrderTypeGarbageSendTetris", { _1: lines, _2: 0, _3: kind });
        },
    });
    room.play = { field, combo: 1, tally: { sent: 0, comboCount: 1 } };
    const board = { draw() {}, showLanded() {}, showLines() {}, showCombo() {} };
    Room.prototype.landed.call(room, { board }, { type: 0, happy: false, left: 3, top: 2, box: new Array(16).fill(0) },
        { rows: 2, hardRows: 2, hard: false, lines: [18, 19], spin: 0, combo: 1, kind: 1 });
    assert.deepEqual(reports.map(([name]) => name), [
        "Room_OrderTypePolyMinoPutTetris",
        "Room_OrderTypeGarbageSendTetris",
        "Room_OrderTypeCheckCollapseTetris",
    ]);
    assert.equal(reports[1][1]._1, 1);
});

test("the matrix tick runs before the item matrix clock and gamer timers (0x580bd0, 0x4e1a90)", () => {
    const order = [];
    const make = (piece, softDrop = undefined) => own(Object.create(Room.prototype), {
        play: { piece, update() { order.push("update"); return false; } },
        keys: { update() { order.push("keys"); }, softDrop: () => softDrop },
        withItems: true, modeLetter: "N", countdown: 0, frozen: false,
        time: 0, last: 0,
        tickNextClose() {}, drawTime() {},
        tickMatrixClock() { order.push("matrix"); },
        tickItemTimers() { order.push("items"); },
    });
    const active = make({ active: true });
    Room.prototype.tick.call(active, 16);
    assert.deepEqual(order, ["keys", "update", "matrix", "items"]);

    // While the spawn freeze is running and Down is not held, 0x580c37 returns
    // before the bomb/dark clock; the gamer timers still run.
    order.length = 0;
    Room.prototype.tick.call(make({ active: false }), 16);
    assert.deepEqual(order, ["keys", "update", "items"]);

    // Held Down wakes the piece in 0x6594ce and runs the matrix clock that frame.
    order.length = 0;
    Room.prototype.tick.call(make({ active: false }, 33), 16);
    assert.deepEqual(order, ["keys", "update", "matrix", "items"]);
});

test("the countdown frame starts nothing; the first piece spawns on the next matrix tick (0x4e29e0, 0x580bd0)", () => {
    const order = [];
    const room = own(Object.create(Room.prototype), {
        play: {
            begin() { order.push("begin"); },
            update() { order.push("update"); return false; },
            piece: null,
        },
        keys: { update() { order.push("keys"); }, softDrop: () => undefined },
        withItems: false, modeLetter: "N", countdown: 1, frozen: false,
        time: 0, last: 10, inGame: true, practicing: false,
        tickNextClose() {}, drawTime() {},
        report(name) { order.push(name); },
    });
    Room.prototype.tick.call(room, 11);
    assert.equal(room.countdown <= 0, true);
    assert.deepEqual(order, ["RoomOrderTypePostGameStartTetris"]);
    order.length = 0;
    Room.prototype.tick.call(room, 27);
    assert.deepEqual(order, ["keys", "update"]);
});
