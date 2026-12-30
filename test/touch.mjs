import assert from "node:assert/strict";
import test from "node:test";
import { TouchGesture, gestureMetrics } from "../src/gesture.ts";
import { Keys } from "../src/keys.ts";

const metrics = gestureMetrics(844, 390);
const rect = { left: 100, top: 50, width: 112, height: 224 }; // split line x = 156
const recogniser = (m = metrics) => {
    const actions = [], soft = [];
    const gesture = new TouchGesture({
        action: (action) => actions.push(action),
        soft: (down) => soft.push(down),
    }, m);
    return { gesture, actions, soft };
};

test("gesture distances adapt to screen size and stay bounded in CSS pixels", () => {
    const small = gestureMetrics(480, 320);
    const phone = gestureMetrics(844, 390);
    const portrait = gestureMetrics(390, 844);
    const tablet = gestureMetrics(1200, 800);
    assert.equal(small.unit, 24);
    assert.equal(tablet.unit, 44);
    assert.equal(phone.unit, portrait.unit);
    assert.ok(small.columnDistance < phone.columnDistance && phone.columnDistance < tablet.columnDistance);
    assert.ok(small.hardDropDistance < phone.hardDropDistance && phone.hardDropDistance < tablet.hardDropDistance);
    assert.ok(phone.hardDropSpeed > 5 * 0.089); // several times the old 8 cells/s (~0.089 px/ms)
    assert.ok(small.touchSlop >= 4 && small.touchSlop < small.tapDistance);
    assert.ok(phone.touchSlop < phone.tapDistance && phone.touchSlop < phone.columnDistance);
    assert.equal(phone.intentLead, 20);
});

test("touch slop absorbs resting jitter and cancels rotation once a drag commits", () => {
    const { gesture, actions } = recogniser();
    gesture.down(1, 150, 200, 0, rect);
    const jitter = metrics.touchSlop * 0.8;
    gesture.move(1, 150 + jitter, 200, 20);
    gesture.move(1, 150, 200 - jitter, 35);
    gesture.move(1, 150, 200, 45);
    gesture.up(1, 150, 200, 70);
    assert.deepEqual(actions, ["counterclockwise"]);

    actions.length = 0;
    gesture.down(2, 150, 200, 100, rect);
    const committed = metrics.touchSlop + 1;
    assert.ok(committed < metrics.tapDistance);
    gesture.move(2, 150 + committed, 200, 125);
    gesture.move(2, 150, 200, 145);        // back inside tap slop before release
    gesture.up(2, 150, 200, 165);
    assert.deepEqual(actions, []);         // committed drag is never a mistapped rotation
});

test("taps rotate CCW left of the board centre and CW right of it", () => {
    const { gesture, actions } = recogniser();
    gesture.down(1, 150, 200, 0, rect);
    gesture.up(1, 150, 200, 80);
    gesture.down(2, 162, 200, 100, rect);
    gesture.up(2, 162, 200, 170);
    assert.deepEqual(actions, ["counterclockwise", "clockwise"]);
});

test("left and right halves stay fixed: tapping the same side rotates the same way", () => {
    const { gesture, actions } = recogniser();
    gesture.down(1, 150, 200, 0, rect);     // < 156 -> CCW
    gesture.up(1, 150, 200, 60);
    gesture.down(2, 150, 200, 80, rect);    // same side stays CCW
    gesture.up(2, 150, 200, 140);
    gesture.pieceChanged();
    gesture.down(3, 150, 200, 160, rect);
    gesture.up(3, 150, 200, 220);
    gesture.down(4, 162, 200, 240, rect);   // > 156 -> CW
    gesture.up(4, 162, 200, 300);
    assert.deepEqual(actions, ["counterclockwise", "counterclockwise", "counterclockwise", "clockwise"]);
});

test("a long press is not a tap and leaving the tap slop cancels rotation", () => {
    const { gesture, actions } = recogniser();
    gesture.down(1, 150, 200, 0, rect);
    gesture.up(1, 150, 200, metrics.tapTime + 1);
    assert.deepEqual(actions, []);

    gesture.down(2, 150, 200, 1000, rect);
    gesture.move(2, 150, 200 + metrics.tapDistance * 1.5, 1050);
    gesture.move(2, 150, 200, 1100);
    gesture.up(2, 150, 200, 1120);
    assert.deepEqual(actions, []);
});

test("horizontal drag moves one column per adaptive column distance and short swipes still move", () => {
    const { gesture, actions } = recogniser();
    const step = metrics.columnDistance;
    gesture.down(1, 200, 200, 0, rect);
    gesture.move(1, 200 + step * 1.2, 200, 16);
    assert.deepEqual(actions, ["right"]);
    gesture.move(1, 200 + step * 2.4, 200, 32);
    assert.deepEqual(actions, ["right", "right"]);
    gesture.move(1, 200 + step * 0.5, 200, 48); // 1.9 cells back
    assert.deepEqual(actions, ["right", "right", "left"]);
    gesture.up(1, 200 + step * 0.5, 200, 60);
    assert.deepEqual(actions, ["right", "right", "left"]); // a drag that already moved is not a tap

    actions.length = 0;
    gesture.down(2, 200, 200, 100, rect);
    gesture.move(2, 200 + step * 0.6, 200, 120);
    gesture.up(2, 200 + step * 0.6, 200, 140);
    assert.deepEqual(actions, ["right"]); // short horizontal swipe still moves one column
});

test("a diagonal drag moves sideways and soft drops at the same time", () => {
    const { gesture, actions, soft } = recogniser();
    const step = metrics.columnDistance;
    gesture.down(1, 100, 100, 0, rect);
    gesture.move(1, 100 + step * 1.2, 100 + metrics.softStart * 1.2, 100);
    assert.deepEqual(actions, ["right"]);
    assert.deepEqual(soft, [true]);
    const y = 100 + metrics.softStart * 1.2;
    gesture.move(1, 100 + step * 2.4, y, 200);   // sideways while soft dropping
    assert.deepEqual(actions, ["right", "right"]);
    assert.deepEqual(soft, [true]);
    gesture.move(1, 100 + step * 2.4, 100 + metrics.softStop * 0.5, 300); // back near start
    assert.deepEqual(soft, [true, false]);
    gesture.up(1, 100 + step * 2.4, 100 + metrics.softStop * 0.5, 350);
    assert.deepEqual(actions, ["right", "right"]);
});

test("soft drop has hysteresis while dragging down and holding", () => {
    const { gesture, soft } = recogniser();
    gesture.down(1, 200, 100, 0, rect);
    gesture.move(1, 200, 100 + metrics.softStart * 1.1, 100);
    assert.deepEqual(soft, [true]);
    gesture.move(1, 200, 100 + (metrics.softStart + metrics.softStop) / 2, 200);
    assert.deepEqual(soft, [true]);       // between stop and start: stays on
    gesture.move(1, 200, 100 + metrics.softStop * 0.5, 300);
    assert.deepEqual(soft, [true, false]);
    gesture.up(1, 200, 100 + metrics.softStop * 0.5, 350);
    assert.deepEqual(soft, [true, false]);
});

test("hard drop needs a long, quick downward flick and holding still cancels it", () => {
    const far = metrics.hardDropDistance * 1.4;
    const fast = recogniser();
    fast.gesture.down(1, 200, 100, 0, rect);
    fast.gesture.move(1, 200, 100 + far / 2, 40);
    fast.gesture.move(1, 200, 100 + far, 80);
    fast.gesture.up(1, 200, 100 + far, 90);
    assert.deepEqual(fast.actions, ["drop"]);
    assert.deepEqual(fast.soft, []);       // pure flick: no soft drop bubble/points

    const held = recogniser();
    held.gesture.down(1, 200, 100, 0, rect);
    held.gesture.move(1, 200, 100 + far / 2, 40);
    held.gesture.move(1, 200, 100 + far, 80);
    held.gesture.up(1, 200, 100 + far, 300);
    assert.deepEqual(held.actions, []);
    assert.deepEqual(held.soft, []);

    const slow = recogniser();
    slow.gesture.down(1, 200, 100, 0, rect);
    slow.gesture.move(1, 200, 100 + far / 2, 200);
    slow.gesture.move(1, 200, 100 + far, 400);
    slow.gesture.up(1, 200, 100 + far, 410);
    assert.deepEqual(slow.actions, []);
    assert.deepEqual(slow.soft, [true, false]); // a slow downward drag is soft drop, not a flick

    const short = recogniser();
    short.gesture.down(1, 200, 100, 0, rect);
    short.gesture.move(1, 200, 100 + metrics.hardDropDistance * 0.6, 30);
    short.gesture.up(1, 200, 100 + metrics.hardDropDistance * 0.6, 40);
    assert.deepEqual(short.actions, []);
});

test("a downward flick cancels a soft drop that had just started", () => {
    const { gesture, actions, soft } = recogniser();
    gesture.down(1, 200, 100, 0, rect);
    const softY = 100 + metrics.softStart * 1.2;
    gesture.move(1, 200, softY, 100);       // slow drag down starts bubbling
    assert.deepEqual(soft, [true]);
    const far = metrics.hardDropDistance * 1.4;
    gesture.move(1, 200, 100 + far, 140);   // accelerate into a drop flick
    assert.deepEqual(soft, [true, false]);
    gesture.up(1, 200, 100 + far, 150);
    assert.deepEqual(actions, ["drop"]);
    assert.deepEqual(soft, [true, false]);
});

test("velocity intent predicts a quick flick slightly short of the full distance", () => {
    const drop = recogniser();
    const dropFar = metrics.hardDropDistance * 0.85;
    drop.gesture.down(1, 200, 100, 0, rect);
    drop.gesture.move(1, 200, 100 + dropFar, 45);
    drop.gesture.up(1, 200, 100 + dropFar, 55);
    assert.deepEqual(drop.actions, ["drop"]);

    const tooShort = recogniser();
    const shortFar = metrics.hardDropDistance * 0.6;
    tooShort.gesture.down(1, 200, 100, 0, rect);
    tooShort.gesture.move(1, 200, 100 + shortFar, 30);
    tooShort.gesture.up(1, 200, 100 + shortFar, 40);
    assert.deepEqual(tooShort.actions, []);

    const hold = recogniser();
    const holdFar = metrics.holdDistance * 0.85;
    hold.gesture.down(1, 200, 400, 0, rect);
    hold.gesture.move(1, 200, 400 - holdFar, 45);
    hold.gesture.up(1, 200, 400 - holdFar, 55);
    assert.deepEqual(hold.actions, ["hold"]);
});

test("a mostly horizontal diagonal swipe stays a drag instead of hard dropping", () => {
    const { gesture, actions } = recogniser();
    const far = metrics.hardDropDistance * 1.4;
    const drift = far * 2.5;
    gesture.down(1, 100, 100, 0, rect);
    gesture.move(1, 100 + drift, 100 + far, 40);
    gesture.up(1, 100 + drift, 100 + far, 50);
    assert.equal(actions.includes("drop"), false);
    assert.ok(actions.includes("right"));
});

test("a sideways drift during a hard drop flick is discarded: pure hard drop only", () => {
    const { gesture, actions } = recogniser();
    const far = metrics.hardDropDistance * 1.4;
    // One diagonal event: horizontal component must not leak before the drop.
    gesture.down(1, 100, 100, 0, rect);
    gesture.move(1, 100 + metrics.columnDistance * 1.2, 100 + far, 40);
    gesture.up(1, 100 + metrics.columnDistance * 1.2, 100 + far, 45);
    assert.deepEqual(actions, ["drop"]);

    // Multiple events drifting several columns across during the same flick.
    actions.length = 0;
    gesture.down(2, 100, 100, 100, rect);
    gesture.move(2, 100 + metrics.columnDistance * 1.5, 100 + far * 0.4, 125);
    gesture.move(2, 100 - metrics.columnDistance * 1.2, 100 + far * 0.8, 145);
    gesture.move(2, 100 - metrics.columnDistance * 3.1, 100 + far, 160);
    gesture.up(2, 100 - metrics.columnDistance * 3.1, 100 + far, 165);
    assert.deepEqual(actions, ["drop"]);
});

test("a downward flick that slows down becomes a normal diagonal drag on release", () => {
    const { gesture, actions } = recogniser();
    const far = metrics.hardDropDistance * 1.4;
    gesture.down(1, 100, 100, 0, rect);
    gesture.move(1, 100 + metrics.columnDistance * 2.7, 100 + far, 40);
    gesture.move(1, 100 + metrics.columnDistance * 2.7, 100 + far, 400); // held, not dropped
    gesture.up(1, 100 + metrics.columnDistance * 2.7, 100 + far, 410);
    assert.deepEqual(actions, ["right", "right"]);
});

test("a quick upward flick holds the piece while a slow drag does not", () => {
    const fast = recogniser();
    fast.gesture.down(1, 200, 400, 0, rect);
    fast.gesture.move(1, 200, 400 - metrics.holdDistance * 1.4, 40);
    fast.gesture.up(1, 200, 400 - metrics.holdDistance * 1.4, 45);
    assert.deepEqual(fast.actions, ["hold"]);

    const drifted = recogniser();
    drifted.gesture.down(1, 200, 400, 0, rect);
    drifted.gesture.move(1, 200 + metrics.columnDistance * 2.2, 400 - metrics.holdDistance * 1.4, 40);
    drifted.gesture.up(1, 200 + metrics.columnDistance * 2.2, 400 - metrics.holdDistance * 1.4, 45);
    assert.deepEqual(drifted.actions, ["hold"]); // pure hold, no sideways steps

    const slow = recogniser();
    slow.gesture.down(1, 200, 400, 0, rect);
    slow.gesture.move(1, 200, 400 - metrics.holdDistance * 1.4, 300);
    slow.gesture.up(1, 200, 400 - metrics.holdDistance * 1.4, 305);
    assert.deepEqual(slow.actions, []);
});

test("multiple fingers combine: drag + soft drop + tap rotate / second drag", () => {
    const { gesture, actions, soft } = recogniser();
    gesture.down(1, 200, 300, 0, rect);
    const softY = 300 + metrics.softStart * 1.2;
    gesture.move(1, 200, softY, 100);
    assert.deepEqual(soft, [true]);

    gesture.down(2, 150, 200, 110, rect);  // left-half tap while finger 1 holds soft drop
    gesture.up(2, 150, 200, 170);
    assert.deepEqual(actions, ["counterclockwise"]);
    assert.deepEqual(soft, [true]);

    gesture.down(3, 300, 200, 180, rect);  // a third finger drags sideways
    gesture.move(3, 300 + metrics.columnDistance * 1.2, 200, 200);
    assert.deepEqual(actions, ["counterclockwise", "right"]);
    gesture.up(3, 300 + metrics.columnDistance * 1.2, 200, 220);
    assert.deepEqual(soft, [true]);

    gesture.up(1, 200, softY, 250);
    assert.deepEqual(soft, [true, false]);
    assert.equal(gesture.pointerCount, 0);
});

test("soft drop stays on until every downward finger releases or leaves the zone", () => {
    const { gesture, soft } = recogniser();
    gesture.down(1, 150, 100, 0, rect);
    gesture.down(2, 250, 100, 10, rect);
    gesture.move(1, 150, 100 + metrics.softStart * 1.1, 100);
    gesture.move(2, 250, 100 + metrics.softStart * 1.1, 110);
    assert.deepEqual(soft, [true]);
    gesture.move(1, 150, 100 + metrics.softStop * 0.5, 200); // first leaves zone, second still down
    assert.deepEqual(soft, [true]);
    gesture.move(2, 250, 100 + metrics.softStop * 0.5, 210);
    assert.deepEqual(soft, [true, false]);
    gesture.up(1, 150, 100 + metrics.softStop * 0.5, 250);
    gesture.up(2, 250, 100 + metrics.softStop * 0.5, 260);
});

test("swipes starting on a button are gestures, but a button tap is left for the click", () => {
    const { gesture, actions } = recogniser();
    gesture.down(1, 150, 200, 0, rect, { taps: false });
    assert.equal(gesture.up(1, 150, 200, 80), false);
    assert.deepEqual(actions, []);

    gesture.down(2, 150, 200, 100, rect, { taps: false });
    gesture.move(2, 150 + metrics.columnDistance * 1.2, 200, 130);
    assert.equal(gesture.up(2, 150 + metrics.columnDistance * 1.2, 200, 150), true);
    assert.deepEqual(actions, ["right"]);
});

test("pieceChanged clears horizontal leftovers and cancelAll releases soft drop", () => {
    const { gesture, actions, soft } = recogniser();
    gesture.down(1, 200, 200, 0, rect);
    gesture.move(1, 200 + metrics.columnDistance * 0.6, 200, 20);
    gesture.pieceChanged();
    gesture.move(1, 200 + metrics.columnDistance * 1.2, 200, 40);
    assert.deepEqual(actions, []);
    gesture.up(1, 200 + metrics.columnDistance * 1.2, 200, 60);
    assert.deepEqual(actions, []);          // leftover drag does not move on release either

    gesture.down(2, 150, 100, 100, rect);
    gesture.move(2, 150, 100 + metrics.softStart * 1.1, 200);
    assert.deepEqual(soft, [true]);
    gesture.pieceChanged();
    assert.deepEqual(soft, [true]);         // a held Down stays held across pieces
    gesture.cancelAll();
    assert.deepEqual(soft, [true, false]);
    assert.equal(gesture.pointerCount, 0);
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
