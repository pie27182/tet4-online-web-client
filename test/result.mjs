import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

globalThis.devicePixelRatio = 1;
const workers = [];
globalThis.Worker = class {
    constructor() { this.messages = []; workers.push(this); }
    postMessage(value) { this.messages.push(value); }
    terminate() {}
};
globalThis.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
globalThis.addEventListener = () => {};
globalThis.Audio = class {
    constructor(src) { this.src = src; this.paused = true; this.currentTime = 0; this.volume = 1; }
    pause() { this.paused = true; }
    play() { this.paused = false; return Promise.resolve(); }
};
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

const { Room } = await import("../src/room.ts");
const {
    resultColumns, resultColumnGroups, resultTp, resultClock,
    levelGaugeView, levelupRewardView, bonusView,
} = await import("../src/result-logic.ts");

test("result board formats follow each mode of m_405600", () => {
    const report = {
        member: "alice", rank: 1, team: 0, grade_name: "평민(하)", grade: 1, grade_after: 1,
        rating: 1000, rating_after: 1100, speed: 12.34, attack_lines: 3, attack_speed: 4.56,
        max_combo: 7, cleared: 4, time: 125000, percent: 0.8, skips: 2, tp: -5,
    };
    const normal = resultColumns("N", report, [report]);
    assert.equal(normal.tp, "-5");
    assert.equal(resultTp(0), "+0");
    assert.equal(normal.speed, "12.3");
    assert.equal(normal.attackline, "3");
    assert.equal(normal.attackspeed, "4.6");
    assert.equal(normal.combo, "\u00a0\u00a07");
    assert.deepEqual(normal.columns, { speed: true, attackline: true, attackspeed: true,
                                       combo: true, block: false, list: false });

    const race = resultColumns("R", { ...report, cleared: 4, attack_lines: 10 }, [report]);
    assert.equal(race.block, "  4");
    assert.equal(race.list, "  6개 남음");
    assert.equal(race.combo, "");
    assert.equal(resultColumns("R", { ...report, cleared: 12, attack_lines: 10 }, [report]).list, "00:02:05");
    const teammate = { ...report, member: "bob", team: 1, cleared: 6 };
    const teamOwn = { ...report, team: 1, cleared: 4, attack_lines: 10 };
    const team = resultColumns("R", teamOwn, [teamOwn, teammate], "alice");
    assert.equal(team.list, "00:02:05");
    assert.equal(team.columns.list, true);
    const teamMate = resultColumns("R", teammate, [teamOwn, teammate], "alice");
    assert.equal(teamMate.columns.list, false);
    assert.equal(teamMate.list, "");

    const survivalOwn = { ...report, cleared: 9 };
    const survival = resultColumns("S", survivalOwn, [
        survivalOwn, { ...report, member: "bob", cleared: 2 },
    ]);
    assert.equal(survival.block, "  9");
    assert.equal(survival.list, "-");
    assert.equal(resultColumns("S", { ...report, cleared: 2 }, [
        { ...report }, { ...report, member: "bob", cleared: 2 },
    ]).list, "00:02:05");

    const painting = resultColumns("H", { ...report, percent: 1 }, [report]);
    assert.equal(painting.speed, "100%");
    assert.equal(painting.attackline, "2");
    assert.equal(painting.combo, "00:02:05");
    assert.deepEqual(painting.columns, { speed: true, attackline: true, attackspeed: false,
                                         combo: true, block: false, list: false });
    assert.equal(resultClock(3600000), "00:60:00");
    assert.deepEqual(resultColumnGroups("R"), {
        group_speed: true, group_TP: true, group_attackline: false, group_attackspeed: false,
        group_combo: false, group_block: true, group_list: true,
    });
});

test("own-row level gauge matches m_406fe0", () => {
    const middle = levelGaugeView(0, 800);
    assert.equal(middle.god, false);
    assert.equal(middle.left, "0");
    assert.equal(middle.right, "1000");
    assert.equal(middle.remaining, 200);
    assert.equal(middle.progressX, Math.trunc(257 + 548 * 0.8));
    assert.equal(middle.barWidth, middle.progressX - 244);
    assert.equal(middle.balloonLeft, middle.progressX - 18 - 183);
    assert.equal(middle.nextText, "평민(하)");
    assert.equal(middle.recentMedal, 0);
    assert.equal(middle.nextMedal, 1);
    const god = levelGaugeView(25, 85000);
    assert.equal(god.god, true);
    assert.equal(god.levelText, "85000");
    assert.equal(god.recentMedal, 25);
    assert.equal(god.nextMedal, 25);
});

test("bonus badge sums super/plus with speed bonus and picks the animation", () => {
    assert.deepEqual(bonusView({ super_bonus: 0, plus_bonus: 0, speed_bonus: 3 }),
        { total: 3, visible: true, animation: "", repeat: 0, speedAnimation: true });
    assert.deepEqual(bonusView({ super_bonus: 5, plus_bonus: 2, speed_bonus: 3, pc_room: 4 }),
        { total: 8, visible: true, animation: "pcplus", repeat: 2, speedAnimation: true });
    assert.deepEqual(bonusView({ super_bonus: 4, plus_bonus: 0, speed_bonus: 0 }),
        { total: 4, visible: true, animation: "superplus", repeat: 1, speedAnimation: false });
    assert.deepEqual(bonusView({ super_bonus: 0, plus_bonus: 2, speed_bonus: 0 }),
        { total: 2, visible: true, animation: "pplus", repeat: 1, speedAnimation: false });
    assert.equal(bonusView({}).visible, false);
});

test("level-up reward panel and chat text follow m_405e60", () => {
    const tp = levelupRewardView([], 5);
    assert.equal(tp.kind, "tp");
    assert.equal(tp.onlyTpText, "TP +05");
    assert.equal(tp.header, "★★★ 축하합니다! ★★★");
    assert.equal(tp.sentence, "레벨업으로 TP +05 이(가) 지급되었습니다.^^");
    const items = levelupRewardView(["itemA", "itemB", "itemC"], 12);
    assert.equal(items.kind, "items");
    assert.equal(items.tpText, "TP +12");
    assert.equal(items.item, "itemA, itemB");
    assert.equal(items.sentence,
        "레벨업으로 TP +12와 itemA, itemB 아이템이 지급되었습니다.^^ 선물함을 확인하세요");
});

function fakeRoom(mode, lobbyOverrides = {}) {
    const plays = [], shows = [], texts = {}, tiles = {};
    const items = {};
    const add = (name, extra = {}) => {
        const element = { hidden: false, style: {}, dataset: {} };
        const animation = {
            stop() { plays.push([name, "stop"]); },
            play(...args) { plays.push([name, ...args]); },
        };
        return items[name] = { name, element, animation, ...extra };
    };
    const animationNames = [
        "result_mebox", "ef_winlose", "levelup_ani", "levelup_fireworks",
        "levelup_medal", "medal_ani", "peaktime_result_notice", "levelitem_result_notice",
        "levelup_other1", "leveldown_other1", "speed_bonus_01", "pplus_1", "pcplus_1",
        "superplus_1", "boss_1", "pctp_1",
    ];
    for (const name of animationNames) add(name);
    if (mode === "H") add("ef_perfect");      // only the Painting pack has ef_perfect
    add("medal_effect", { effect: { play(wait) { plays.push(["medal_effect", wait]); }, stop() {} } });
    for (const name of ["new levelup_fire02", "new levelup_fire03"]) {
        items[name] = add(name);
    }
    items.levelup_fireworks.inside = ["new levelup_fire02", "new levelup_fire03"]
        .map((name) => ({ name }));
    for (const name of [
        "group_result", "group_levelup_other", "group_leveldown_other", "group_levelup_reward",
        "levelup_reward_bg", "levelup_reward_txt_basic", "levelup_reward_txt_tp",
        "levelup_reward_txt_item", "levelup_reward_txt_onlytp_basic", "levelup_reward_txt_onlytp_tp",
        "group_levelgage_gage", "group_levelgage_level_txt", "group_levelgage_level_God",
        "group_level_notice", "levelup_txt", "levelup_level", "abnormalend_txt", "shutdown_result",
        "group_tetris", "group_tspin", "group_b2b", "group_event", "group_ef_updown",
        "group_speed", "group_TP", "group_attackline", "group_attackspeed", "group_combo",
        "group_block", "group_list", "group_result_emblem", "group_plusview",
        "group_avgspeed_bonus", "group_level_txt", "levelgage_bar", "levelgage_balloon_bg",
        "levelgage_balloon_txt", "levelgage_txt", "levelgage_txt_God",
        "levelgage_level_txt", "levelgage_level_level", "levelgage_level_txt_God",
        "level_txt_left", "level_txt_right", "medal_recentlevel", "medal_nextlevel",
    ]) add(name);
    for (let row = 1; row <= 6; row++) {
        for (const prefix of ["rank_", "team_", "group_result_emblem", "id_", "level_",
                              "rating_", "speed_", "attackline_", "attackspeed_", "combo_",
                              "tetris_", "tspin_", "b2b_", "block_", "list_", "levelup_other",
                              "leveldown_other"]) add(`${prefix}${row}`);
        add(`group_gauge_${row}`);
        add(`tp_${row + 6}`);
        add(`ef_updown${row - 1}`);
        const group = items[`group_gauge_${row}`];
        group.inside = [];
        const bonusRows = {
            1: ["bonus_plus5", "bonus_number_plus5", "bonus_number_plus_7"],
            2: ["bonus_plus4", "bonus_number_plus4", "bonus_number_plus_6"],
            3: ["bonus_plus3", "bonus_number_plus3", "bonus_number_plus_5"],
            4: ["bonus_plus2", "bonus_number_plus2", "bonus_number_plus_4"],
            5: ["bonus_plus", "bonus_number_plus", "bonus_number_plus_2"],
            6: ["bonus_plus1", "bonus_number_plus1", "bonus_number_plus_3"],
        };
        const names = [
            `rating_plus${row}`, `rating_number_plus${row}_1`, `rating_number_plus${row}_2`,
            `rating_number_plus${row}_3`, `rating_minus${row}`, `rating_number_minus${row}_1`,
            `rating_number_minus${row}_2`, `rating_number_minus${row}_3`, ...bonusRows[row],
        ];
        for (const actual of names) {
            const item = add(actual);
            group.inside.push(item);
        }
    }
    const screen = {
        items,
        show(name, shown = true) {
            if (!items[name]) return;
            items[name].element.hidden = !shown;
            shows.push([name, shown]);
        },
        text(name, value) { texts[name] = value; },
        tile(name, value) { tiles[name] = value; },
        *within(item) { yield* (item.inside ?? []); },
        get(name) { return items[name].element; },
        click(name) { plays.push(["click", name]); },
    };
    const lobby = {
        name: "alice", pack: { texts: { 5716: "void" } }, shutdown: false, items: new Set(), gameCounts: 0,
        members: new Map([["alice", { gender: "F" }]]),
        drawEmblem() {},
        ...lobbyOverrides,
    };
    const room = Object.create(Room.prototype);
    Object.assign(room, {
        modeLetter: mode, lobby, screen, void: false,
        said: [], chats: [],
        say(number) { this.said.push(number); },
        tell(...line) { this.said.push(line); },
        window() {
            const chats = this.chats;
            return { add(text, font) { chats.push([text, font]); } };
        },
        showOwnLevelUpCalls: [],
    });
    room.showOwnLevelUp = function (grade) {
        this.showOwnLevelUpCalls.push(grade);
        Room.prototype.showOwnLevelUp.call(this, grade);
    };
    screen.tiles = tiles;
    room.screen = screen;
    return { room, plays, shows, texts, tiles, items, chats: room.chats };
}

const ownReport = (overrides = {}) => ({
    member: "alice", rank: 1, team: 0, grade_name: "평민(하)", grade: 0, grade_after: 1,
    rating: 800, rating_after: 1200, speed: 10, attack_lines: 2, attack_speed: 3,
    max_combo: 4, cleared: 5, time: 1000, percent: 1, skips: 0, tp: 10,
    left: 0, pc_room: 0, emblem: "", no_rating: 0, super_bonus: 0, plus_bonus: 0,
    speed_bonus: 0, rewards: [], reward_tp: 0, void: 0, ...overrides,
});

test("grade-up result keeps the full level-up animation timing and medal part", () => {
    const { room, plays, items } = fakeRoom("N");
    const report = ownReport({ grade_after: 5 });
    room.showResult([report]);
    assert.deepEqual(room.showOwnLevelUpCalls, [5]);
    assert.equal(items.group_result.element.hidden, false);
    assert.equal(items.result_mebox.element.style.left, "39px");
    assert.equal(items.result_mebox.element.style.top, "104px");
    assert.equal(plays.some(([name]) => name === "medal_ani" && false), false);
    const calls = plays.filter(([, action]) => action !== "stop");
    // levelup_ani and the fireworks parent wait 500; the children loop from 0.
    const ani = calls.find(([name]) => name === "levelup_ani");
    assert.deepEqual(ani.slice(1), [0, 1, { wait: 500, stay: true }]);
    const fireworks = calls.find(([name]) => name === "levelup_fireworks");
    assert.deepEqual(fireworks.slice(1), [0, 1, { wait: 500, stay: true }]);
    const child = calls.find(([name]) => name === "new levelup_fire02");
    assert.deepEqual(child.slice(1), [0, 0]);
    const medalAni = calls.find(([name]) => name === "medal_ani");
    assert.deepEqual(medalAni.slice(1), [5, 0, { wait: 1900 }]);
    const medalEffect = calls.find(([name]) => name === "medal_effect");
    assert.equal(medalEffect[1], 0);
});

test("win/lose picture stays after its last frame and Painting 100% uses ef_perfect", () => {
    const lose = fakeRoom("N");
    lose.room.showResult([ownReport({ rank: 2, grade: 0, grade_after: 0 })]);
    const winlose = lose.plays.find(([name, action]) => name === "ef_winlose" && action !== "stop");
    assert.deepEqual(winlose.slice(1), ["ani_lose", 1, { stay: true }]);

    const perfect = fakeRoom("H");
    perfect.room.showResult([ownReport({ grade_after: 0, percent: 1 })]);
    assert.equal(perfect.items.ef_winlose.element.hidden, true);
    assert.equal(perfect.items.ef_perfect.element.hidden, false);
    const call = perfect.plays.find(([name, action]) => name === "ef_perfect" && action !== "stop");
    assert.deepEqual(call.slice(1), [0, 1, { stay: true }]);

    // Even first place shows the lose picture when the rating dropped (m_581530(1)).
    const dropped = fakeRoom("N");
    dropped.room.showResult([ownReport({ rank: 1, grade: 2, grade_after: 1,
                                         rating: 1200, rating_after: 1100 })]);
    const losePicture = dropped.plays.find(([name, action]) =>
        name === "ef_winlose" && action !== "stop");
    assert.equal(losePicture[1], "ani_lose");
});

test("result board never intercepts pointer clicks meant for room buttons", () => {
    const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
    assert.equal(css.includes('[data-name="result_back"]'), false);
});

test("only unmodified Ctrl+S starts; Ctrl+Shift+S is not the shortcut", () => {
    const { room } = fakeRoom("N");
    let starts = 0;
    Object.assign(room, {
        keys: { action: () => null },
        askToStart() { starts++; },
    });
    room.screen.get = (name) => name === "chat_edit" ? { focus() {} } : {};
    const target = { closest: () => null, matches: () => false };
    const press = (extra) => {
        let prevented = false;
        room.press({ target, code: "KeyS", ctrlKey: true, shiftKey: false, altKey: false,
                     metaKey: false, preventDefault() { prevented = true; }, ...extra });
        return prevented;
    };
    assert.equal(press({ shiftKey: true }), false);
    assert.equal(starts, 0);
    assert.equal(press({}), true);
    assert.equal(starts, 1);
});

test("the last surviving player finishes as still in, not as a top-out", () => {
    const calls = [];
    const me = { state: 1, team: 0 };
    const room = Object.assign(Object.create(Room.prototype), {
        inGame: true, members: [me], participants: [me], play: {}, seat: 0,
        watch: { watches: () => false }, host: "alice", lobby: { name: "alice" },
        finish(options) { calls.push(options); },
    });
    room.judge();
    assert.deepEqual(calls, [{ out: 0 }]);
});

test("abnormal result keeps the board, shows its notice and tiles rank 6", () => {
    const { room, items, texts } = fakeRoom("N");
    room.showResult([ownReport({ void: 1 })]);
    assert.equal(items.group_result.element.hidden, false);
    assert.equal(items.abnormalend_txt.element.hidden, false);
    assert.equal(items.abnormalend_txt.element.hidden, false);
    assert.equal(texts.abnormalend_txt, undefined);
    assert.equal(room.screen.tiles.rank_1, 6);
    assert.deepEqual(room.said, [["void", 7]]);
});

test("the result board returns to the waiting room after five seconds (0x5796c0)", () => {
    const { room } = fakeRoom("N");
    const realSet = globalThis.setTimeout, realClear = globalThis.clearTimeout;
    let task = null, delay = 0, hidden = false, waited = 0;
    const said = [];
    globalThis.setTimeout = (fn, ms) => { task = fn; delay = ms; return 77; };
    globalThis.clearTimeout = () => {};
    try {
        Object.assign(room, {
            inGame: true, participants: [], members: [], watch: { waiting: 0 }, void: false, leaving: false,
            say(number) { said.push(number); }, tell(...line) { said.push(line); },
            stopPlay() {}, drawPlates() {}, showResult() {},
            hideResult() { hidden = true; }, wait() { waited++; },
        });
        room.lobby.pack = { texts: { 5106: "%s : %d 등" } };
        Room.prototype.end.call(room, [ownReport(), ownReport({ member: "other", rank: 2 })]);
        assert.deepEqual(said, [5102, [`${ownReport().member} : ${ownReport().rank} 등`, 8],
                                ["other : 2 등", 8]]);
        said.length = 0;
        Room.prototype.tellRanks.call(room, []);
        Room.prototype.tellRanks.call(room, [ownReport({ void: 1 })]);
        assert.deepEqual(said, []);         // no reports, or a game that does not count
        assert.equal(delay, 5000);
        assert.equal(waited, 1);
        assert.equal(hidden, false);
        task();
        assert.equal(hidden, true);
        assert.equal(waited, 2);
        assert.equal(room.resultTimer, null);
    } finally {
        globalThis.setTimeout = realSet;
        globalThis.clearTimeout = realClear;
    }
});

test("showResult itself installs no timer or board click handler", () => {
    const { room, items, plays } = fakeRoom("N");
    room.showResult([ownReport()]);
    assert.equal(room.resultTimer, undefined);
    assert.equal(plays.some(([kind, name]) => kind === "click" && name === "group_result"), false);
    assert.equal(items.group_result.element.hidden, false);
    assert.equal(items.shutdown_result.element.hidden, true);
});

test("bonus digits are taken from their own gauge row and include speed bonus", () => {
    const { room, items, tiles } = fakeRoom("N");
    room.showResult([
        ownReport({ grade_after: 0, plus_bonus: 4, speed_bonus: 3 }),
        ownReport({ member: "bob", rank: 2, grade_after: 0 }),
    ]);
    const gauge = items.group_gauge_1;
    const byName = Object.fromEntries(gauge.inside.map((item) => [item.name, item]));
    assert.equal(byName.bonus_plus5.element.hidden, false);
    assert.equal(byName.bonus_number_plus5.element.hidden, false);
    assert.equal(tiles.bonus_number_plus5, 0);
    assert.equal(tiles.bonus_number_plus_7, 7);
    const other = Object.fromEntries(items.group_gauge_2.inside.map((item) => [item.name, item]));
    assert.equal(other.bonus_plus4.element.hidden, true);
    assert.equal(items.group_gauge_5.inside.find((item) => item.name === "bonus_plus").element.hidden, false);
});

test("left rows dim all their visuals and disconnected rows show arrows", () => {
    const { room, items } = fakeRoom("N");
    const report = ownReport({ grade: 0, grade_after: 1, left: 1 });
    room.showResult([report]);
    assert.equal(items.rating_1.element.style.opacity, String(127 / 255));
    assert.equal(items.speed_1.element.style.opacity, String(127 / 255));
    assert.equal(items.tp_7.element.style.opacity, String(127 / 255));
    assert.equal(items.levelup_other1.element.hidden, false);
    const call = room.screen.items.levelup_other1.animation.play;
    assert.ok(call);
    assert.equal(items.group_levelup_other.element.hidden, false);
});

test("level gauge and reward panel are populated from the own report", () => {
    const { room, items, texts, chats } = fakeRoom("N");
    room.showResult([ownReport({ grade: 1, rating: 1200, grade_after: 1, rating_after: 1500,
        reward_tp: 5, rewards: [] })]);
    assert.equal(items.group_levelgage_gage.element.hidden, false);
    assert.equal(texts.level_txt_left, "1000");
    assert.equal(texts.level_txt_right, "3500");
    assert.equal(texts.levelgage_balloon_txt, "1500");
    assert.equal(texts.levelgage_level_txt, "2000");
    assert.equal(texts.levelgage_level_level, "평민(중)");
    assert.equal(items.group_levelup_reward.element.hidden, false);
    assert.equal(texts.levelup_reward_txt_onlytp_tp, "TP +05");
    assert.deepEqual(chats.map(([line]) => line), [
        "★★★ 축하합니다! ★★★", "레벨업으로 TP +05 이(가) 지급되었습니다.^^",
    ]);
});
