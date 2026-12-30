import assert from "node:assert/strict";
import test from "node:test";
import { TouchGesture } from "../src/gesture.ts";
import { Keys } from "../src/keys.ts";

const rect = { left: 0, top: 0, width: 112, height: 224 };
const recogniser = () => {
    const actions = [], soft = [];
    const gesture = new TouchGesture({
        action: (action) => actions.push(action),
        soft: (down) => soft.push(down),
    });
    return { gesture, actions, soft };
};

test("sideways press-and-drag moves once per threshold in both directions", () => {
    const { gesture, actions, soft } = recogniser();
    gesture.down(1, 50, 100, 0, rect);
    gesture.move(1, 68, 100, 10);
    assert.deepEqual(actions, ["right"]);
    gesture.move(1, 86, 100, 20);
    assert.deepEqual(actions, ["right", "right"]);
    gesture.move(1, 50, 100, 30);
    assert.deepEqual(actions, ["right", "right", "left", "left"]);
    gesture.up(1, 50, 100, 40);
    assert.deepEqual(actions, ["right", "right", "left", "left"]);
    assert.deepEqual(soft, []);
});

test("a short tap rotates by the half of the playfield, a long press does not", () => {
    const { gesture, actions } = recogniser();
    gesture.down(1, 20, 50, 0, rect);
    gesture.up(1, 20, 51, 100);
    gesture.down(1, 90, 50, 0, rect);
    gesture.up(1, 90, 50, 100);
    assert.deepEqual(actions, ["counterclockwise", "clockwise"]);
    actions.length = 0;
    gesture.down(1, 20, 50, 0, rect);
    gesture.up(1, 20, 50, 400);
    assert.deepEqual(actions, []);
});

test("dragging down holds soft drop without slamming; a fast downward flick hard drops", () => {
    const slow = recogniser();
    slow.gesture.down(1, 50, 50, 0, rect);
    slow.gesture.move(1, 50, 70, 100);
    slow.gesture.move(1, 50, 90, 200);
    assert.deepEqual(slow.soft, [true]);
    slow.gesture.up(1, 50, 95, 400);
    assert.deepEqual(slow.soft, [true, false]);
    assert.deepEqual(slow.actions, []);

    const fast = recogniser();
    fast.gesture.down(1, 50, 50, 0, rect);
    fast.gesture.move(1, 50, 90, 40);
    fast.gesture.move(1, 50, 130, 80);
    fast.gesture.up(1, 50, 140, 90);
    assert.deepEqual(fast.soft, [true, false]);
    assert.deepEqual(fast.actions, ["drop"]);
});

test("a fast upward swipe holds the piece", () => {
    const { gesture, actions, soft } = recogniser();
    gesture.down(1, 50, 150, 0, rect);
    gesture.move(1, 50, 110, 40);
    gesture.move(1, 50, 70, 80);
    gesture.up(1, 50, 60, 90);
    assert.deepEqual(actions, ["hold"]);
    assert.deepEqual(soft, []);
});

test("touch buttons use a longer first sideways delay so a tap is one move", () => {
    const actions = [];
    const keys = new Keys((action) => actions.push(action),
        { speeds: { das: 100, arr: 50, sdf: 33 } });
    keys.pressAction("left", "touch:left:1", { touch: true });
    assert.deepEqual(actions, ["left"]);
    keys.update(179);
    assert.equal(actions.length, 1);
    keys.update(1);
    assert.equal(actions.length, 2);
    keys.update(49);
    assert.equal(actions.length, 2);
    keys.update(1);
    assert.equal(actions.length, 3);
    keys.releaseAction("touch:left:1");
    assert.equal(keys.sideways(), undefined);

    keys.pressAction("down", "touch:down:1", { touch: true });
    assert.equal(keys.softDrop(), 33);
    keys.releaseAction("touch:down:1");
    assert.equal(keys.softDrop(), undefined);
});

test("a zero keyboard DAS keeps its twelve-step burst on keys but not on touch", () => {
    const touchActions = [];
    const touchKeys = new Keys((action) => touchActions.push(action),
        { speeds: { das: 0, arr: 50, sdf: 33 } });
    touchKeys.pressAction("left", "touch:left:1", { touch: true });
    assert.deepEqual(touchActions, ["left"]);
    touchKeys.releaseAction("touch:left:1");

    const keyActions = [];
    const keys = new Keys((action) => keyActions.push(action),
        { speeds: { das: 0, arr: 50, sdf: 33 } });
    keys.press({ code: "ArrowLeft", repeat: false });
    assert.equal(keyActions.length, 12);
});

test("cancelling a gesture releases soft drop and clears the pointer", () => {
    const { gesture, actions, soft } = recogniser();
    gesture.down(5, 50, 50, 0, rect);
    gesture.move(5, 50, 80, 100);
    assert.deepEqual(soft, [true]);
    gesture.cancel();
    assert.deepEqual(soft, [true, false]);
    assert.deepEqual(actions, []);
    assert.equal(gesture.pointerId, null);
});
