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
const { snapshot, Watch } = await import("../src/watch.ts");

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
        send(name) { sent.push(name); }, tell() {},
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

test("BasicData reads destination from _5 and combo from the last byte (0x431350, 0x4e3120)", () => {
    const field = new Field();
    const board = { items: { random: { element: { hidden: false } } }, draws: 0, draw() { this.draws++; } };
    const who = { seat: 1, state: 0, field, board, items: [], turns: 2 };
    const room = own(Object.create(Room.prototype), {
        seat: 2, inGame: true, withItems: true,
        setTeam(seat, team) { this.teamSet = [seat, team]; },
        itemLimit: () => 6,
        updateItemVisuals() {},
        rank() {}, drawButtons() {},
    });
    const visible = new Uint8Array(200), hidden = new Uint8Array(200);
    visible[10] = 7;
    hidden[19 * 10 + 3] = 6;                    // hidden row -1, column 3
    const items = new Uint8Array(12);
    items[0] = 3; items[1] = 10;
    const message = {
        _1: 1, _2: 0, _3: 3, _4: 2, _5: 2, _6: items, _7: visible, _8: hidden,
        _11: 255, _12: 5, to: 4,
    };
    Room.prototype.receive.call(room, who, message);
    assert.deepEqual(room.teamSet, [1, 3]);
    assert.equal(who.state, 1);
    assert.equal(who.lines, 5);
    assert.equal(who.combo, 4);
    assert.equal(who.field.at(0, 1), 7);
    assert.equal(who.field.at(3, -1), 6);
    assert.equal(who.field.cells[19 * 10 + 3], 6);
    assert.deepEqual(who.items, [3, 10]);
    assert.equal(who.turns, 0);
    assert.equal(board.items.random.element.hidden, true);
    assert.equal(board.draws, 1);

    // Old wrong layout (destination in the last byte) must not be accepted.
    const untouched = { seat: 1, state: 0, field: new Field(), board, items: [] };
    Room.prototype.receive.call(room, untouched, { ...message, _5: 5, to: 2 });
    assert.equal(untouched.state, 0);
    assert.equal(untouched.lines, undefined);
});

test("remote Combo updates the sender's max combo from the wire count (0x4e0d90)", () => {
    const shown = [], said = [];
    const remote = { seat: 1, combo: 0, maxCombo: 0xff,
                     board: { showCombo(count) { shown.push(count); } } };
    const room = own(Object.create(Room.prototype), {
        seat: 0, members: [null, remote],
        say(...args) { said.push(args); },
    });
    const handlers = room.handlers;
    handlers.Room_OrderTypeComboTetris({ seat: 1, _1: 4, _2: 2 });
    assert.equal(remote.combo, 4);              // stored raw like +0x92c
    assert.equal(remote.maxCombo, 4);           // +0x92d
    assert.equal(shown.at(-1), 4);
    assert.equal(said.at(-1)[1], 2);
    handlers.Room_OrderTypeComboTetris({ seat: 1, _1: 2, _2: 0 });
    assert.equal(remote.combo, 4);              // only rises
    assert.equal(remote.maxCombo, 4);
    handlers.Room_OrderTypeComboTetris({ seat: 1, _1: 7, _2: 3 });
    assert.equal(remote.combo, 7);
    assert.equal(remote.maxCombo, 7);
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

test("share sends leave-reservation state in _2, destination in _5 and combo in to", () => {
    const field = new Field();
    const me = { seat: 0, state: 1, field, team: 1, lines: 3, combo: 5, items: [7, 8], turns: 1 };
    const target = { seat: 2 };
    const sent = [];
    const room = own(Object.create(Room.prototype), {
        seat: 0, me, members: [me, null, target], inGame: true, leaving: true, practising: false,
        send(name, values) { sent.push([name, values]); },
    });
    Room.prototype.share.call(room, 2);
    assert.equal(sent.length, 1);
    assert.equal(sent[0][0], "Room_OrderTypeBasicDataTetris");
    const values = sent[0][1];
    assert.equal(values._1, 1);
    assert.equal(values._2, 1);
    assert.equal(values._5, 2);
    assert.equal(values.to, 5);
    assert.deepEqual(Array.from(values._6).slice(0, 3), [8, 7, 0]);
    room.leaving = false;
    sent.length = 0;
    Room.prototype.share.call(room, 2);
    assert.equal(sent[0][1]._2, 0);
});

test("non-team self-target triple sends only to the caster (0x57512b)", () => {
    const me = { seat: 0, state: 1, team: 0, items: [12], turns: 0, amplify: 0, triple: 3000,
                 field: new Field() };
    const one = { seat: 1, state: 1, team: 0, field: new Field() };
    const two = { seat: 2, state: 1, team: 0, field: new Field() };
    const sent = [];
    const room = own(Object.create(Room.prototype), {
        play: {}, me, members: [me, one, two], seat: 0, withItems: true, practising: false,
        isPlayingMember: (member) => member?.state === 1,
        drawMemberItems() {}, animateItem() {}, itemChat() {}, startSwitch() {},
        itemMemberView() {
            return {
                0: { seat: 0, team: 0, field: me.field, playing: true },
                1: { seat: 1, team: 0, field: one.field, playing: true },
                2: { seat: 2, team: 0, field: two.field, playing: true },
            };
        },
        report(name, values) { sent.push([name, values]); },
        applyItemTo() {},
    });
    Room.prototype.useFirstItem.call(room, 0);
    assert.deepEqual(sent, [
        ["Room_OrderTypeItemUseTetris", { _1: 0, _2: 12, _3: 0, _4: 0, _5: 0 }],
        ["Room_OrderTypeItemApplyTetris", { _1: 12, _2: 0 }],
    ]);
});

test("attack tally counts opposing participants like FUN_00572900", () => {
    const at = (members, me) => {
        const room = own(Object.create(Room.prototype), {
            members, me, play: { tally: { sent: 0 } }, report() {},
        });
        Room.prototype.attack.call(room, 1, 0);
        return room.play.tally.sent;
    };
    const player = (seat, state, team = 0) => ({ seat, state, team });
    // PLAYING=1, OUT=2, WAITING=0.
    const me = player(0, 1);
    assert.equal(at([me], me), 0);
    assert.equal(at([me, player(1, 1)], me), 1);
    assert.equal(at([me, player(1, 1), player(2, 1)], me), 2);
    // OUT participants still count; WAITING non-participants do not.
    assert.equal(at([me, player(1, 2), player(2, 1), player(3, 0)], me), 2);
    // Balanced team game: only other-team active participants multiply the attack.
    const teamMe = player(0, 1, 1);
    assert.equal(at([teamMe, player(1, 1, 1), player(2, 1, 2), player(3, 1, 2)], teamMe), 2);
});

test("IAmClear carries the hold-swap counter in _0 (gamer+0x8bc)", () => {
    const sent = [];
    const me = { seat: 0, state: 1, remaining: 0, board: { draw() {} }, field: new Field() };
    const room = own(Object.create(Room.prototype), {
        modeLetter: "R", race: {}, practising: false, seat: 0, me, members: [me],
        play: { holds: { used: 4 } },
        report(name, values) { sent.push([name, values]); },
    });
    Room.prototype.mapUpdate.call(room, 0, "");
    assert.deepEqual(sent, [["Room_OrderTypeIAmClearTetris", { _0: 4, seat: 0, _2: 1 }]]);

    // Race finish path.
    sent.length = 0;
    const raceMe = { seat: 0, state: 1, remaining: 0, cleared: 9, field: new Field() };
    const raceRoom = own(Object.create(Room.prototype), {
        modeLetter: "R", practising: false, seat: 0, me: raceMe, members: [raceMe],
        participants: [raceMe], race: { teamMode: false, sentClear: false, goal: 5 },
        play: { holds: { used: 2 } },
        updateRaceRanks() {}, drawRace() {}, sendGage() {},
        somebodyFinished(clear) { this.finished = clear; },
        report(name, values) { sent.push([name, values]); },
    });
    Room.prototype.raceCleared.call(raceRoom, []);
    assert.deepEqual(sent, [["Room_OrderTypeIAmClearTetris", { _0: 2, seat: 0, _2: 1 }]]);
    assert.deepEqual(raceRoom.finished, { _0: 2, seat: 0, _2: 1 });

    // Painting completion path.
    sent.length = 0;
    const field = new Field();
    for (let row = 0; row < 20; row++) for (let col = 0; col < 10; col++) field.set(col, row, 1);
    const paintMe = { seat: 0, state: 1, field };
    const paintRoom = own(Object.create(Room.prototype), {
        modeLetter: "H", practising: false, seat: 0, me: paintMe, members: [paintMe],
        painting: { mask: new Uint8Array(200).fill(1), clearedSent: false, percent: 0, skips: 0 },
        play: { field, holds: { used: 5 }, tally: { lines: 12 } },
        updatePaintingUI() {}, setGameEnd() {},
        report(name, values) { sent.push([name, values]); },
    });
    Room.prototype.updatePainting.call(paintRoom);
    assert.deepEqual(sent, [["Room_OrderTypeIAmClearTetris", { _0: 5, seat: 0, _2: 1 }]]);
});

test("normal-mode IWillDie leaves cleared and time zero (game::ReportDeath)", () => {
    const room = own(Object.create(Room.prototype), {
        modeLetter: "N", practising: false, time: 60000, frozen: false,
        me: {}, play: { tally: { lines: 7, sent: 3, tetrises: 0, spins: 0, combo: 2 } },
        stopPlay() {}, report(name, figures) { this.sent = [name, figures]; },
    });
    Room.prototype.finish.call(room);
    assert.equal(room.sent[0], "Room_OrderTypeIWillDieTetris");
    assert.equal(room.sent[1].cleared, 0);
    assert.equal(room.sent[1].time, 0);
    assert.equal(room.sent[1].lines, 7);
    assert.equal(room.sent[1].speed, 7);
});

test("team Race IWillDie reports personal cleared blocks, not shared team remaining", () => {
    const make = (cleared, remaining) => own(Object.create(Room.prototype), {
        modeLetter: "R", practising: false, time: 12345, frozen: false,
        race: { total: 10, teamMode: true },
        me: { cleared, remaining },
        play: { tally: { lines: 2, sent: 1, tetrises: 0, spins: 0, combo: 0 } },
        stopPlay() {}, report(name, figures) { this.sent = [name, figures]; },
    });
    const finisher = make(3, 0);
    Room.prototype.finish.call(finisher);
    assert.equal(finisher.sent[0], "Room_OrderTypeIWillDieTetris");
    assert.equal(finisher.sent[1].cleared, 3);          // gamer+0x888, not total - remaining
    assert.equal(finisher.sent[1].attack_lines, 10);    // vf7c race total
    const teammate = make(4, 6);                        // shared team remaining is 6
    Room.prototype.finish.call(teammate);
    assert.equal(teammate.sent[1].cleared, 4);
    assert.equal(teammate.sent[1].attack_lines, 10);
});

test("Race MapUpdate checks the sender's remaining and answers remote finishers (0x58901c)", () => {
    const sent = [];
    const map = new Array(200).fill(0);
    map[0] = 58; map[1] = 59;
    const me = { seat: 0, state: 1, remaining: 5, board: { draw() {} }, field: new Field() };
    const remote = {
        seat: 1, state: 1, remaining: 0, fieldTargets: 2,
        field: new Field(), board: { draws: 0, draw() { this.draws++; } },
    };
    const room = own(Object.create(Room.prototype), {
        modeLetter: "R", race: { goal: 2 }, practising: false, seat: 0, me,
        members: [me, remote], mapCells: map,
        play: { holds: { used: 4 } },
        report(name, values) { sent.push([name, values]); },
    });
    Room.prototype.mapUpdate.call(room, 1, "");
    assert.deepEqual(sent, [["Room_OrderTypeIAmClearTetris", { _0: 4, seat: 0, _2: 1 }]]);
    assert.equal(remote.field.at(0, 0), 0);             // map was NOT applied
    assert.equal(remote.fieldTargets, 2);
    assert.equal(remote.board.draws, 0);

    // A sender that still has targets gets the map applied to its own field.
    sent.length = 0;
    remote.remaining = 3;
    Room.prototype.mapUpdate.call(room, 1, "");
    assert.deepEqual(sent, []);
    assert.equal(remote.field.at(0, 0), 58);
    assert.equal(remote.field.at(1, 0), 59);
    assert.equal(remote.fieldTargets, 2);
    assert.equal(remote.board.draws, 1);
});

test("team Race GageInfo reconciles only the reporter and local Me (0x58be1e)", () => {
    const me = { seat: 0, state: 1, team: 1, remaining: 50 };
    const mate = { seat: 1, state: 1, team: 1, remaining: 40 };
    const other = { seat: 2, state: 1, team: 1, remaining: 30 };
    const room = own(Object.create(Room.prototype), {
        modeLetter: "R", host: "host", race: { teamMode: true, total: 60 },
        members: [me, mate, other], participants: [me, mate, other], seat: 0, me,
        updateRaceRanks() {}, drawRace() {},
    });
    const message = {
        _0: 60, _1: 0xFFFFFFFF, _2: 20, _3: 0xFFFFFFFF, _4: 0xFFFFFFFF,
        _5: 0xFFFFFFFF, _6: 0xFFFFFFFF, _7: 0, _8: 1, _9: 1, _10: 0, _11: 0, _12: 0,
    };
    Room.prototype.receiveGage.call(room, message);
    assert.equal(mate.remaining, 20);
    assert.equal(me.remaining, 20);                     // min(reporter, Me)
    assert.equal(other.remaining, 30);                  // third team mate untouched
});

test("starting practice hides the loser's rank tile and stopping restores it", () => {
    const shown = [], signs = {};
    const screen = { items: {}, show(name, visible) { signs[name] = visible; } };
    const field = new Field();
    const me = {
        seat: 0, state: 2, rank: 2, items: [], turns: 0, team: 0, field,
        board: { setTarget() {}, draw() {}, items: { random: { element: { hidden: false } } } },
        plate: { show(key, visible) { if (key === "rank") shown.push(visible); } },
    };
    const room = own(Object.create(Room.prototype), {
        me, play: null, watch: { own: false }, starting: false, practising: false,
        modeLetter: "N", bombClock: 0,
        pickMap() { return "map"; }, cellsOf() { return new Uint8Array(200); },
        resetMemberItems() {}, begin() { this.began = true; }, drawButtons() {},
        hideResult() {}, say() {}, screen,
    });
    Room.prototype.practise.call(room);
    assert.equal(room.practising, true);
    assert.deepEqual(signs, { game_mode: false, selfexe_ani: true, _overlay: false });  // 0x41db10
    assert.deepEqual(shown, [false]);                 // 0x41ffd0(0) hides rank_main

    const endRoom = own(Object.create(Room.prototype), {
        screen,
        play: { tally: { lines: 0, sent: 0, tetrises: 0, spins: 0, combo: 0 } },
        modeLetter: "N", practising: true, inGame: true, frozen: false, time: 1000, me,
        stopPlay() {}, report() {}, say() {}, clear() {}, wait() {}, screen,
    });
    Room.prototype.finish.call(endRoom);
    assert.equal(endRoom.practising, false);
    assert.equal(signs.game_mode, true);
    assert.deepEqual(shown, [false, true]);           // 0x4e0f40 shows it again

    // Without an in-game death/rank, stopping practice leaves the rank hidden.
    shown.length = 0;
    me.rank = undefined;
    const waiting = own(Object.create(Room.prototype), {
        play: { tally: { lines: 0, sent: 0, tetrises: 0, spins: 0, combo: 0 } },
        modeLetter: "N", practising: true, inGame: true, frozen: false, time: 1, me,
        screen, stopPlay() {}, report() {}, say() {}, clear() {}, wait() {},
    });
    Room.prototype.finish.call(waiting);
    assert.deepEqual(shown, []);
});

test("under the field: what the first item does, the item keys, or nothing (0x41d320)", () => {
    const shown = {}, tiles = {}, key = { element: { hidden: false } };
    const me = { state: 1, items: [4], landedOnce: false, _itemUI: {} };
    const room = own(Object.create(Room.prototype), {
        me, members: [me], boards: [], rules: "YNNNNNN", modeLetter: "Y", inGame: true, practising: false,
        itemUI: [{ at: 0, key, overlay: {}, icons: {}, gauges: {}, slots: [], fieldAnims: {} }],
        screen: { items: { my_item_decr: {} }, show(name, on) { shown[name] = on; },
                  tile(name, tile) { tiles[name] = tile; } },
    });
    me.board = {}; room.boards = [me.board];
    Room.prototype.updateItemVisuals.call(room, me);
    assert.deepEqual([shown.my_item_decr, tiles.my_item_decr, key.element.hidden], [true, 4, false]);
    me.items = []; me.landedOnce = true;
    Room.prototype.updateItemVisuals.call(room, me);
    assert.deepEqual([shown.my_item_decr, tiles.my_item_decr, key.element.hidden], [true, 23, true]);
    me.state = 0;
    Room.prototype.updateItemVisuals.call(room, me);
    assert.equal(shown.my_item_decr, false);
});

test("who came during the game waits, and the space bar is for practice (0x576c40)", () => {
    const shown = {}, members = [{ state: 1 }, { state: 0 }, { state: 0 }];
    const room = { members, seat: 1, inGame: true, screen: { show(name, on) { shown[name] = on; } } };
    const watch = Object.assign(Object.create(Watch.prototype), { room, own: false, waiting: 2, watching: 0 });
    watch.draw();
    assert.deepEqual([shown.standby, shown.standby1, shown.waiting_self], [false, true, true]);
    room.inGame = false;
    watch.draw();
    assert.equal(shown.standby1, false);
});
