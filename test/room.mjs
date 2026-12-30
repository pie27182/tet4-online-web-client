import assert from "node:assert/strict";
import test from "node:test";
import { Play, LOOKAHEAD } from "../src/play.ts";
import { Keys } from "../src/keys.ts";
import { Field } from "../src/rules.ts";
import { Watch, snapshot } from "../src/watch.ts";

test("numpad layouts and the reverse option follow the room's key chart", () => {
    const options = {}, actions = [], keys = new Keys((action) => actions.push(action), options);
    const tap = (code) => {
        keys.press({ code });
        keys.release({ code });
        return actions.pop();
    };
    assert.equal(tap("Numpad5"), "counterclockwise");
    assert.equal(tap("Numpad8"), "clockwise");
    options.numpad = 1;
    assert.equal(tap("Numpad5"), "clockwise");
    assert.equal(tap("Numpad8"), "drop");
    options.numpad = 2;
    assert.equal(tap("Numpad4"), undefined);
    assert.equal(tap("Numpad7"), "counterclockwise");
    options.reverse = true;
    assert.equal(tap("Numpad7"), "clockwise");
    assert.equal(tap("KeyX"), "counterclockwise");
    assert.equal(tap("ArrowLeft"), "left");

    // Custom bindings still obey the reverse rotation checkbox.
    const custom = new Keys((action) => actions.push(action), {
        reverse: true,
        keys: { left: ["KeyA"], clockwise: ["KeyQ"], counterclockwise: ["KeyE"] },
    });
    assert.equal(custom.action("KeyQ"), "counterclockwise");
    assert.equal(custom.action("KeyE"), "clockwise");
    assert.equal(custom.action("KeyA"), "left");
});

test("held sideways keys repeat at most once per update with DAS and ARR", () => {
    const actions = [];
    const keys = new Keys((action) => { actions.push(action); return true; },
        { speeds: { das: 100, arr: 33, sdf: 33 } });
    keys.press({ code: "ArrowLeft" });
    actions.length = 0;                     // remove the initial keydown move
    keys.update(99);
    assert.deepEqual(actions, []);
    keys.update(1);                         // DAS elapsed: first repeat, next in ARR
    assert.deepEqual(actions, ["left"]);
    keys.update(32);
    assert.deepEqual(actions, ["left"]);
    keys.update(1);
    assert.deepEqual(actions, ["left", "left"]);
    keys.update(100);                       // one repeat only, phase kept by modulo
    assert.deepEqual(actions, ["left", "left", "left"]);
    keys.update(31);                        // 100 % 33 = 1 => 32 ms remain
    assert.equal(actions.length, 3);
    keys.update(1);
    assert.equal(actions.length, 4);
    keys.update(33);
    assert.equal(actions.length, 5);

    const zero = [];
    const warp = new Keys((action) => { zero.push(action); return true; },
        { speeds: { das: 0, arr: 0, sdf: 33 } });
    warp.press({ code: "ArrowLeft" });
    warp.release({ code: "ArrowLeft" });
    zero.length = 0;
    warp.press({ code: "ArrowLeft" });
    assert.equal(zero.length, 12);          // 0x6595c4 initial DAS=0 burst
    zero.length = 0;
    warp.update(1);
    warp.update(1);
    assert.equal(zero.length, 2);           // but only one per update that follows
});

test("the first hold and a drop advance the preview, swapping does not", () => {
    const seen = [];
    const play = new Play(new Field(), {
        moved() {}, held() {}, landed() {},
        next() { seen.push(play.queue.slice()); },
    });
    play.begin();
    assert.equal(play.hold(), true);
    assert.equal(play.piece.type, seen[0][0]);
    assert.equal(play.hold(), false);
    play.drop();
    play.update(200);
    assert.equal(play.piece.type, seen[1][0]);
    assert.equal(play.hold(), true);
    assert.equal(seen.length, 3);
    assert.equal(seen[2].length, LOOKAHEAD);
    assert.deepEqual(seen[2], play.queue);
});

test("a new piece appears after a lock and only gravity waits 200 ms", () => {
    const moves = [];
    const play = new Play(new Field(), {
        moved() { moves.push(play.piece?.type); }, held() {}, landed() {},
    });
    play.begin();
    const locked = play.piece;
    play.drop();
    assert.equal(play.piece, null);
    play.update(1);                          // the next tick spawns the piece at once
    assert.ok(play.piece);
    assert.notEqual(play.piece, locked);
    const spawned = play.piece;
    assert.equal(spawned.active, false);
    const row = spawned.top;
    assert.equal(play.act("left"), true);   // controls work while the piece is frozen
    assert.equal(play.act("right"), true);
    play.update(199);                        // 200 ms of spawn freeze, no gravity yet
    assert.equal(play.piece, spawned);
    assert.equal(play.piece.top, row);
    play.update(1);
    assert.equal(play.piece.active, true);
    assert.equal(play.piece.top, row);
});

test("a held soft drop follows the next piece and shares its gravity clock", () => {
    const play = new Play(new Field(), { moved() {}, held() {}, landed() {} });
    const keys = new Keys((action) => play.act(action));
    keys.press({ code: "ArrowDown" });
    play.begin();
    const fall = (ms) => play.update(ms, keys.softDrop());
    let row = play.piece.top;
    fall(8);
    assert.equal(play.piece.top, row + 1);
    fall(32);
    assert.equal(play.piece.top, row + 1);
    fall(1);
    assert.equal(play.piece.top, row + 2);

    play.drop();
    play.update(200);
    row = play.piece.top;
    fall(8);
    assert.equal(play.piece.top, row + 1);
    play.hold();
    row = play.piece.top;
    fall(8);
    assert.equal(play.piece.top, row + 1);
    keys.release({ code: "ArrowDown" });
    fall(33);
    assert.equal(play.piece.top, row + 1);
    fall(967);
    assert.equal(play.piece.top, row + 2);
});

test("one gravity update drops one row and forgets the rest of the time", () => {
    const play = new Play(new Field(), { moved() {}, held() {}, landed() {} });
    const keys = new Keys((action) => play.act(action), { speeds: { sdf: 33 } });
    keys.press({ code: "ArrowDown" });
    play.begin();
    const fall = (ms) => play.update(ms, keys.softDrop());
    let row = play.piece.top;
    fall(8);                                // the held key acts on the first update
    assert.equal(play.piece.top, row + 1);
    fall(70);                               // one row, then the remaining 4 ms are lost
    assert.equal(play.piece.top, row + 2);
    fall(32);
    assert.equal(play.piece.top, row + 2);
    fall(1);
    assert.equal(play.piece.top, row + 3);
});

test("instant soft drop reaches the floor and still waits for the lock delay", () => {
    const play = new Play(new Field(), { moved() {}, landed() {} });
    play.begin();
    const piece = play.piece;
    play.update(8, 0);
    assert.ok(play.isDown());
    play.update(8, 0);
    play.update(499, 0);
    assert.equal(play.piece, piece);
    play.update(1, 0);
    assert.equal(play.piece, null);
    play.update(1, 0);                       // spawned at once, still frozen
    assert.ok(play.piece);
    assert.notEqual(play.piece, piece);
    assert.equal(play.piece.active, false);
});

test("watching changes on the server's reply, with the matching sequence", (t) => {
    t.mock.timers.enable({ apis: ["setInterval"] });
    const sent = [], room = { me: {}, drawButtons() {}, send: (_, fields) => sent.push(fields) };
    const watch = new Watch(room);
    watch.toggle();
    watch.toggle();
    assert.equal(watch.own, false);
    watch.receive({ kind: 9, sequence: 2 });
    t.mock.timers.tick(3000);
    assert.deepEqual(sent, Array(2).fill({ kind: 8, sequence: 1, value: 1 }));
    watch.receive({ kind: 9, sequence: 1 });
    watch.receive({ kind: 2, value: 1 });
    watch.receive({ kind: 6, seat: 5 });
    assert.ok(watch.own && watch.watches(0) && !watch.watches(1) && watch.watches(2));
    t.mock.timers.tick(3000);
    assert.equal(sent.length, 2);
    watch.toggle();
    watch.reset();
    t.mock.timers.tick(3000);
    assert.equal(sent.length, 3);
});

test("a snapshot addresses one seat and keeps visible and hidden rows separate", () => {
    const field = new Field();
    field.set(4, -1, 5);
    field.set(2, 19, 3);
    const data = snapshot({ field, team: 1, combo: 7 }, 2, true, true);
    assert.equal(data._5, 2);
    assert.equal(data.to, 7);
    assert.equal(data._7[192], 3);
    assert.equal(data._8[194], 5);
    assert.equal(data._11, 255);
    assert.ok(!snapshot({ field }, 2, false, false)._7.some(Boolean));
});

test("Animation.load stays a promise after the pictures are decoded", async () => {
    const { Animation } = await import("../src/animation.ts");
    const old = globalThis.createImageBitmap;
    globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
    try {
        const pack = { animations: { test: { first: 0, parts: [], pivots: [[0, 0]] } },
                       file: () => new Blob([new Uint8Array([1])]) };
        const animation = new Animation(pack, "test", null);
        const first = animation.load();
        assert.equal(typeof first.then, "function");
        const pictures = await first;
        assert.equal(pictures.length, 1);
        assert.equal(animation.pictures, pictures);
        const again = animation.load();
        assert.equal(typeof again.then, "function");
        assert.equal(await again, pictures);
        assert.equal(await animation.load().catch((error) => { throw error; }), pictures);
    } finally {
        globalThis.createImageBitmap = old;
    }
});

test("animation layers with visibility keys hide after their last shown step", async () => {
    const { Animation } = await import("../src/animation.ts");
    const layer = { shown: true, picture: [0, -1], place: [0, 0], pivot: [0, 0],
                    scale: [1, 1], rotation: [0], look: [1, 255],
                    motions: { shown: [[0, -1, 1], [36, -1, 0]] } };
    const animation = new Animation({ animations: { test: {
        first: 0, pivots: [[0, 0]],
        parts: [{ name: "p", step: 100, steps: 40, layers: [layer] }],
    } } }, "test", null);
    animation.pictures = [{ width: 1, height: 1 }];
    assert.ok(animation.state(layer, 0));
    assert.ok(animation.state(layer, 35));
    assert.equal(animation.state(layer, 36), null);
});

test("digit strips use the original pictures rather than browser fonts", async () => {
    const { WORDS } = await import("../src/words.ts");
    const strips = [
        "iconnumber", "ending_number", "endingl_gagenumminus", "endingl_gagenumplus",
        "event_num", "happyc_num01", "happyc_num02", "happycube_countnum", "hold_01num",
        "pansoono_gage_back_num", "pansoono_popback_num", "pansoono_popback_numl",
        "sha_number", "tet_number_time_2", "speed_number", "tet_number_time",
        "tet_numberlevel", "tet_numberline", "score_mylistnumber", "sg_endingpop_num01",
        "sg_endingpop_num02", "sg_mylistnumber", "sg_number_time_02", "sg_scorenumber",
        "sg_ul_num", "tet_number_only", "tet_number_only_me", "endingl_num01",
        "plus_num", "hold_02",
    ];
    for (const name of strips) assert.equal(name in WORDS, false, name);
});

test("high-level gravity is faster than soft drop and soft drop never slows it", () => {
    const play = new Play(new Field(), { moved() {}, held() {}, landed() {} });
    play.begin();
    play.update(200);                        // spawn freeze ends on this tick
    const row = play.piece.top;
    play.level = 14;                         // fallTime(14) = 7 ms, below default SDF 33 ms
    play.update(6, 33);
    assert.equal(play.piece.top, row);
    play.update(1, 33);
    assert.equal(play.piece.top, row + 1);
});
