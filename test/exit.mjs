import assert from "node:assert/strict";
import test from "node:test";

globalThis.localStorage = { getItem() { return null; }, setItem() {} };
globalThis.document = { createElement: () => ({ getContext() {} }) };
const {
    newSession, sessionBaseline, ensureSessionBaseline, exitLevelView, exitSessionView, roomRecordLine,
} = await import("../src/exit-logic.ts");

const own = {
    member: "alice", rating: 800, grade: 0, plays: 12, wins: 9, losses: 3,
};

test("the channel-exit session snapshots the member counters once and sums the game events", () => {
    const session = newSession();
    assert.equal(session.baseline, null);
    ensureSessionBaseline(session, own);
    assert.deepEqual(session.baseline, sessionBaseline(own));

    ensureSessionBaseline(session, { ...own, rating: 9999, wins: 999 });
    assert.deepEqual(session.baseline, { rating: 800, plays: 12, wins: 9, losses: 3 });

    session.tp = 1234567;
    session.missions = 2;
    session.cubes = 4;
    const view = exitSessionView(session, {
        ...own, rating: 1000, grade: 1, plays: 15, wins: 12, losses: 3,
    });
    assert.equal(view.tp, "1,234,567 TP획득");
    assert.equal(view.ratingDelta, 200);
    assert.equal(view.plusRating, true);
    assert.equal(view.ratingText, "+200");
    assert.equal(view.record, "3전 3승 0패");
    assert.equal(view.winPercent, "100.00%");
    assert.equal(view.missions, "2개");
    assert.equal(view.cubes, "4개");
});

test("a lost game and no decided games show the red rating field and 0.00%", () => {
    const session = newSession(own);
    session.tp = 0;
    const view = exitSessionView(session, { ...own, rating: 750, plays: 13, wins: 9, losses: 4 });
    assert.equal(view.tp, "0 TP획득");
    assert.equal(view.ratingDelta, -50);
    assert.equal(view.plusRating, false);
    assert.equal(view.ratingText, "-50");
    assert.equal(view.record, "1전 0승 1패");
    assert.equal(view.winPercent, "0.00%");

    const idle = exitSessionView(session, own);
    assert.equal(idle.record, "0전 0승 0패");
    assert.equal(idle.winPercent, "0.00%");
    assert.equal(idle.ratingDelta, 0);
    assert.equal(idle.plusRating, false);
    assert.equal(idle.ratingText, "0");
});

test("the exit gauge uses the same 169 px grade scale as the lobby record", () => {
    const middle = exitLevelView({ grade: 0, rating: 800 });
    assert.deepEqual(middle, {
        last: false, medal: 1, next: "평민(하)", remaining: 200, gauge: 135,
    });
    const fourth = exitLevelView({ grade: 3, rating: 7500 });
    // grade 3 least 6000, next 8700: 169 * 1500 / 2700 = 93.888...
    assert.equal(fourth.next, "중수(하)");
    assert.equal(fourth.remaining, 1200);
    assert.equal(fourth.gauge, 93);
    assert.equal(fourth.medal, 4);
    const top = exitLevelView({ grade: 25, rating: 90000 });
    assert.deepEqual(top, { last: true, medal: 25, next: "", remaining: 0, gauge: 169 });
});

test("the line about the games played in the room names what they changed (0x60a06080)", () => {
    const before = { ...own }, after = { ...own, rating: 830, wins: 11, losses: 4, plays: 15 };
    const line = roomRecordLine("%d played, %d won, %d drawn, %d lost, %s", before, after);
    assert.equal(line, "3 played, 2 won, 0 drawn, 1 lost, +30");
    assert.equal(roomRecordLine("%d", before, own), "");
});
