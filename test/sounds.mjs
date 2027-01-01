import assert from "node:assert/strict";
import test from "node:test";

// The room and screen modules read a few browser globals at import time.
globalThis.devicePixelRatio = 1;
globalThis.Worker = class { postMessage() {} terminate() {} };
globalThis.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
globalThis.addEventListener = () => {};
globalThis.Audio = class { pause() {} play() { return Promise.resolve(); } };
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

const { Keys } = await import("../src/keys.ts");
const { Play } = await import("../src/play.ts");
const { Field, NOTHING, OFFSET_X, T, levelOf } = await import("../src/rules.ts");
const { Room } = await import("../src/room.ts");
const { Single } = await import("../src/single.ts");
const { landingScore, scoringKind } = await import("../src/single-logic.ts");
const { lobbySound, observeSounds, observeMusic, playMusic } = await import("../src/sound.ts");
const { options } = await import("../src/options.ts");
const { gameRandom } = await import("../src/random.ts");

const own = (object, values) => {
    for (const [key, value] of Object.entries(values)) {
        Object.defineProperty(object, key,
            { value, writable: true, configurable: true, enumerable: true });
    }
    return object;
};
const capture = (run) => {
    const seen = [];
    observeSounds((name) => seen.push(name));
    try { run(seen); } finally { observeSounds(null); }
    return seen;
};

test("disabled room music leaves the game random stream untouched (0x4b90d0)", (t) => {
    const saved = options.music;
    const below = t.mock.method(gameRandom, "below", () => 0);
    const room = own(Object.create(Room.prototype), {
        musicOverride: true, play: {}, syncOptions() {}, drawPiece() {},
    });
    try {
        options.music = false;
        room.startMusic();
        assert.equal(below.mock.callCount(), 0);
        assert.equal(room.musicOverride, true);
        room.choose({ music: true });
        assert.equal(below.mock.callCount(), 1);
        assert.deepEqual(below.mock.calls[0].arguments, [19]);
        assert.equal(room.musicOverride, false);
    } finally {
        options.music = saved;
        playMusic(null);
    }
});

test("clear combo sound mapping follows 0x4e2400", () => {
    const expected = { 1: [], 2: ["combo_01"], 3: ["combo_02"], 4: ["combo_03"],
        5: ["combo_04"], 6: ["combo_05"], 7: ["combo_06"], 8: ["combo_06"],
        9: ["combo_08"], 10: ["combo_08"] };
    for (const combo of Object.keys(expected).map(Number)) {
        const field = new Field();
        const me = { state: 1, field, lines: 0, combo: 0, blind: 0, landedOnce: true, items: [] };
        const room = own(Object.create(Room.prototype), {
            modeLetter: "N", rules: "NNNNNNN", practising: true,
            me, members: [me], seat: 0, time: 0, participants: [me],
            report() {}, attack() {}, warn() {}, drawNumbers() {}, raiseLevel() {},
            syncOptions() {}, drawPiece() {},
        });
        room.play = { field, combo: 1, tally: { sent: 0, comboCount: 1, lines: 0 } };
        const board = { draw() {}, showLanded() {}, showLines() {}, showCombo() {} };
        const seen = capture((seen) => Room.prototype.landed.call(room,
            { board }, { type: T, happy: false, left: 3, top: 2, box: new Array(16).fill(0) },
            { rows: 0, hardRows: 0, hard: false, lines: [], spin: 0, combo, kind: NOTHING }));
        assert.deepEqual(seen.filter((name) => name.startsWith("combo_")),
            expected[combo], `combo ${combo}`);
    }
});

test("item apply sounds match 0x4e3c43", () => {
    const me = { seat: 0, state: 1, shield: 0, team: 0, field: new Field(), items: [], turns: 0 };
    const target = { seat: 1, state: 1, shield: 0, team: 0, field: new Field(), items: [], turns: 0 };
    const room = own(Object.create(Room.prototype), {
        members: [me, target], me, seat: 0, withItems: true, practising: false, play: null,
        isPlayingMember: () => true, settleHappyGroup() {}, fixPieceAfterEffect() {},
        warn() {}, updateItemVisuals() {}, drawNext() {}, playFieldAnim() {},
        playBlindAnim() {}, itemUI: null,
    });
    let seen = capture(() => Room.prototype.applyItemTo.call(room, target, 7, false));
    assert.deepEqual(seen, ["item_switch"]);            // ItemApply observer
    seen = capture(() => Room.prototype.applyItemTo.call(room, me, 7, false));
    assert.deepEqual(seen, ["item_switch", "item_switch"]); // local target plays twice
    seen = capture(() => Room.prototype.applyItemTo.call(room, me, 9, false));
    assert.deepEqual(seen, []);                         // slot 9 sample is not loaded
    target.shield = 1;
    seen = capture(() => Room.prototype.applyItemTo.call(room, target, 3, false));
    assert.deepEqual(seen, []);                         // remote shield is silent (0x4e3d38)
    target.shield = 0;
    seen = capture(() => Room.prototype.applyItemTo.call(room, target, 3, false));
    assert.deepEqual(seen, []);                         // remote item effect is silent
    me.shield = 1;
    seen = capture(() => Room.prototype.applyItemTo.call(room, me, 3, false));
    assert.deepEqual(seen, ["item_shield"]);            // local shield (0x4e3d45)
});

test("local item use plays item_use after the local apply (0x574ec0)", () => {
    const me = { seat: 0, state: 1, team: 0, items: [3], turns: 0, amplify: 0, triple: 0,
                 field: new Field() };
    const log = [];
    const room = own(Object.create(Room.prototype), {
        play: {}, me, members: [me], seat: 0, withItems: true, practising: false,
        isPlayingMember: () => true, drawMemberItems() {}, animateItem() {}, itemChat() {},
        startSwitch() {},
        itemMemberView() { return { 0: { seat: 0, team: 0, field: me.field, playing: true } }; },
        report(name) { log.push(`report:${name}`); },
        applyItemTo() { log.push("apply"); },
    });
    observeSounds((name) => log.push(`sound:${name}`));
    try { Room.prototype.useFirstItem.call(room, 0); } finally { observeSounds(null); }
    assert.deepEqual(log, [
        "report:Room_OrderTypeItemUseTetris",
        "report:Room_OrderTypeItemApplyTetris",
        "apply",
        "sound:item_use",
    ]);

    // A remote target still hears item_use at the sender's tail, with no local apply.
    me.items = [3];
    const other = { seat: 1, state: 1, team: 0, field: new Field() };
    const events = [];
    const remote = own(Object.create(Room.prototype), {
        play: {}, me, members: [me, other], seat: 0, withItems: true,
        practising: false, isPlayingMember: () => true, drawMemberItems() {}, animateItem() {},
        itemChat() {}, startSwitch() {},
        itemMemberView() { return { 0: { seat: 0, team: 0, field: me.field, playing: true },
                                    1: { seat: 1, team: 0, field: other.field, playing: true } }; },
        report(name) { events.push(`report:${name}`); },
        applyItemTo() { events.push("local-apply"); },
    });
    observeSounds((name) => events.push(`sound:${name}`));
    try { Room.prototype.useFirstItem.call(remote, 1); } finally { observeSounds(null); }
    assert.deepEqual(events, ["report:Room_OrderTypeItemUseTetris", "sound:item_use"]);
});

test("failed moves dedup by the matrix anchor x and rotations always sound (0x4e7314)", () => {
    const field = new Field();
    const play = new Play(field, { moved() {}, held() {}, landed() {}, stuck() {} });
    play.enter(T, null, false);
    play.piece.active = true;
    const room = own(Object.create(Room.prototype), { play, countdown: 0, withItems: false });
    let seen = [];
    while (play.piece.left > 0) {
        seen = capture(() => Room.prototype.act.call(room, "left"));
        assert.deepEqual(seen, ["move"]);
    }
    // T offsetX is 1, so anchor x is 1 at the wall; the initial last-fail value is 0.
    assert.equal(play.piece.left, 0);
    assert.equal(play.piece.offsetX, OFFSET_X[T][0]);
    seen = capture(() => Room.prototype.act.call(room, "left"));
    assert.deepEqual(seen, ["movefail"]);
    seen = capture(() => Room.prototype.act.call(room, "left"));
    assert.deepEqual(seen, []);
    for (let row = -20; row < 20; row++) for (let column = 0; column < 10; column++)
        field.set(column, row, 1);
    seen = capture(() => Room.prototype.act.call(room, "clockwise"));
    assert.deepEqual(seen, ["movefail"]);
    seen = capture(() => Room.prototype.act.call(room, "counterclockwise"));
    assert.deepEqual(seen, ["movefail"]);
    // A new piece resets to 0; a hold swap keeps the piece's value (m_4e6ec0).
    field.clear();
    play.enter(T, null, false);
    assert.equal(play.piece.lastFailX, 0);
    play.piece.lastFailX = 7;
    play.held = T;
    play.mayHold = true;
    play.swapIn(T, null, false);
    assert.equal(play.piece.lastFailX, 7);
    // No piece means no key sound at all (0x57bc50 returns before the action).
    play.piece = null;
    seen = capture(() => Room.prototype.act.call(room, "left"));
    assert.deepEqual(seen, []);
});

test("soft drop sound repeats at action 4's 28 ms delay then max(SDF,10) (0x659370)", () => {
    let count = 0;
    const keys = new Keys(() => {}, { speeds: { das: 145, arr: 33, sdf: 5 } });
    keys.onSoftDrop = () => count++;
    keys.press({ code: "ArrowDown" });
    assert.equal(count, 1);                 // keydown
    keys.update(27); assert.equal(count, 1);
    keys.update(1); assert.equal(count, 2); // first repeat after 0x1c ms
    keys.update(9); assert.equal(count, 2);
    keys.update(1); assert.equal(count, 3); // interval max(5,10) = 10 ms
    keys.update(10); assert.equal(count, 4);
    keys.release({ code: "ArrowDown" });
    keys.update(100); assert.equal(count, 4);

    let another = 0;
    const keys33 = new Keys(() => {}, { speeds: { sdf: 33 } });
    keys33.onSoftDrop = () => another++;
    keys33.press({ code: "ArrowDown" });
    assert.equal(another, 1);
    keys33.update(28); assert.equal(another, 2);
    keys33.update(32); assert.equal(another, 2);
    keys33.update(1); assert.equal(another, 3);
});

test("soft drop sound is key-driven, not implied by a gravity row", () => {
    const room = own(Object.create(Room.prototype), {
        play: { update() { return true; }, piece: { active: true } },
        keys: { update() {}, softDrop: () => 33 },
        withItems: false, modeLetter: "N", countdown: 0, frozen: false,
        time: 0, last: 0, tickNextClose() {}, drawTime() {},
    });
    const seen = capture(() => Room.prototype.tick.call(room, 16));
    assert.equal(seen.includes("softdrop"), false);
    // The Key callback still sounds when a piece exists and countdown is done.
    capture(() => {
        Room.prototype.softDropSound.call(room);
        room.play.piece = null;
        Room.prototype.softDropSound.call(room);
        room.play.piece = {};
        room.countdown = 1;
        Room.prototype.softDropSound.call(room);
    });
    const names = [];
    observeSounds((name) => names.push(name));
    try {
        Room.prototype.softDropSound.call(room);
        room.countdown = 0;
        Room.prototype.softDropSound.call(room);
    } finally { observeSounds(null); }
    assert.deepEqual(names, ["softdrop"]);
});

test("a lock stops held-key repeats until the key is pressed again (0x580bd0 / 0x4c99d0)", () => {
    // Action 4 requires an active polyomino (CTetMatrix::vf24).
    const room = own(Object.create(Room.prototype), {
        play: { piece: null }, countdown: 0,
    });
    assert.deepEqual(capture(() => Room.prototype.softDropSound.call(room)), []);
    room.play.piece = {};
    assert.deepEqual(capture(() => Room.prototype.softDropSound.call(room)), ["softdrop"]);
    room.countdown = 1;
    assert.deepEqual(capture(() => Room.prototype.softDropSound.call(room)), []);
    room.countdown = 0;
    room.play = null;
    assert.deepEqual(capture(() => Room.prototype.softDropSound.call(room)), []);

    // 0x4c99d0 marks held keys so their auto-repeat waits for a new press, while
    // the held down key still controls SDF gravity.
    const actions = [];
    const keys = new Keys((action) => { actions.push(action); return true; },
        { speeds: { das: 100, arr: 33, sdf: 33 } });
    let soft = 0;
    keys.onSoftDrop = () => soft++;
    keys.press({ code: "ArrowDown" });
    assert.equal(soft, 1);
    keys.update(28);
    assert.equal(soft, 2);
    keys.press({ code: "ArrowLeft" });
    actions.length = 0;
    keys.update(100);                        // ARR repeat + soft-drop repeat
    assert.ok(actions.length > 0);
    assert.ok(soft > 2);
    keys.suppressRepeats();                  // the matrix has no active piece
    actions.length = 0;
    const softBefore = soft;
    keys.update(1000);
    assert.deepEqual(actions, []);
    assert.equal(soft, softBefore);
    assert.equal(keys.softDrop(), 33);
    keys.release({ code: "ArrowDown" });
    keys.release({ code: "ArrowLeft" });
    keys.press({ code: "ArrowDown" });      // a new press sounds immediately
    assert.equal(soft, softBefore + 1);
    keys.update(28);                         // and repeats again
    assert.equal(soft, softBefore + 2);

    // The landing handler applies that reset when the piece locks.
    let suppressed = 0;
    const field = new Field();
    const board = { showLanded() {}, draw() {}, showLines() {}, showCombo() {} };
    const me = { state: 1, field, lines: 0, combo: 0, blind: 0, landedOnce: true,
                 items: [], board };
    const locked = own(Object.create(Room.prototype), {
        modeLetter: "N", rules: "NNNNNNN", practising: true, withItems: false,
        me, members: [me], seat: 0, participants: [me], time: 0,
        keys: { suppressRepeats() { suppressed++; } },
        play: { field, combo: 1, tally: { sent: 0, comboCount: 1, lines: 0 } },
        report() {}, attack() {}, warn() {}, raiseLevel() {}, drawNumbers() {},
        drawPiece() {},
    });
    Room.prototype.landed.call(locked, { board },
        { type: T, happy: false, left: 3, top: 2, box: new Array(16).fill(0) },
        { rows: 0, hardRows: 0, hard: false, lines: [], spin: 0, combo: 0, kind: NOTHING });
    assert.equal(suppressed, 1);

    // A real held soft-drop key therefore stops bubbling after lock/spawn and
    // resumes only after release + fresh press.
    const live = own(Object.create(Room.prototype), { play: { piece: {} }, countdown: 0 });
    const liveKeys = new Keys(() => {}, { speeds: { sdf: 33 } });
    liveKeys.onSoftDrop = () => Room.prototype.softDropSound.call(live);
    const seen = [];
    observeSounds((name) => seen.push(name));
    try {
        liveKeys.press({ code: "ArrowDown" });
        liveKeys.update(28);
        live.play.piece = null;              // lock frame before next() spawns
        liveKeys.suppressRepeats();
        liveKeys.update(33);
        live.play.piece = {};                // next piece spawned, key still held
        liveKeys.update(33);
        liveKeys.update(33);
        liveKeys.release({ code: "ArrowDown" });
        liveKeys.press({ code: "ArrowDown" });
        liveKeys.update(28);
    } finally { observeSounds(null); }
    assert.deepEqual(seen, ["softdrop", "softdrop", "softdrop", "softdrop"]);
});

test("the multiplayer result board stops music instead of starting waiting music (0x579ecf)", () => {
    const room = own(Object.create(Room.prototype), {
        checkTimer: null, practising: false, watch: { waiting: 0 }, say() {},
        stopPlay() {}, lobby: { name: "me", session: null }, members: [],
        drawPlates() {}, showResult() {}, void: false, leaving: false, wait() {},
    });
    const calls = [];
    playMusic("te_bg_daegi");
    observeMusic((name) => calls.push(name));
    try { Room.prototype.end.call(room, []); } finally {
        clearTimeout(room.resultTimer);
        observeMusic(null);
        playMusic(null);
    }
    assert.deepEqual(calls, [null]);
});

test("Painting warnings play TICK at the 0x56f9e0 thresholds", () => {
    const seen = [], said = [], tell = () => {};
    observeSounds((name) => { if (name === "Tetris_TICK") seen.push(name); });
    try {
        const painting = { warnState: 0 };
        const room = { painting, tell(text, font) { said.push([text, font]); } };
        const tick = (ms) => Room.prototype.tickPaintingWarning.call(room, ms);
        tick(0); tick(999); assert.equal(seen.length, 0);
        tick(1000); assert.equal(painting.warnState, 1); assert.equal(seen.length, 0);
        tick(59999); assert.equal(seen.length, 0);
        tick(60000); assert.equal(seen.length, 1);   // 1:00
        tick(119999); assert.equal(seen.length, 1);
        tick(120000); assert.equal(seen.length, 2);  // 2:00
        tick(150000); assert.equal(seen.length, 3);  // 2:30
        for (const [at, count] of [[170000, 4], [171000, 5], [172000, 6], [173000, 7],
            [174000, 8], [175000, 9], [176000, 10], [177000, 11], [178000, 12], [179000, 13]]) {
            tick(at);
            assert.equal(seen.length, count, `at ${at} ms`);
        }
        tick(180000); assert.equal(seen.length, 13);
        assert.deepEqual(said.slice(0, 6), [
            ["(제한시간:3분)", 0], ["1분 지났습니다.(120초 남았습니다)", 0],
            ["2분 지났습니다.(60초 남았습니다)", 0], ["30초 남았습니다.", 0],
            ["10초 남았습니다.", 7], ["9초 남았습니다.", 7]]);
        assert.deepEqual(said.at(-1), ["1초 남았습니다.", 7]);
        assert.equal(said.length, 14);
        // The fallthrough blocks still give two TICKs when a frame crosses two thresholds.
        seen.length = 0;
        const jumped = { tell, painting: { warnState: 6 } };
        Room.prototype.tickPaintingWarning.call(jumped, 173000);   // 2:53
        assert.equal(seen.length, 2);
        seen.length = 0;
        const jumped2 = { tell, painting: { warnState: 9 } };
        Room.prototype.tickPaintingWarning.call(jumped2, 176000);  // 2:56
        assert.equal(seen.length, 2);
        seen.length = 0;
        const jumped3 = { tell, painting: { warnState: 12 } };
        Room.prototype.tickPaintingWarning.call(jumped3, 179000);  // 2:59
        assert.equal(seen.length, 2);
    } finally { observeSounds(null); }
});

test("ShadowTimeover is silent and retire plays on every IWillDie while active", () => {
    const room = own(Object.create(Room.prototype), {
        modeLetter: "H", inGame: true, me: { state: 1 },
    });
    let seen = capture(() => Room.prototype.shadowTimeover.call(room));
    assert.deepEqual(seen, []);
    assert.equal(room.me.shadowTimeover, true);

    let member = { seat: 0, state: 1, board: { draw() {} }, field: new Field() };
    const outRoom = own(Object.create(Room.prototype), {
        inGame: true, members: [member], me: member, itemUI: null,
        drawButtons() {}, judge() {}, drawPersonal() {},
    });
    seen = capture(() => Room.prototype.isOut.call(outRoom, member, { out: 0 }));
    assert.deepEqual(seen, ["retire"]);          // out flag 0 still plays
    member = { seat: 0, state: 1, board: { draw() {} }, field: new Field() };
    const lastRoom = own(Object.create(Room.prototype), {
        inGame: true, members: [member], me: member, itemUI: null,
        drawButtons() {}, judge() {}, drawPersonal() {},
    });
    seen = capture(() => Room.prototype.isOut.call(lastRoom, member, { out: 1 }));
    assert.deepEqual(seen, ["retire"]);          // last player still plays
});

test("Single landings sound clear, combo, Levelup and then score at the new level", () => {
    const field = new Field();
    const me = { state: 1, field, lines: 0, combo: 0, blind: 0, landedOnce: true, items: [],
                 board: { showLanded() {}, showLines() {}, draw() {}, showCombo() {}, showLevel() {} } };
    const single = own(Object.create(Single.prototype), {
        mode: 0, modeLetter: "Z", rules: "NNNNNNN", practising: true, mainLevel: 0, score: 0,
        musicRaw: 0, me, members: [me], seat: 0, time: 0, participants: [me],
        play: { field, combo: 1, level: 0, tally: { sent: 0, comboCount: 1, lines: 10 } },
        report() {}, attack() {}, warn() {}, drawNumbers() {}, drawRecords() {},
        showFlyingScore() {},
    });
    const seen = capture((seen) => {
        Single.prototype.landed.call(single, me,
            { type: T, happy: false, left: 3, top: 2, box: new Array(16).fill(0) },
            { rows: 0, hardRows: 0, hard: false, lines: [19], spin: 0, combo: 2, kind: 0 });
        // clear (single) -> combo_01 -> Levelup, with lock sound before them
        assert.deepEqual(seen, ["lockdown", "single", "combo_01", "Levelup"]);
    });
    assert.equal(single.mainLevel, levelOf(10));
    assert.equal(single.play.level, levelOf(10));
    assert.equal(single.score, landingScore(scoringKind(0, 0, 1), levelOf(10), 2, 0).total);
});

test("lobbySound is gated by the lobby Sound toggle (0x48c)", () => {
    const old = options.lobbyMusic;
    try {
        options.lobbyMusic = false;
        let seen = capture(() => lobbySound("TETRIS_WAITING_MOUSE_CLICK"));
        assert.deepEqual(seen, []);
        options.lobbyMusic = true;
        seen = capture(() => lobbySound("TETRIS_WAITING_MOUSE_CLICK"));
        assert.deepEqual(seen, ["TETRIS_WAITING_MOUSE_CLICK"]);
    } finally { options.lobbyMusic = old; }
});

test("StartBT plays when the host's start button becomes ready (0x4c06a2)", () => {
    const member = (seat) => ({ seat, state: 0, team: 0 });
    const room = own(Object.create(Room.prototype), {
        members: [member(0), member(1)], host: "me", isHost: true,
        me: { state: 0, team: 0 }, practising: false, inGame: false, starting: false,
        mapsOpen: false, leaving: false,
        watch: { pending: false, own: false, draw() {}, watches: () => false },
        screen: {
            items: {}, show() {}, enable() {}, tile() {}, get: () => ({ hidden: true }),
        },
    });
    let seen = capture(() => Room.prototype.drawButtons.call(room));
    assert.deepEqual(seen, ["StartBT"]);
    seen = capture(() => Room.prototype.drawButtons.call(room));
    assert.deepEqual(seen, []);
    room.members[1] = null;
    capture(() => Room.prototype.drawButtons.call(room));
    room.members[1] = member(1);
    seen = capture(() => Room.prototype.drawButtons.call(room));
    assert.deepEqual(seen, ["StartBT"]);
});

test("practice button is shown only with one waiting gamer (0x4c0330)", () => {
    const show = (members, me, host = "other") => {
        const shown = {};
        const room = own(Object.create(Room.prototype), {
            members, host, me, seat: 0, practising: false, inGame: false, starting: false,
            mapsOpen: false, leaving: false,
            lobby: { name: "me" },
            watch: { pending: false, own: false, waiting: 0, draw() {}, watches: () => false },
            screen: {
                items: {}, enable() {}, get: () => ({ hidden: true }),
                show(name, value) { shown[name] = value; },
            },
        });
        Room.prototype.drawButtons.call(room);
        return shown.button_practice;
    };
    const one = [{ seat: 0, state: 0, team: 0 }];
    const me = { seat: 0, state: 0, team: 0 };
    assert.equal(show(one, me), true);
    assert.equal(show([...one, { seat: 1, state: 0, team: 0 }], me), false);
    assert.equal(show(one, { ...me, state: 1 }), false);
});

test("next close plays its four cues and the PC-room cue at 7000 ms", () => {
    const plays = [];
    const screen = {
        show() { plays.push("show"); },
        items: Object.fromEntries(["hsv_close0", "hsv_close1", "hsv_close2", "hsv_close3"]
            .map((name) => [name, { animation: { play() { plays.push(name); } } }])),
    };
    const make = (pc) => own(Object.create(Room.prototype), {
        screen, lobby: { pcPromo: pc }, nextClose: { elapsed: 0, stage: 0 },
    });
    let room = make(false);
    observeSounds((name) => plays.push(`sound:${name}`));
    try {
        Room.prototype.tickNextClose.call(room, 5300);
        Room.prototype.tickNextClose.call(room, 600);   // 5900
        Room.prototype.tickNextClose.call(room, 300);   // 6200
        Room.prototype.tickNextClose.call(room, 800);   // 7000
    } finally { observeSounds(null); }
    assert.deepEqual(plays.filter((one) => one.startsWith("sound:")),
        ["sound:next", "sound:next", "sound:next", "sound:next"]);
    assert.equal(room.nextClose, null);

    plays.length = 0;
    room = make(true);
    observeSounds((name) => plays.push(`sound:${name}`));
    try { Room.prototype.tickNextClose.call(room, 7000); } finally { observeSounds(null); }
    assert.deepEqual(plays.filter((one) => one.startsWith("sound:")),
        ["sound:next", "sound:next", "sound:next", "sound:next", "sound:next"]);
});

test("hold success plays the vf58 cue and m_57c100 cue (twice)", () => {
    const piece = { left: 3, offsetX: 1 };
    const room = own(Object.create(Room.prototype), {
        play: { piece, act: (action) => action === "hold" },
        countdown: 0, withItems: false,
    });
    assert.deepEqual(capture(() => Room.prototype.act.call(room, "hold")), ["hold", "hold"]);
    const failed = own(Object.create(Room.prototype), {
        play: { piece, act: () => false },
        countdown: 0, withItems: false,
    });
    assert.deepEqual(capture(() => Room.prototype.act.call(failed, "hold")), ["holdfail"]);
});

test("item list rotate plays tt3itemshift before the size check (0x4e57e0)", () => {
    const me = { items: [], turns: 0 };
    const room = own(Object.create(Room.prototype), {
        play: {}, withItems: true, me, isPlayingMember: () => true,
        drawMemberItems() {},
    });
    assert.deepEqual(capture(() => Room.prototype.rotateFirstItem.call(room)), ["tt3itemshift"]);
    assert.deepEqual(me.items, []);
    me.items = [1, 2];
    assert.deepEqual(capture(() => Room.prototype.rotateFirstItem.call(room)), ["tt3itemshift"]);
    assert.deepEqual(me.items, [2, 1]);
    assert.equal(me.turns, 1);
});

test("Painting generic LineUp raises every playing gamer silently (CTetMainBody_Shadow::vf48)", () => {
    const rises = [];
    const mk = (seat, state) => ({
        seat, state, field: { rise(hole) { rises.push([seat, hole]); } },
        board: { draw() {} },
    });
    const me = mk(0, 1), other = mk(1, 1), out = mk(2, 2);
    const room = own(Object.create(Room.prototype), {
        modeLetter: "H", seat: 0, members: [me, other, out], me,
        play: { field: me.field },
    });
    const seen = capture(() => room.handlers.Room_OrderTypeLineUpTetris(
        { _2: 1, _3: 7, _4: 2 }));
    assert.deepEqual(seen, []);
    assert.deepEqual(rises, [[0, 7], [0, 7], [1, 7], [1, 7]]);
    rises.length = 0;
    // The local seat packet is filtered by CTetPacket_LineUp::vf04.
    room.handlers.Room_OrderTypeLineUpTetris({ _2: 0, _3: 7, _4: 1 });
    assert.deepEqual(rises, []);
});

test("PC-room next click cue requires the event flag and starts hsv_pcclose", () => {
    const screen = {
        shown: [],
        show(name, on) { this.shown.push([name, on]); },
        items: Object.fromEntries(["hsv_close0", "hsv_close1", "hsv_pcclose0", "hsv_pcclose1"]
            .map((name) => [name, { animation: { play(...args) { screen.shown.push([name, args]); } } }])),
    };
    const make = (pc) => own(Object.create(Room.prototype), { screen, lobby: { pcPromo: pc } });
    let room = make(false);
    let seen = capture(() => Room.prototype.pcRoomNextCue.call(room));
    assert.deepEqual(seen, []);
    assert.deepEqual(screen.shown, []);
    room = make(true);
    seen = capture(() => Room.prototype.pcRoomNextCue.call(room));
    assert.deepEqual(seen, ["next"]);
    assert.deepEqual(screen.shown.slice(0, 2), [["hsv_close0", false], ["hsv_close1", false]]);
    assert.ok(screen.shown.some(([name]) => name === "hsv_pcclose0"));
    assert.ok(screen.shown.some(([name]) => name === "hsv_pcclose1"));
});
