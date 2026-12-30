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
const { tenTons } = await import("../src/items.ts");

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
