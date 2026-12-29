import assert from "node:assert/strict";
import test from "node:test";
import { Play, NEXT } from "../site/play.js";
import { Keys } from "../site/keys.js";
import { Field } from "../site/rules.js";
import { Watch, snapshot } from "../site/watch.js";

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
    assert.equal(seen[2].length, NEXT);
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
    assert.equal(data.to, 2);
    assert.equal(data._7[192], 3);
    assert.equal(data._8[194], 5);
    assert.equal(data._11, 255);
    assert.equal(data._13, 7);
    assert.ok(!snapshot({ field }, 2, false, false)._7.some(Boolean));
});

test("Animation.load stays a promise after the pictures are decoded", async () => {
    const { Animation } = await import("../site/animation.js");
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
