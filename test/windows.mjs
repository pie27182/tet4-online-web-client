import assert from "node:assert/strict";
import test from "node:test";

globalThis.devicePixelRatio = 1;
globalThis.Worker = class { postMessage() {} terminate() {} };
globalThis.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
globalThis.addEventListener = () => {};
const noop = () => {};
const context = { clearRect: noop, drawImage: noop, scale: noop, translate: noop, save: noop, restore: noop,
                  rotate: noop, measureText: () => ({ width: 0 }), fillText: noop };
globalThis.document = {
    documentElement: { lang: "" }, addEventListener: noop, removeEventListener: noop,
    createElement: () => ({ style: { setProperty: noop }, dataset: {}, classList: { add: noop }, append: noop,
                            getContext: () => context }),
    querySelector: () => null, querySelectorAll: () => [],
};

const { Vote } = await import("../src/vote.ts");
const { Report } = await import("../src/report.ts");
const { Room } = await import("../src/room.ts");
const { HappyCubeDialog } = await import("../src/happycube.ts");
const { productName } = await import("../src/shop.ts");

const ASK = "Room_OrderTypeRequestBanishMemberTetris", OUT = "Room_ReqBanishMemberToS";

/** A vote in the room of these players, seen by the first; what it sends and says is kept. */
function voteAmong(names, more = {}) {
    const sent = [], said = [], clicks = {}, open = new Set(), gauge = {};
    const room = {
        idle: true, members: names.map((member) => ({ member })),
        tell: (text) => said.push(text), channel: { send: (...message) => sent.push(message) },
        lobby: {
            name: names[0], ...more,
            screen: { text: noop, click: (name, action) => clicks[name] = action, get: () => ({ style: gauge }) },
            social: { openModal: (name) => open.add(name), closeModal: (name) => open.delete(name) },
        },
    };
    return { vote: new Vote(room), room, sent, said, clicks, open, gauge };
}

test("a ban vote sends the player away only when all the others agree", (t) => {
    t.mock.timers.enable({ apis: ["setInterval"] });
    const { vote, sent, open } = voteAmong(["host", "bad", "one", "two"]);
    vote.start("bad");
    assert.deepEqual(sent, [[ASK, { member: "host", target: "bad", _2: 10 }]]);
    assert.deepEqual([...open], ["ch_forcebanish_request"]);
    vote.answered({ _1: "bad", _2: "one", _3: 1 });
    vote.answered({ _1: "bad", _2: "one", _3: 1 });     // the same voice again
    assert.equal(sent.length, 1);
    vote.answered({ _1: "bad", _2: "two", _3: 1 });
    assert.deepEqual(sent.at(-1), [OUT, { member: "bad" }]);
    assert.equal(open.size, 0);
});

test("a ban vote fails on one no or after ten seconds, and the third failure is the last", (t) => {
    t.mock.timers.enable({ apis: ["setInterval"] });
    const { vote, sent, said, gauge } = voteAmong(["host", "bad", "one"]);
    vote.start("bad");
    vote.answered({ _1: "bad", _2: "one", _3: 0 });
    assert.deepEqual(sent.at(-1), [ASK, { member: "host", target: "bad", _2: 0 }]);
    assert.deepEqual(said, ["bad님의 추방이 기각되었습니다."]);
    vote.start("bad");
    t.mock.timers.tick(5000);
    assert.equal(gauge.width, "101.5px");
    assert.equal(sent.length, 3);
    t.mock.timers.tick(5100);
    assert.equal(sent.at(-1)[1]._2, 0);
    vote.start("bad");
    vote.fail();
    const before = sent.length;
    vote.start("bad");
    assert.equal(sent.length, before);
    assert.match(said.at(-1), /3회/);
});

test("there is no vote between two players or with a room item, nor during a game", () => {
    const two = voteAmong(["host", "bad"]);
    two.vote.start("bad");
    assert.deepEqual(two.sent, [[OUT, { member: "bad" }]]);
    const item = voteAmong(["host", "bad", "one"], { day: { super: true } });
    item.vote.start("bad");
    assert.deepEqual(item.sent, [[OUT, { member: "bad" }]]);
    item.room.idle = false;
    item.vote.start("one");
    assert.equal(item.sent.length, 1);
});

test("a voter answers once; who is to go sees no window", (t) => {
    t.mock.timers.enable({ apis: ["setInterval"] });
    const voter = voteAmong(["one", "host", "bad"]);
    voter.vote.asked({ member: "host", target: "bad", _2: 10 });
    voter.clicks.ch_forcebanish_response_no();
    assert.deepEqual(voter.sent, [["Room_OrderTypeResponseBanishMemberTetris",
        { _0: "host", _1: "bad", _2: "one", _3: 0 }]]);
    assert.equal(voter.open.size, 0);
    const target = voteAmong(["bad", "host", "one"]);
    target.vote.asked({ member: "host", target: "bad", _2: 10 });
    assert.equal(target.open.size, 0);
});

test("a report names one who spoke, and carries what was said", async () => {
    const sent = [], told = [];
    const report = new Report({ name: "me", pack: { texts: { 10060: "nobody" } } }, "Room_ComplaintSvcKorToS");
    report.confirm = async (text) => told.push(text);
    report.heard("me", "hello");
    await report.open({ send: (...message) => sent.push(message) });
    assert.deepEqual([sent, told], [[], ["nobody"]]);       // only one's own words

    report.heard("bad", "spam");
    report.ask = async (names) => {
        assert.deepEqual(names, ["bad"]);
        return { reported: "bad", _2: 1, reason: "매매 유도" };
    };
    await report.open({ send: (...message) => sent.push(message) });
    const [[name, { chat, ...rest }]] = sent;
    assert.equal(name, "Room_ComplaintSvcKorToS");
    assert.deepEqual(rest, { game_id: "TET4", reporter: "me", reported: "bad", _2: 1, reason: "매매 유도" });
    assert.deepEqual(chat.map(({ member, text }) => [member, text]), [["me", "hello"], ["bad", "spam"]]);
    assert.match(chat[0].time, /^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d$/);
});

test("the start button comes back a second and a half after a result", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const shown = {}, off = new Set();
    const room = Object.create(Room.prototype);
    const own = { idle: true, isHost: true, canStart: true, modeLetter: "H", practising: false, inGame: false,
                  hadLines: true, members: [], me: { state: 0 }, watch: { draw: noop },
                  screen: { show: (name, on) => shown[name] = on, get: () => ({ hidden: true }), checked: () => false,
                            enable: (name, on) => on ? off.delete(name) : off.add(name) } };
    for (const [name, value] of Object.entries(own)) Object.defineProperty(room, name, { value, writable: true });
    room.drawButtons(true);
    assert.equal(shown.button_start, false);
    t.mock.timers.tick(1499);
    assert.equal(shown.button_start, false);
    t.mock.timers.tick(1);
    assert.equal(shown.button_start, true);
    assert.ok(off.has("button_team1"));                     // Painting has no teams
});

test("a Happy Cube's window can't be closed from the hammer to the prize", () => {
    const closed = [];
    for (const state of [1, 2, 3, 4, 5, 6, 7]) {
        const dialog = Object.assign(Object.create(HappyCubeDialog.prototype),
                                     { state, close: () => closed.push(state) });
        dialog.requestClose();
    }
    assert.deepEqual(closed, [1, 7]);
});

test("a product is called by its period only if there are several", () => {
    const group = { name: "넥스트", products: [{}, {}] };
    assert.equal(productName(group, { code: "PF0FT10004D003" }, {}), "넥스트(3일)");
    assert.equal(productName({ ...group, products: [{}] }, { code: "PF0FT10004D003" }, {}), "넥스트");
});
