import assert from "node:assert/strict";
import test from "node:test";

globalThis.devicePixelRatio = 1;
globalThis.Worker = class { postMessage() {} terminate() {} };
globalThis.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
globalThis.addEventListener = () => {};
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
const { t } = await import("../src/language.ts");
const { options } = await import("../src/options.ts");

test("channel and room disconnects show the original notices once before signing out", async () => {
    const said = [], left = [];
    let closed = 0;
    const lobby = Object.assign(Object.create(Lobby.prototype), {
        leaving: false,
        pack: { texts: { 10044: "서버와의 접속이 끊어졌습니다.",
                         10021: "룸서버와 비정상적으로 연결이 종료되었습니다." } },
        channel: { close: () => closed++ },
        social: { disconnect: noop },
        room: { close: noop },
        dialogs: { say: (text) => { said.push(text); return Promise.resolve(); } },
        leave: () => left.push(true),
    });
    lobby.lost();
    lobby.lost();
    assert.deepEqual(said, ["서버와의 접속이 끊어졌습니다."]);
    assert.equal(closed, 1);
    assert.equal(lobby.leaving, true);

    const roomSaid = [];
    const lobby2 = Object.assign(Object.create(Lobby.prototype), {
        leaving: false,
        pack: lobby.pack,
        channel: { close: noop }, social: { disconnect: noop }, room: { close: noop },
        dialogs: { say: (text) => { roomSaid.push(text); return Promise.resolve(); } },
        leave: noop,
    });
    lobby2.gameLost();
    assert.deepEqual(roomSaid, ["룸서버와 비정상적으로 연결이 종료되었습니다."]);
    await Promise.resolve();
    assert.deepEqual(left, [true]);
});

test("the connection-loss and unstable-connection texts have English translations", () => {
    const previous = options.english;
    options.english = true;
    try {
        assert.equal(t("서버와의 접속이 끊어졌습니다."), "The connection to the server is lost.");
        assert.equal(t("룸서버와 비정상적으로 연결이 종료되었습니다."),
            "The room server connection ended abnormally.");
        assert.equal(t("서버와의 접속상태가 좋지 않습니다."), "The server connection is unstable.");
        assert.equal(t("서버와의 통신이 원활하지 않습니다.\n다시 접속해 주십시오."),
            "Unable to form a stable connection with the server.\nPlease reconnect.");
    } finally {
        options.english = previous;
    }
});
