import assert from "node:assert/strict";
import test from "node:test";
import { Play } from "../src/play.ts";
import { Field, fallTime, levelOf } from "../src/rules.ts";
import {
    MARATHON, FORTY, ULTRA, POINTS, TRACKS, EFFECTS, SOUNDS, ULTRA_GAMES,
    landingScore, startTrack, marathonTrack, trackChange, speedForMode,
    ultraGameCount, ultraLocked, gateDigits, timeDigits, countdown, elapsedDigits,
    clock, recordTime, formatRecord, formatBest, formatResult, percent, resultPercent,
    rankingText, isNewRecord, finishState, recordChanged, lineDisplay, modeHud,
    stackHeight, reportMeta, flyingDigits, flyingX, flyingY, marathonLevel, scoringKind,
} from "../src/single-logic.ts";

test("landing points add combo and hard-drop points to the level's table", () => {
    assert.deepEqual(POINTS, [100, 300, 500, 800, 1200, 800, 1200, 1600, 1200, 1800, 2400, 400, 100, 200, 300, 0]);
    assert.deepEqual(landingScore(0, 0, 1, 0), { base: 100, drop: 0, total: 100 });
    assert.deepEqual(landingScore(3, 1, 2, 4), { base: 1700, drop: 8, total: 1708 });
    assert.deepEqual(landingScore(15, 5, 0, 3), { base: 0, drop: 6, total: 6 });
    assert.deepEqual(landingScore(11, 0, 1, 0), { base: 400, drop: 0, total: 400 });

    const seen = [];
    const play = new Play(new Field(), { moved() {}, landed(_, landing) { seen.push(landing); } });
    play.begin();
    play.drop();
    assert.ok(seen[0].rows > 0);
});

test("a gravity lock passes no hard-drop rows", () => {
    const seen = [];
    const play = new Play(new Field(), { moved() {}, landed(_, landing) { seen.push(landing); } });
    play.begin();
    for (let at = 0; at < 100 && !seen.length; at++) play.update(8, 0);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].rows, 0);
    assert.equal(seen[0].hardRows, 0);
});

test("soft drop scores a point per row and a rotated O hard-drops one row less", () => {
    const seen = [], drops = [];
    const play = new Play(new Field(), {
        moved() {}, held() {}, landed(_, landing) { seen.push(landing); },
        softDrop(rows) { drops.push(rows); },
    });
    play.begin();
    play.update(200);                               // spawn freeze finishes
    const before = play.piece.top;
    play.update(1000);                              // gravity, no soft drop
    assert.equal(play.piece.top, before + 1);
    assert.deepEqual(drops, []);
    play.update(1000, 33);                          // held Down
    assert.equal(play.piece.top, before + 2);
    assert.deepEqual(drops, [1]);
    play.update(1, 0);                              // SDF 0 jumps to the floor and scores rows
    assert.ok(play.isDown());
    assert.ok(drops.length > 1);
    play.update(1, 0);
    play.update(500, 0);
    assert.equal(seen.at(-1).rows, 0);

    const square = new Play(new Field(), {
        moved() {}, held() {}, landed(_, landing) { seen.push(landing); },
    });
    square.enter(1, null, false);                   // O, rotation 0
    square.drop();
    const flat = seen.at(-1);
    assert.equal(flat.rows, 20);
    assert.equal(flat.hardRows, 20);
    const uprightPlay = new Play(new Field(), {
        moved() {}, held() {}, landed(_, landing) { seen.push(landing); },
    });
    uprightPlay.enter(1, null, false);
    uprightPlay.act("clockwise");                    // O rotation 1 has offsetY 2
    uprightPlay.drop();
    const upright = seen.at(-1);
    assert.equal(upright.rows, 20);
    assert.equal(upright.hardRows, 19);

    // Already grounded with offsetY 2: desktop computes rows - offsetY + 1 = -1.
    const grounded = new Play(new Field(), {
        moved() {}, held() {}, landed(_, landing) { seen.push(landing); },
    });
    grounded.enter(1, null, false);
    grounded.act("clockwise");
    grounded.piece.top = grounded.field.landing(grounded.piece);
    grounded.drop();
    const still = seen.at(-1);
    assert.equal(still.rows, 0);
    assert.equal(still.hardRows, -1);
    assert.equal(landingScore(still.kind, 0, 0, still.hardRows).drop, -2);
});

test("the max combo count counts the first clearing piece (BasicData last byte)", () => {
    const field = new Field();
    for (let col = 0; col < 10; col++) if (col !== 4 && col !== 5) field.set(col, 19, 3);
    const play = new Play(field, { moved() {}, held() {}, landed() {} });
    play.enter(1, null, false);                     // O fills columns 4 and 5
    play.drop();
    assert.equal(play.tally.lines, 1);
    assert.equal(play.tally.combo, 0);              // reports use max combo count - 1
    assert.equal(play.tally.comboCount, 1);         // BasicData uses the count
});

test("Single Marathon reports raw lines clamped to 14; gravity/display level is lines/10", () => {
    const lines = [0, 3, 4, 5, 7, 8, 11, 12, 13, 14, 49, 50, 100, 150];
    assert.deepEqual(lines.map(marathonLevel),
        [0, 3, 4, 5, 7, 8, 11, 12, 13, 14, 14, 14, 14, 14]);
    assert.deepEqual(lines.map(levelOf),
        [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 4, 5, 10, 14]);
    assert.equal(fallTime(levelOf(14)), 792);              // line 14 / shown level 2
    assert.equal(trackChange(marathonLevel(5)), TRACKS[1]);
    assert.equal(trackChange(marathonLevel(8)), TRACKS[2]);
    assert.equal(trackChange(marathonLevel(12)), TRACKS[3]);
    assert.equal(trackChange(marathonLevel(50)), null);
    assert.equal(trackChange(marathonLevel(80)), null);
    assert.equal(trackChange(marathonLevel(120)), null);
});

test("Marathon changes its track at levels 5, 8 and 12; other modes start among eight", () => {
    assert.equal(startTrack(MARATHON, () => 0.99), TRACKS[0]);
    assert.equal(startTrack(FORTY, () => 0), TRACKS[0]);
    assert.equal(startTrack(FORTY, () => 0.99), TRACKS[7]);
    assert.equal(startTrack(ULTRA, () => 0.5), TRACKS[4]);
    assert.equal(TRACKS.length, 8);
    assert.deepEqual([0, 4, 5, 7, 8, 11, 12, 14].map(marathonTrack),
        [TRACKS[0], TRACKS[0], TRACKS[1], TRACKS[1], TRACKS[2], TRACKS[2], TRACKS[3], TRACKS[3]]);
    assert.deepEqual([4, 5, 8, 12, 13].map(trackChange), [null, TRACKS[1], TRACKS[2], TRACKS[3], null]);
    assert.equal(speedForMode(FORTY, 9), 1);
    assert.equal(speedForMode(ULTRA, 9), 9);
});

test("Ultra asks for 500 games, a PC room or T10006", () => {
    assert.equal(ultraGameCount({ wins: 10, losses: 20, k29e: 5 },
        [{ plays: 100 }, { plays: 200 }, { plays: 50 }]), 385);
    assert.equal(ultraGameCount({}, []), 0);
    assert.equal(ultraLocked({ total: 499 }), true);
    assert.equal(ultraLocked({ total: ULTRA_GAMES }), false);
    assert.equal(ultraLocked({ total: 0, pcRoom: true }), false);
    assert.equal(ultraLocked({ total: 0, hasItem: true }), false);
    assert.deepEqual(gateDigits(0), [0, 0, 0]);
    assert.deepEqual(gateDigits(42), [2, 4, 0]);
    assert.deepEqual(gateDigits(499), [9, 9, 4]);
});

test("the Ultra countdown and clocks follow the client's digits", () => {
    assert.deepEqual(timeDigits(6150), [0, 5, 1, 0, 1, 0]);
    assert.equal(clock(6150), "01:01:50");
    assert.equal(clock(507), "00:05:07");
    assert.equal(clock(360000), "00:00:00");
    assert.equal(recordTime(507), "0:5:07");
    assert.equal(recordTime(6150), "1:1:50");
    assert.deepEqual(countdown(0), { remaining: 12000, critical: false, digits: [0, 0, 2, 0] });
    assert.deepEqual(countdown(110000), { remaining: 1000, critical: false, digits: [0, 1, 0, 0] });
    assert.deepEqual(countdown(110010), { remaining: 999, critical: true, digits: [9, 0, 0, 0] });
    assert.deepEqual(countdown(120000), { remaining: 0, critical: true, digits: [0, 0, 0, 0] });
    assert.deepEqual(elapsedDigits(61000), [0, 1, 0, 1]);
    assert.deepEqual(elapsedDigits(3599000), [5, 9, 5, 9]);
});

test("records, bests and ranks are written as in the panels", () => {
    assert.equal(formatRecord(FORTY, 0), "기록없음");
    assert.equal(formatRecord(MARATHON, 0), "기록없음");
    assert.equal(formatRecord(MARATHON, 1234), "1234점");
    assert.equal(formatRecord(FORTY, 507), "0:5:07");
    assert.equal(formatBest(MARATHON, 0), "0점");
    assert.equal(formatBest(MARATHON, 1234), "1234점");
    assert.equal(formatBest(FORTY, 0), "00:00:00");
    assert.equal(formatBest(FORTY, 6150), "01:01:50");
    assert.equal(formatResult(FORTY, 0), "00:00:00");
    assert.equal(formatResult(ULTRA, 999), "999점");
    assert.equal(rankingText(0, 0), "기록이 없습니다.");
    assert.equal(rankingText(3, 12), "3위 (25.00%)");
    assert.equal(rankingText(2, 3), "2위 (66.67%)");
    assert.equal(percent(1, 0), "0.00");
    assert.equal(resultPercent(1, 0), "");
    assert.equal(resultPercent(2, 3), "66.67");
});

test("the end of a game picks its record, sound and effect", () => {
    assert.equal(isNewRecord(MARATHON, 100, 100), false);
    assert.equal(isNewRecord(MARATHON, 101, 100), true);
    assert.equal(isNewRecord(MARATHON, 0, 0), false);
    assert.equal(isNewRecord(FORTY, 100, 0), true);
    assert.equal(isNewRecord(FORTY, 100, 100), false);
    assert.equal(isNewRecord(FORTY, 100, 0, false), false);

    assert.deepEqual(finishState(MARATHON, "s_hsv_gameover", false, 0, 0),
        { completed: true, newRecord: false, state: 0, effect: EFFECTS[0], sound: SOUNDS[0] });
    assert.deepEqual(finishState(MARATHON, "s_hsv_gameover", false, 101, 100),
        { completed: true, newRecord: true, state: 3, effect: EFFECTS[3], sound: SOUNDS[3] });
    assert.deepEqual(finishState(FORTY, "s_hsv_gameover", false, 100, 0),
        { completed: false, newRecord: false, state: 0, effect: EFFECTS[0], sound: SOUNDS[0] });
    assert.deepEqual(finishState(FORTY, "s_hsv_clear", true, 100, 0),
        { completed: true, newRecord: true, state: 3, effect: EFFECTS[3], sound: SOUNDS[3] });
    assert.deepEqual(finishState(FORTY, "s_hsv_clear", true, 100, 100),
        { completed: true, newRecord: false, state: 2, effect: EFFECTS[2], sound: SOUNDS[1] });
    assert.deepEqual(finishState(ULTRA, "s_hsv_timeover", false, 500, 500),
        { completed: true, newRecord: false, state: 1, effect: EFFECTS[1], sound: SOUNDS[1] });
    assert.deepEqual(finishState(ULTRA, "s_hsv_timeover", false, 501, 500),
        { completed: true, newRecord: true, state: 3, effect: EFFECTS[3], sound: SOUNDS[3] });
    assert.equal(recordChanged(0, 100), true);
    assert.equal(recordChanged(100, 100), false);
    assert.deepEqual(EFFECTS, ["s_hsv_gameover", "s_hsv_timeover", "s_hsv_clear", "s_hsv_record"]);
    assert.deepEqual(SOUNDS, ["TE_BG_lose1", "TE_BG_win1", "TE_BG_win1", "TE_SE_NewRecord"]);
});

test("40 lines shows its remaining lines and each mode shows its panels", () => {
    assert.deepEqual(lineDisplay(40), { critical: false, digit: 0, shown: [true, true, false], digits: [0, 4, 0] });
    assert.deepEqual(lineDisplay(10), { critical: false, digit: 0, shown: [true, true, false], digits: [0, 1, 0] });
    assert.deepEqual(lineDisplay(9), { critical: true, digit: 9, shown: [false, false, false], digits: [0, 0, 0] });
    assert.deepEqual(lineDisplay(0), { critical: true, digit: 0, shown: [false, false, false], digits: [0, 0, 0] });
    assert.deepEqual(lineDisplay(100), { critical: false, digit: 0, shown: [true, true, true], digits: [0, 0, 1] });
    assert.deepEqual(modeHud(MARATHON),
        { lines: true, playtime: true, remaining: false, countdown: false, scoretime: 0, gamespeed: false });
    assert.deepEqual(modeHud(FORTY),
        { lines: false, playtime: true, remaining: true, countdown: false, scoretime: 1, gamespeed: true });
    assert.deepEqual(modeHud(ULTRA),
        { lines: true, playtime: false, remaining: false, countdown: true, scoretime: 2, gamespeed: false });
});

test("the stack height skips hidden rows and the report keeps level, speed and height", () => {
    const field = new Field();
    assert.equal(stackHeight(field), 20);
    field.set(4, -1, 5);
    assert.equal(stackHeight(field), 20);
    field.set(2, 5, 3);
    field.set(9, 19, 1);
    assert.equal(stackHeight(field), 5);
    const fresh = new Field();
    fresh.set(9, 19, 1);
    assert.equal(stackHeight(fresh), 19);
    assert.deepEqual(reportMeta({ mode: FORTY, level: 4, speed: 5, lines: 12, field }),
        { _7: 12, _8: 4, _9: 5 });
    assert.deepEqual(reportMeta({ mode: MARATHON, level: 2, speed: 5, lines: 27, field }),
        { _7: 14, _8: 0, _9: 5 });
    assert.deepEqual(reportMeta({ mode: MARATHON, level: 0, speed: 5, lines: 3, field }),
        { _7: 3, _8: 0, _9: 5 });
    assert.deepEqual(reportMeta({ mode: ULTRA, level: 0, speed: 5, lines: 20, field }),
        { _7: 14, _8: 0, _9: 5 });
});

test("flying scores put up to five digits right to left from the landing row", () => {
    assert.deepEqual(flyingDigits(0), []);
    assert.deepEqual(flyingDigits(1205), [
        { place: 0, digit: 5 }, { place: 1, digit: 0 }, { place: 2, digit: 2 }, { place: 3, digit: 1 },
    ]);
    assert.deepEqual(flyingDigits(100000).map(({ place, digit }) => [place, digit]),
        [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]]);
    assert.equal(flyingX(0), 540);
    assert.equal(flyingX(4), 460);
    assert.equal(flyingY(0), 100);
    assert.equal(flyingY(18), 496);
});

test("a mini T-spin double or triple keeps its attack kind but scores no base points (0x57c8e0)", () => {
    assert.equal(scoringKind(6, 1, 2), 15);
    assert.equal(scoringKind(9, 1, 3), 15);
    assert.equal(scoringKind(5, 1, 1), 5);
    assert.equal(scoringKind(13, 1, 1), 13);
    assert.equal(scoringKind(12, 1, 0), 12);
    assert.equal(scoringKind(6, 2, 2), 6);
    assert.equal(scoringKind(8, 0, 1), 8);
    assert.deepEqual(landingScore(scoringKind(6, 1, 2), 0, 1, 0), { base: 0, drop: 0, total: 0 });
});
