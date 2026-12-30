import assert from "node:assert/strict";
import test from "node:test";
import { TouchGesture } from "../src/gesture.ts";
import { Keys } from "../src/keys.ts";

// 200 x 400 field = 20 px cells; field bottom is at screen y = 450.
const rect = { left: 100, top: 50, width: 200, height: 400 };
const recogniser = () => {
    const actions = [], soft = [];
    const gesture = new TouchGesture({
        action: (action) => actions.push(action),
        soft: (down) => soft.push(down),
    });
    return { gesture, actions, soft };
};

test("horizontal drag moves the piece one column per 1.4 cells", () => {
    const { gesture, actions } = recogniser();
    gesture.down(1, 150, 200, 0, rect);
    gesture.move(1, 180, 200, 16);          // 30 px = 1.5 cells right
    assert.deepEqual(actions, ["right"]);
    gesture.move(1, 210, 200, 32);          // another 1.5 cells
    assert.deepEqual(actions, ["right", "right"]);
    gesture.move(1, 160, 200, 48);          // 2.5 cells left: one left, remainder carried
    assert.deepEqual(actions, ["right", "right", "left"]);
    gesture.up(1, 160, 200, 60);
    assert.deepEqual(actions, ["right", "right", "left"]);
});

test("taps rotate counterclockwise on the left half and clockwise on the right", () => {
    const { gesture, actions } = recogniser();
    gesture.down(1, 190, 200, 0, rect);     // 4.5 cells, left of centre 5
    gesture.up(1, 190, 200, 80);
    gesture.down(1, 210, 200, 100, rect);   // 5.5 cells, right of centre
    gesture.up(1, 210, 200, 180);
    assert.deepEqual(actions, ["counterclockwise", "clockwise"]);
});

test("after a counterclockwise tap the split moves one column left until clockwise/new piece", () => {
    const { gesture, actions } = recogniser();
    gesture.down(1, 190, 200, 0, rect);     // 4.5 cells -> CCW
    gesture.up(1, 190, 200, 60);
    gesture.down(1, 190, 200, 80, rect);    // now >= 4 cells -> CW
    gesture.up(1, 190, 200, 140);
    assert.deepEqual(actions, ["counterclockwise", "clockwise"]);

    actions.length = 0;
    gesture.down(1, 190, 200, 160, rect);
    gesture.up(1, 190, 200, 220);
    assert.deepEqual(actions, ["counterclockwise"]);  // CW reset the line to 5
    gesture.pieceChanged();
    gesture.down(1, 190, 200, 240, rect);
    gesture.up(1, 190, 200, 300);
    assert.deepEqual(actions, ["counterclockwise", "counterclockwise"]);
});

test("a long press does not rotate, and leaving the tap box cancels a tap", () => {
    const { gesture, actions } = recogniser();
    gesture.down(1, 190, 200, 0, rect);
    gesture.up(1, 190, 200, 1001);
    assert.deepEqual(actions, []);

    gesture.down(1, 190, 200, 2000, rect);
    gesture.move(1, 190, 230, 2050);        // 1.5 cells down leaves the 1.399 box
    gesture.move(1, 190, 200, 2100);        // return to the start
    gesture.up(1, 190, 200, 2120);
    assert.deepEqual(actions, []);
});

test("dragging down and holding soft drops without hard dropping on release", () => {
    const { gesture, actions, soft } = recogniser();
    gesture.down(1, 200, 200, 0, rect);
    gesture.move(1, 200, 220, 100);         // 1 cell down
    assert.deepEqual(soft, []);
    gesture.move(1, 200, 240, 200);         // 2 cells down -> soft drop
    assert.deepEqual(soft, [true]);
    gesture.move(1, 200, 220, 300);         // drag back up -> stops soft drop
    assert.deepEqual(soft, [true, false]);
    gesture.move(1, 200, 240, 400);         // drag down again -> soft drop again
    assert.deepEqual(soft, [true, false, true]);
    gesture.up(1, 200, 240, 600);           // hold still, then lift: no hard drop
    assert.deepEqual(soft, [true, false, true, false]);
    assert.deepEqual(actions, []);
});

test("a quick downward flick hard drops, but holding still first does not", () => {
    const fast = recogniser();
    fast.gesture.down(1, 200, 100, 0, rect);
    fast.gesture.move(1, 200, 130, 40);     // 1.5 cells down in 40 ms
    fast.gesture.up(1, 200, 130, 45);
    assert.deepEqual(fast.actions, ["drop"]);
    assert.deepEqual(fast.soft, []);

    const held = recogniser();
    held.gesture.down(1, 200, 100, 0, rect);
    held.gesture.move(1, 200, 130, 40);
    held.gesture.up(1, 200, 130, 400);      // waited 360 ms before lifting
    assert.deepEqual(held.actions, []);
});

test("a quick upward flick holds the piece", () => {
    const { gesture, actions, soft } = recogniser();
    gesture.down(1, 200, 300, 0, rect);
    gesture.move(1, 200, 270, 40);          // 1.5 cells up in 40 ms
    gesture.up(1, 200, 270, 45);
    assert.deepEqual(actions, ["hold"]);
    assert.deepEqual(soft, []);
});

test("a vertical flick with sideways drift does not move the piece sideways", () => {
    const { gesture, actions } = recogniser();
    gesture.down(1, 150, 100, 0, rect);
    gesture.move(1, 166, 130, 40);
    gesture.move(1, 150, 160, 80);
    gesture.up(1, 150, 160, 85);
    assert.deepEqual(actions, ["drop"]);
});

test("slow downward drag does not hard drop, and cancel releases soft drop", () => {
    const slow = recogniser();
    slow.gesture.down(1, 200, 100, 0, rect);
    slow.gesture.move(1, 200, 130, 200);
    slow.gesture.up(1, 200, 130, 400);
    assert.deepEqual(slow.actions, []);

    const cancelled = recogniser();
    cancelled.gesture.down(1, 200, 100, 0, rect);
    cancelled.gesture.move(1, 200, 140, 40);
    assert.deepEqual(cancelled.soft, [true]);
    cancelled.gesture.cancel();
    assert.deepEqual(cancelled.soft, [true, false]);
    assert.deepEqual(cancelled.actions, []);
    assert.equal(cancelled.gesture.pointerId, null);
});

test("touch soft drop is held through Keys without an initial action", () => {
    const actions = [];
    const keys = new Keys((action) => actions.push(action), { speeds: { das: 145, arr: 33, sdf: 33 } });
    keys.pressAction("down", "touch:gesture:down");
    assert.deepEqual(actions, []);
    assert.equal(keys.softDrop(), 33);
    keys.releaseAction("touch:gesture:down");
    assert.equal(keys.softDrop(), undefined);
});
