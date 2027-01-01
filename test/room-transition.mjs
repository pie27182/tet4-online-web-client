import assert from "node:assert/strict";
import test from "node:test";

globalThis.devicePixelRatio = 1;
globalThis.Worker = class { postMessage() {} terminate() {} };
globalThis.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
const noop = () => {};
const context = { clearRect: noop, drawImage: noop, scale: noop, translate: noop, save: noop,
    restore: noop, rotate: noop, measureText: () => ({ width: 0 }), fillText: noop,
    set globalAlpha(value) {} };
globalThis.document = {
    documentElement: { lang: "" }, addEventListener: noop, removeEventListener: noop,
    createElement: () => ({ style: { setProperty: noop }, dataset: {}, classList: { add: noop, toggle: noop },
                            append: noop, getContext: () => context }),
    querySelector: () => null, querySelectorAll: () => [],
};

const { Lobby } = await import("../src/lobby.ts");
const { Room } = await import("../src/room.ts");

const own = (object, values) => {
    for (const [key, value] of Object.entries(values)) {
        Object.defineProperty(object, key, { value, writable: true, configurable: true, enumerable: true });
    }
    return object;
};

test("only the current room's close can reveal the lobby, and the lobby is inert while in a room", async () => {
    const appended = [], events = [];
    const lobby = own(Object.create(Lobby.prototype), {
        room: null, going: false, members: new Map(), pack: { texts: { 10202: "" } },
        screen: { element: { hidden: false, inert: false, after: (element) => appended.push(element) } },
        social: { leftRoom: () => events.push("social"), showAchieved() {} },
        windows: { all: { clear() {} } },
        showPcRoomLobbyNotice: () => events.push("notice"),
        lobbyMusic: () => events.push("music"),
    });
    const first = { screen: { element: { id: 1 } }, enter: async () => true };
    await Lobby.prototype.enterRoom.call(lobby, first, {});
    assert.equal(lobby.room, first);
    assert.equal(lobby.screen.element.hidden, true);
    assert.equal(lobby.screen.element.inert, true);
    assert.deepEqual(appended, [first.screen.element]);
    assert.deepEqual(events, []);

    const stale = { screen: { element: { id: 2 } } };
    Lobby.prototype.leftRoom.call(lobby, stale);
    assert.equal(lobby.room, first);
    assert.equal(lobby.screen.element.hidden, true);
    assert.equal(lobby.screen.element.inert, true);
    assert.deepEqual(events, []);

    Lobby.prototype.leftRoom.call(lobby, first);
    assert.equal(lobby.room, null);
    assert.equal(lobby.screen.element.hidden, false);
    assert.equal(lobby.screen.element.inert, false);
    assert.deepEqual(events, ["social", "notice", "music"]);
});

test("a failed room entry cleans up through the same current-room path", async () => {
    const appended = [];
    const lobby = own(Object.create(Lobby.prototype), {
        room: null, members: new Map(), pack: { texts: { 10202: "" } },
        screen: { element: { hidden: false, inert: false, after: (element) => appended.push(element) } },
        social: { leftRoom() {}, showAchieved() {} }, windows: { all: { clear() {} } }, showPcRoomLobbyNotice() {}, lobbyMusic() {},
    });
    const room = {
        screen: { element: {} },
        async enter() {
            Lobby.prototype.leftRoom.call(lobby, this);
            return false;
        },
    };
    await Lobby.prototype.enterRoom.call(lobby, room, {});
    assert.equal(lobby.room, null);
    assert.equal(lobby.screen.element.hidden, false);
    assert.equal(lobby.screen.element.inert, false);
    assert.deepEqual(appended, []);
});

test("the transition lock covers the room-creation dialog and the whole room request", async () => {
    let opened = 0, resolveDialog;
    const lobby = own(Object.create(Lobby.prototype), {
        going: false, room: null, pcRoom: false,
        day: { rooms: 0, rooms_allowed: 30 },
        ownedRoomCodes: () => new Set(),
        dialogs: {
            newRoom() {
                opened++;
                return new Promise((resolve) => { resolveDialog = resolve; });
            },
        },
        requestRoom() { throw new Error("a cancelled dialog must not enter a room"); },
    });
    const first = Lobby.prototype.create.call(lobby);
    const second = Lobby.prototype.create.call(lobby);
    assert.equal(opened, 1, "a second click must not stack another create-room dialog");
    assert.equal(lobby.going, true);
    resolveDialog(null);
    await Promise.all([first, second]);
    assert.equal(lobby.going, false);

    let requests = 0, resolveRequest;
    const going = own(Object.create(Lobby.prototype), {
        going: false, room: null,
        requestRoom() {
            requests++;
            return new Promise((resolve) => { resolveRequest = resolve; });
        },
    });
    const one = Lobby.prototype.go.call(going, "A", {}, "B");
    const two = Lobby.prototype.go.call(going, "A", {}, "B");
    assert.equal(requests, 1, "no second request while the first room is still entering");
    assert.equal(going.going, true);
    resolveRequest();
    await Promise.all([one, two]);
    assert.equal(going.going, false);
});

test("Room.close identifies itself to the lobby", () => {
    let removed = 0, closed = 0, leftWith = null;
    const room = own(Object.create(Room.prototype), {
        channel: { close: () => closed++ },
        watch: null, tips: null, touch: null, vote: { close() {} },
        resultTimer: 0, checkTimer: 0, itemMoveTimer: 0,
        screen: { items: {}, element: { remove: () => removed++ } },
        lobby: { leftRoom: (who) => { leftWith = who; } },
    });
    Room.prototype.close.call(room);
    assert.equal(removed, 1);
    assert.equal(closed, 1);
    assert.equal(leftWith, room);
});
