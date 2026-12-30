import assert from "node:assert/strict";
import test from "node:test";

globalThis.devicePixelRatio = 1;
const workers = [];
globalThis.Worker = class {
    constructor() { workers.push(this); }
    postMessage() {}
    terminate() {}
};
globalThis.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
globalThis.addEventListener = () => {};
globalThis.Audio = class {
    constructor() { this.paused = true; this.currentTime = 0; this.volume = 1; }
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
    todayTpView, pcRoomActive, roomCreationAllowed, levelupPopupView, PC_ROOM_TEXTS,
} = await import("../src/day-logic.ts");

test("daily TP display clamps to six digits and fills from today's goal", () => {
    assert.deepEqual(todayTpView({ tp: 0, tp_goal: 2000 }),
        { tp: 0, goal: 2000, fraction: 0, complete: false });
    assert.deepEqual(todayTpView({ tp: 1000, tp_goal: 2000 }),
        { tp: 1000, goal: 2000, fraction: 0.5, complete: false });
    assert.deepEqual(todayTpView({ tp: 2500, tp_goal: 2000 }),
        { tp: 2500, goal: 2000, fraction: 1, complete: true });
    assert.equal(todayTpView({ tp: 1000000, tp_goal: 2000 }).tp, 999999);
    assert.equal(todayTpView({ tp: 0, tp_goal: 0 }).complete, true);
});

test("PC room and the daily room limit follow room::CanCreate", () => {
    assert.equal(pcRoomActive({ pc_room: 4 }), true);
    assert.equal(pcRoomActive({ pc_room: 0 }), false);
    assert.equal(roomCreationAllowed({ day: { rooms: 0, rooms_allowed: 7 } }), true);
    assert.equal(roomCreationAllowed({ day: { rooms: 6, rooms_allowed: 7 } }), true);
    assert.equal(roomCreationAllowed({ day: { rooms: 7, rooms_allowed: 7 } }), false);
    assert.equal(roomCreationAllowed({ day: { rooms: 7, rooms_allowed: 7 }, pcRoom: true }), true);
    for (const code of ["T10003", "T10014", "T10006", "PM0HT10002D030", "PM0HT10001D030"]) {
        assert.equal(roomCreationAllowed({ day: { rooms: 7, rooms_allowed: 7 },
                                           owned: new Set([code]) }), true, code);
    }
    assert.equal(PC_ROOM_TEXTS.entered, 172);
    assert.equal(PC_ROOM_TEXTS.left, 171);
    assert.equal(PC_ROOM_TEXTS.using, 173);
});

test("the level-up popup uses the shop popup's 0-d templates", () => {
    const tp = levelupPopupView([], 5);
    assert.equal(tp.text,
        "       ★ ★ ★ 축하합니다! ★ ★ ★\n\n레벨업으로 TP+05 이(가) 지급되었습니다.");
    assert.match(tp.markup, /^@S:12,B:true,C:0DA5BF#/);
    assert.match(tp.markup, /@S:12,B:true,C:636363#05/);
    assert.equal(levelupPopupView([], 0).text,
        "       ★ ★ ★ 축하합니다! ★ ★ ★\n\n레벨업으로 TP+00 이(가) 지급되었습니다.");
    assert.equal(levelupPopupView([], 123).text,
        "       ★ ★ ★ 축하합니다! ★ ★ ★\n\n레벨업으로 TP+123 이(가) 지급되었습니다.");
    const items = levelupPopupView(["T10003", "T10006", "T10014"], 50, (code) => `name:${code}`);
    assert.equal(items.itemText, "name:T10003...");
    assert.equal(items.text,
        "       ★ ★ ★ 축하합니다! ★ ★ ★\n\n레벨업으로 TP+50와 name:T10003...아이템이 지급되었습니다.\n선물함을 확인하세요~!");
});

test("the PC-room next-close cue plays hsv_pcclose, not the item-mode sprites", () => {
    const played = [], shown = {};
    const screen = {
        items: {},
        show(name, on = true) { shown[name] = on; },
    };
    for (const name of ["hsv_close0", "hsv_close1", "hsv_pcclose0", "hsv_pcclose1",
                        "itemmode_close1", "itemmode_close2"]) {
        screen.items[name] = { animation: { play: (which, times, opts) =>
            played.push([name, which, times, opts]) } };
    }
    const room = Object.create(Room.prototype);
    Object.assign(room, { lobby: { pcPromo: true }, screen });
    Room.prototype.pcRoomNextCue.call(room);
    assert.equal(shown.hsv_close0, false);
    assert.equal(shown.hsv_close1, false);
    assert.deepEqual(played.map(([name]) => name), ["hsv_pcclose0", "hsv_pcclose1"]);
    assert.deepEqual(played.map(([, , , opts]) => opts), [{ stay: true }, { stay: true }]);
});

test("drawPoints arms the today-complete notice once and redraws the TP bar", () => {
    const shown = {}, tiles = {}, played = [];
    const elements = {};
    const add = (name, extra = {}) => {
        elements[name] = { hidden: false, style: {}, dataset: {}, ...extra };
    };
    add("point_500progressive", { size: [141, 5] });
    add("point_tp_todaynoti");
    for (let at = 0; at < 6; at++) {
        const suffix = at ? String(at) : "";
        add(`point_todaynum${suffix}`);
        add(`point_totalnum${suffix}`);
    }
    for (let at = 0; at < 3; at++) {
        const suffix = at ? String(at) : "";
        add(`happyc_num${suffix}`);
    }
    const screen = {
        items: {
            point_500progressive: { ...elements.point_500progressive, element: elements.point_500progressive, size: [141, 5] },
            point_tp_todaynoti: {
                ...elements.point_tp_todaynoti,
                animation: { play: (...args) => played.push(args), stop() {}, frame() {} },
            },
        },
        show(name, on = true) {
            shown[name] = on;
            if (elements[name]) elements[name].hidden = !on;
        },
        tile(name, index) { tiles[name] = index; },
    };
    const room = Object.create(Room.prototype);
    Object.assign(room, {
        lobby: { points: 1234, cubes: 2, day: { tp: 500, tp_goal: 2000 } },
        screen, todayNotiArmed: true, todayNotiPart: 0,
    });
    Room.prototype.drawPoints.call(room);
    assert.equal(elements.point_500progressive.style.width, `${141 * 0.25}px`);
    assert.equal(shown.point_tp_todaynoti, false);
    assert.equal(tiles.point_totalnum, 0);
    assert.equal(tiles.point_totalnum2, 1);
    // Today's six tiles are zero-padded for a nonzero value (FUN_005826f0).
    assert.equal(shown.point_todaynum, true);
    assert.equal(shown.point_todaynum1, true);
    assert.equal(shown.point_todaynum5, true);

    room.lobby.day = { tp: 2000, tp_goal: 2000 };
    Room.prototype.drawPoints.call(room);
    assert.equal(elements.point_500progressive.style.width, "141px");
    assert.deepEqual(played, [[1, 1]]);
    assert.equal(shown.point_tp_todaynoti, true);
    Room.prototype.drawPoints.call(room);
    assert.equal(played.length, 1);
});

test("the hold limit message follows the room host type and MainFrame +0x420", () => {
    const seen = [];
    const add = (text, font) => seen.push([text, font]);
    const make = (rules, pcPromo) => {
        const room = Object.create(Room.prototype);
        Object.assign(room, {
            rules,
            lobby: { pcPromo, pack: { texts: {
                7000: "normal", 7001: "plus", 7002: "super", 5245: "pc\n",
            } } },
            screen: { items: { system_textwnd: { window: { add } } } },
        });
        return room;
    };
    Room.prototype.tellHoldLimit.call(make("N0000NN", false));
    Room.prototype.tellHoldLimit.call(make("N0000PN", false));
    Room.prototype.tellHoldLimit.call(make("N0000SN", false));
    Room.prototype.tellHoldLimit.call(make("N0000SN", true));
    assert.deepEqual(seen, [["normal", 5], ["plus", 5], ["super", 5], ["pc", 5]]);
});
