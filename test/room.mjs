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
    assert.equal(play.piece.type, seen[1][0]);
    assert.equal(play.hold(), true);
    assert.equal(seen.length, 3);
    assert.equal(seen[2].length, NEXT);
    assert.deepEqual(seen[2], play.queue);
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
    assert.notEqual(play.piece, piece);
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
