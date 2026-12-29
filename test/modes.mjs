import assert from "node:assert/strict";
import test from "node:test";
import {
    PATTERN_BITMAPS, SHADOW_DELAY, SHADOW_TIME_LIMIT, SURVIVAL_BASE, SURVIVAL_SLOTS, SurvivalPatterns,
    SurvivalTimer, TARGET_CELLS, chooseLineUpVariant, countTargets, gageInfoFields, gageSeat,
    generatePatternSlot, iAmClearFields, isTargetCell, judgePlaces, lineUpFields, paintingBetter,
    paintingCanEnd, paintingPercent, paintingRank, paintingStats, parseGageInfo, patternRows,
    placesPainting, placesRace, raceBarValue, raceLiveRanks, raceMarkerY, racePairValid,
    skipCountFields, survivalThreshold, targetsInRows,
} from "../site/modes.js";
import { Field, Piece, cellsOf } from "../site/rules.js";
import { Play } from "../site/play.js";

test("Race targets are ':' and ';' cells, counted per map and cleared rows", () => {
    assert.deepEqual(TARGET_CELLS, [58, 59]);
    assert.equal(isTargetCell(58), true);
    assert.equal(isTargetCell(59), true);
    assert.equal(isTargetCell(60), false);
    const cells = new Uint8Array(200);
    cells[0] = 58; cells[1] = 59; cells[10] = 58; cells[199] = 1;
    assert.equal(countTargets(cells), 3);
    assert.equal(targetsInRows(cells, [0]), 2);
    assert.equal(targetsInRows(cells, [0, 1]), 3);
    assert.equal(targetsInRows(cells, [-1]), 0);
});

test("Race GageInfo has 13 u32 fields, own seat filled and the rest -1", () => {
    const fields = gageInfoFields(2, 50, 17, 3);
    assert.deepEqual(Object.keys(fields), ["_0", "_1", "_2", "_3", "_4", "_5", "_6",
                                          "_7", "_8", "_9", "_10", "_11", "_12"]);
    assert.equal(fields._0, 50);
    assert.deepEqual([fields._1, fields._2, fields._3, fields._4, fields._5, fields._6],
        [0xFFFFFFFF, 0xFFFFFFFF, 17, 0xFFFFFFFF, 0xFFFFFFFF, 0xFFFFFFFF]);
    assert.deepEqual([fields._7, fields._8, fields._9, fields._10, fields._11, fields._12],
        [0, 0, 3, 0, 0, 0]);
    const parsed = parseGageInfo(fields);
    assert.equal(parsed.total, 50);
    assert.equal(gageSeat(parsed.values), 2);
    assert.equal(parsed.teams[2], 3);
    assert.equal(gageSeat([0xFFFFFFFF, 0xFFFFFFFF, 0xFFFFFFFF, 0xFFFFFFFF, 0xFFFFFFFF, 0xFFFFFFFF]), -1);
});

test("Race marker, gauge and IAmClear fields follow the client", () => {
    assert.equal(raceBarValue(70, 20), 50000);
    assert.equal(raceMarkerY(70, 70), 0x1e8 - 269);
    assert.equal(raceMarkerY(70, 0), 0x1e8);
    assert.equal(raceMarkerY(0, 0), 0x1e8);
    assert.deepEqual(iAmClearFields(4, 70), { _0: 70, seat: 4, _2: 1 });
});

test("judge places sort pairs descending, group ties and give the first place 0", () => {
    const rows = judgePlaces([
        { name: "a", pair: [11, 0] }, { name: "b", pair: [11, 0] },
        { name: "c", pair: [9, 0] }, { name: "d", pair: [0xffff, 0] },
    ]);
    // 0x5716a6: non-team places increment for every entry, so ties get 2, 3, ...
    assert.deepEqual(rows.map(({ name, place }) => [name, place]),
        [["a", 1], ["b", 2], ["c", 3], ["d", 0]]);
    // team mode copies the best pair of a team to all of its members
    const teams = judgePlaces([
        { name: "a", pair: [5, 0], team: 1 }, { name: "b", pair: [9, 0], team: 1 },
        { name: "c", pair: [7, 0], team: 2 },
    ], true);
    assert.equal(teams.find(({ name }) => name === "a").pair[0], 9);
    assert.equal(teams.find(({ name }) => name === "a").place, 0);
    assert.equal(teams.find(({ name }) => name === "b").place, 0);
    assert.equal(teams.find(({ name }) => name === "c").place, 1);
});

test("PlacesRace and PlacesPainting convert the special pairs like the client", () => {
    const race = placesRace([
        { name: "done", pair: [0x10000, 0], rank: 3, remaining: 0, isMe: false },
        { name: "me", pair: [0xffff, 0], rank: 1, remaining: 4, isMe: true },
        { name: "other", pair: [0xffff, 0], rank: 2, remaining: 2, isMe: false },
        { name: "zero", pair: [0xffff, 0], rank: 4, remaining: 0, isMe: false },
    ]);
    // done -> 0xffff (place 0), zero (remaining 0, not me) -> 0xffff too;
    // me -> 12-1=11, other -> 12-2=10.
    // The duplicate special pair also consumes a non-team place increment.
    assert.equal(race.find(({ name }) => name === "done").place, 0);
    assert.equal(race.find(({ name }) => name === "zero").place, 0);
    assert.equal(race.find(({ name }) => name === "me").place, 2);
    assert.equal(race.find(({ name }) => name === "other").place, 3);
    const singleSpecial = placesRace([
        { name: "done", pair: [0x10000, 0], rank: 1, remaining: 0, isMe: false },
        { name: "me", pair: [0xffff, 0], rank: 2, remaining: 4, isMe: true },
    ]);
    assert.deepEqual(singleSpecial.map(({ name, place }) => [name, place]),
        [["done", 0], ["me", 1]]);

    const painting = placesPainting([
        { name: "done", pair: [0x10000, 0], rank: 2 },
        { name: "one", pair: [0xffff, 0], rank: 1 },
        { name: "two", pair: [0xffff, 0], rank: 3 },
    ]);
    assert.equal(painting.find(({ name }) => name === "done").place, 0);
    assert.equal(painting.find(({ name }) => name === "one").place, 1);
    assert.equal(painting.find(({ name }) => name === "two").place, 2);
    // without a finished pair it is the plain Places
    const plain = placesRace([{ name: "a", pair: [0xffff, 0], rank: 1, remaining: 9 }]);
    assert.equal(plain[0].place, 0);
});

test("Race live ranks compare playing players whose judge pairs are valid", () => {
    // During a race every pair is (0xffff, 0): fewer blocks left is a better place.
    const rows = raceLiveRanks([
        { name: "me", remaining: 30, playing: true, pair: [0xffff, 0] },
        { name: "ahead", remaining: 10, playing: true, pair: [0xffff, 0] },
        { name: "equal", remaining: 30, playing: true, pair: [0xffff, 0] },
        { name: "out", remaining: 0, playing: false, pair: [0xffff, 0] },
    ]);
    assert.deepEqual(rows.map(({ liveRank }) => liveRank), [2, 1, 2, 1]);
    assert.equal(rows[0].playingCount, 3);
    // A pair below 0xffff (for example 12 - rank after PlacesRace) is not compared.
    const converted = raceLiveRanks([
        { name: "me", remaining: 50, playing: true, pair: [0x10, 0] },
        { name: "other", remaining: 1, playing: true, pair: [0xffff, 0] },
    ]);
    assert.equal(converted[0].liveRank, 1);
    assert.equal(converted[1].liveRank, 1);
    assert.equal(racePairValid([0xffff, 0]), true);
    assert.equal(racePairValid([0x10000, 0]), true);
    assert.equal(racePairValid([0x10, 0]), false);
    assert.equal(racePairValid([0, -1]), false);
    assert.equal(racePairValid(undefined), true);
});

test("Survival slots keep the original heights, periods, flags and variants", () => {
    assert.deepEqual(SURVIVAL_SLOTS.slice(0, 9).map(({ height, period, flag }) => [height, period, flag]), [
        [8, 1, 1], [8, 1, 0], [8, 4, 0], [6, 3, 0], [6, 2, 0],
        [6, 2, 0], [8, 4, 0], [9, 3, 0], [8, 4, 0],
    ]);
    assert.deepEqual(SURVIVAL_BASE, [4000, 5000, 7000, 6000, 10000, 8000, 7000, 5000, 6000]);
    assert.equal(PATTERN_BITMAPS[6].length, 8);
    assert.equal(PATTERN_BITMAPS[7].length, 9);
    assert.equal(PATTERN_BITMAPS[8].length, 8);
    assert.equal(PATTERN_BITMAPS[6][0], ".......#..");
    assert.equal(PATTERN_BITMAPS[7][2], ".########.");
    assert.equal(PATTERN_BITMAPS[8][0], "##........");
});

test("pattern A/B/C/D rows place their holes and leave the rest as colour 60", () => {
    // B (slot 1): a pair of holes, random 0 always picks 0
    const b = generatePatternSlot(1, { flag: 0, variant: 2 }, () => 0).cells;
    for (let row = 0; row < 20; row++) for (let col = 0; col < 10; col++) {
        const bottom = row >= 12;
        assert.equal(b[row * 10 + col], bottom && col >= 2 ? 60 : 0);
    }
    // D (slot 3): three holes, height 6, period 3
    const d = generatePatternSlot(3, { flag: 0, variant: 2 }, () => 0).cells;
    assert.equal(d[19 * 10 + 2], 0);
    assert.equal(d[19 * 10 + 3], 60);
    assert.equal(d[14 * 10], 0);
    assert.equal(d[13 * 10], 0);
    // A (slot 0) keeps its variant with flag 1 on half the rows; random 0 -> 0
    const a = generatePatternSlot(0, { flag: 1, variant: 2 }, () => 0.99);
    assert.equal(a.variant, 2);
    for (let row = 12; row < 20; row++) {
        assert.equal(a.cells[row * 10 + 2], 0);
        assert.equal(a.cells[row * 10], 60);
    }
});

test("patterns E and F alternate their two hole sets every two rows", () => {
    const e = generatePatternSlot(4, { flag: 0, variant: 2 }, () => 0.5);
    // random 0.5 initially picks variant 1, then toggles at every period (2 rows)
    const holesAt = (cells, row) => [...Array(10).keys()].filter((col) => cells[row * 10 + col] === 0);
    assert.deepEqual(holesAt(e.cells, 19), [2, 3, 6, 7]);
    assert.deepEqual(holesAt(e.cells, 18), [2, 3, 6, 7]);
    assert.deepEqual(holesAt(e.cells, 17), [0, 1, 4, 5, 8, 9]);
    assert.deepEqual(holesAt(e.cells, 16), [0, 1, 4, 5, 8, 9]);
    assert.deepEqual(holesAt(e.cells, 15), [2, 3, 6, 7]);
    assert.deepEqual(holesAt(e.cells, 14), [2, 3, 6, 7]);
    const f = generatePatternSlot(5, { flag: 0, variant: 2 }, () => 0);
    assert.deepEqual(holesAt(f.cells, 19), [1, 2, 3, 4]);
    assert.deepEqual(holesAt(f.cells, 17), [5, 6, 7, 8]);
});

test("patterns G, H and I copy their fixed bitmaps from the top down", () => {
    const g = generatePatternSlot(6, { flag: 0, variant: 2 }, () => 0).cells;
    for (let row = 0; row < 8; row++) {
        const bitmap = PATTERN_BITMAPS[6][row], at = (12 + row) * 10;
        for (let col = 0; col < 10; col++) {
            assert.equal(g[at + col], bitmap[col] === "#" ? 0 : 60);
        }
    }
    const h = generatePatternSlot(7, { flag: 0, variant: 2 }, () => 0).cells;
    assert.equal(h[19 * 10 + 0], 60);
    assert.equal(h[19 * 10 + 1], 0);
    assert.equal(h[11 * 10 + 4], 0);
    const i = generatePatternSlot(8, { flag: 0, variant: 2 }, () => 0).cells;
    assert.equal(i[12 * 10 + 0], 0);
    assert.equal(i[12 * 10 + 2], 60);
    assert.equal(i[19 * 10 + 9], 0);
    assert.equal(i[19 * 10 + 5], 60);
});

test("the pattern manager keeps the current slot's cells on a repeated generate", () => {
    const patterns = new SurvivalPatterns(() => 0);
    const first = Array.from(patterns.generate(2, 0));
    assert.equal(patterns.current, 1);
    const again = patterns.generate(2, 0);
    assert.deepEqual(Array.from(again), first);
    assert.equal(patterns.generate(0, 0), null);
    assert.equal(patterns.current, -1);
    patterns.store("패턴C", first, [{ name: "패턴A" }, { name: "패턴B" }, { name: "패턴C" }]);
    assert.deepEqual(Array.from(patterns.cellsOf("패턴C", [{ name: "패턴A" }, { name: "패턴B" }, { name: "패턴C" }])), first);
});

test("LineUp rows are bottom-first and fixed bitmaps shift by variant * period", () => {
    const rows = patternRows(6, 0, 4);
    assert.equal(rows.length, 4);
    assert.deepEqual([...rows[0]], [...Array(10)].map((_, col) => PATTERN_BITMAPS[6][0][col] === "#" ? 0 : 60));
    const shifted = patternRows(6, 1, 4);
    assert.deepEqual([...shifted[0]], [...Array(10)].map((_, col) => PATTERN_BITMAPS[6][4][col] === "#" ? 0 : 60));
    assert.deepEqual([...patternRows(4, 0, 2)[0]], [0, 0, 60, 60, 0, 0, 60, 60, 0, 0]);
    assert.deepEqual([...patternRows(5, 1, 1)[0]], [60, 60, 60, 60, 60, 0, 0, 0, 0, 60]);
    assert.equal(patternRows(1, 9, 1).length, 0);
});

test("Survival timer thresholds, thresholds per level and the marker use the client's formulas", () => {
    assert.deepEqual(SURVIVAL_BASE.map((_, slot) => survivalThreshold(slot, 0)), SURVIVAL_BASE);
    assert.equal(survivalThreshold(4, 3), 7000);
    assert.equal(survivalThreshold(0, 9), 400);
    const timer = new SurvivalTimer();
    assert.equal(timer.threshold, 3255);
    let lineUps = [];
    const ctx = (over = {}) => ({
        slot: 0, practice: false, getSum: () => 100, getAlive: () => 2, period: 1,
        onLineUp: (info) => lineUps.push(info), ...over,
    });
    timer.update(2, ctx());
    assert.equal(timer.marker.shown, false);
    timer.update(1.3, ctx());          // first 3255 ms: no LineUp, threshold becomes 4000
    assert.equal(lineUps.length, 0);
    assert.equal(timer.threshold, 4000);
    timer.update(4.1, ctx());
    assert.deepEqual(lineUps, [{ slot: 0, level: 0, period: 1 }]);
    assert.equal(timer.acc, 1);
    timer.update(2, ctx());
    assert.equal(timer.marker.shown, true);
    assert.equal(timer.marker.x, 426 + 2 * 182 / 4);
    assert.equal(timer.marker.y, 566);
    timer.setLevel(2, 3);
    assert.equal(timer.threshold, 7000 - 700 * 3);
    assert.equal(timer.level, 3);
});

test("Survival chooseLineUpVariant picks random in range, E/F toggles, flag 1 keeps half", () => {
    assert.equal(chooseLineUpVariant(0, { flag: 0, variant: 0 }, () => 0.99), 9);
    assert.equal(chooseLineUpVariant(7, { flag: 0, variant: 0 }, () => 0.99), 2);
    assert.equal(chooseLineUpVariant(4, { flag: 0, variant: 0 }, () => 0.99), 1);
    assert.equal(chooseLineUpVariant(4, { flag: 0, variant: 1 }, () => 0.99), 0);
    assert.equal(chooseLineUpVariant(5, { flag: 0, variant: 1 }, () => 0.99), 0);
    assert.equal(chooseLineUpVariant(0, { flag: 1, variant: 7 }, () => 0.5), 7);
    assert.equal(chooseLineUpVariant(0, { flag: 1, variant: 7 }, () => 0.49), 4);
    assert.deepEqual(lineUpFields(2, 3, 4, 5, 4), { _0: 2, _1: 3, _2: 4, _3: 5, _4: 4 });
});

test("Survival rank timer adds pattern rows, pushes the piece and reports overflow", () => {
    const field = new Field();
    assert.equal(field.riseRow(patternRows(0, 0, 1)[0]), true);
    assert.equal(field.at(0, 19), 0);
    assert.equal(field.at(1, 19), 60);
    const play = new Play(field, { moved() {}, held() {}, landed() {}, stuck() { this.stuck = true; } });
    play.begin();
    const top = play.piece.top;
    play.riseRow(patternRows(0, 0, 1)[0]);
    assert.equal(field.at(1, 19), 60);
    // piece is pushed up only if the new row is in its way; the field still rises
    assert.ok(play.piece === null || play.piece.top <= top);
});

test("Painting ratio counts inside and outside blocks, clamps at zero and truncates percent", () => {
    const mask = new Uint8Array(200);
    mask[0] = 1; mask[1] = 1; mask[2] = 1; mask[3] = 1;      // total 4
    const cells = new Uint8Array(200);
    cells[0] = 5; cells[1] = 6; cells[2] = 7;                 // inside 3, outside 0
    let stats = paintingStats(cells, mask);
    assert.deepEqual(stats, { total: 4, inside: 3, outside: 0, ratio: 0.75 });
    assert.equal(paintingPercent(stats.ratio), 75);
    cells[100] = 2;                                           // outside 1
    stats = paintingStats(cells, mask);
    assert.deepEqual(stats, { total: 4, inside: 3, outside: 1, ratio: 0.5 });
    cells[100] = 0; cells[101] = 2; cells[102] = 2; cells[103] = 2;
    stats = paintingStats(cells, mask);
    assert.equal(stats.ratio, 0);                             // (3 - 3) / 4 = 0
    cells[104] = 2; cells[105] = 2;
    assert.equal(paintingStats(cells, mask).ratio, 0);        // clamped from -0.5
    assert.equal(paintingPercent(0.805), 80);
    assert.equal(paintingPercent(0.804), 80);
    assert.equal(paintingStats(new Uint8Array(200), new Uint8Array(200)).ratio, 0);
});

test("Painting end needs strictly over 0.8, skips cap at 999 and reports use ratio", () => {
    assert.equal(paintingCanEnd(0.8), false);
    assert.equal(paintingCanEnd(1), true);
    assert.equal(paintingCanEnd(0.8001), true);
    assert.deepEqual(skipCountFields(3, 12), { seat: 3, _1: 12 });
    assert.equal(SHADOW_DELAY, 3225);
    assert.equal(SHADOW_TIME_LIMIT, 180000);
});

test("Painting ranking compares truncated percent, seconds and then skips", () => {
    const a = { ratio: 0.804, time: 10000, skips: 2 };
    const b = { ratio: 0.805, time: 99999, skips: 99 };
    assert.equal(paintingPercent(a.ratio), 80);
    assert.equal(paintingPercent(b.ratio), 80);
    assert.equal(paintingBetter(a, b), false);                 // equal percent, b is slower
    assert.equal(paintingBetter(b, a), true);
    const c = { ratio: 0.804, time: 9000, skips: 2 };
    assert.equal(paintingBetter(a, c), true);                  // c is faster (seconds)
    const d = { ratio: 0.804, time: 10500, skips: 1 };
    assert.equal(paintingBetter(a, d), true);                  // same second, fewer skips
    assert.equal(paintingBetter(a, { ...a }), false);
    assert.equal(paintingRank(a, [b, c, d]), 3);
    assert.equal(paintingRank(b, [a, c, d]), 4);
});

test("Painting's pieces are the seven usual ones plus four with colours 61..64", () => {
    const types = [7, 8, 9, 10];
    assert.deepEqual(types.map((type) => new Piece(type).box
        .map((cell, at) => cell ? at : -1).filter((at) => at >= 0)), [
        [5], [0, 1], [0, 4, 5], [4, 5, 6],
    ]);
    assert.deepEqual(types.map((type) => [...cellsOf(new Piece(type).box)][0][2]), [61, 62, 63, 64]);
    const spawn = types.map((type) => {
        const piece = new Piece(type);
        const cells = [...cellsOf(piece.box)].map(([x, y]) => [piece.left + x, piece.top + y]);
        return cells;
    });
    assert.deepEqual(spawn[0], [[4, -1]]);
    assert.deepEqual(spawn[1], [[4, -1], [5, -1]]);
    assert.deepEqual(spawn[2], [[4, -2], [4, -1], [5, -1]]);
    assert.deepEqual(spawn[3], [[3, -1], [4, -1], [5, -1]]);
});

test("the Painting bag draws all eleven types before repeating", () => {
    const play = new Play(new Field(), { moved() {}, held() {}, landed() {} }, 5, { types: 11 });
    play.bag = [];
    const drawn = Array.from({ length: 11 }, () => play.draw());
    assert.deepEqual([...drawn].sort((a, b) => a - b), [...Array(11).keys()]);
    assert.ok(drawn.every((type) => type >= 0 && type <= 10));
    assert.ok(play.draw() <= 10);
    const normal = new Play(new Field(), { moved() {}, held() {}, landed() {} });
    normal.bag = [];
    const seven = Array.from({ length: 7 }, () => normal.draw());
    assert.deepEqual([...seven].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6]);
    assert.ok(normal.draw() <= 6);
});
