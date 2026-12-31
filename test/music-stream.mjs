import assert from "node:assert/strict";
import test from "node:test";
import { deflateSync } from "node:zlib";

const noop = () => {};
globalThis.devicePixelRatio = 1;
globalThis.addEventListener = noop;
globalThis.removeEventListener = noop;
globalThis.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
globalThis.document = {
    documentElement: { lang: "" }, addEventListener: noop, removeEventListener: noop,
    createElement: () => ({ style: { setProperty: noop }, dataset: {}, classList: { add: noop, toggle: noop },
                            append: noop, getContext: () => ({}) }),
    querySelector: () => null, querySelectorAll: () => [],
};

const fetched = [];
let decoded = 0;
const json = Buffer.from(JSON.stringify({ files: {} }));
const compressed = deflateSync(json);
const pack = Buffer.alloc(4 + compressed.length);
pack.writeUInt32BE(compressed.length, 0);
compressed.copy(pack, 4);
globalThis.fetch = async (url) => {
    fetched.push(String(url));
    if (String(url) === "/game/sounds.pack") return new Response(pack);
    throw new Error(`unexpected fetch: ${url}`);
};

class FakeGain {
    constructor() { this.gain = { setValueAtTime: noop }; }
    connect() {}
}
class FakeContext {
    constructor() { this.state = "running"; this.currentTime = 0; this.destination = {}; }
    createGain() { return new FakeGain(); }
    createBufferSource() { throw new Error("music must not create a whole-track buffer source"); }
    decodeAudioData() { decoded++; return Promise.reject(new Error("music must not be decoded as one buffer")); }
    resume() { return Promise.resolve(); }
}
globalThis.AudioContext = FakeContext;

const players = [];
class FakeAudio {
    constructor(src) {
        this.src = src;
        this.loop = false;
        this.preload = "";
        this.volume = 1;
        this.paused = true;
        players.push(this);
    }
    play() { this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
    removeAttribute(name) { if (name === "src") this.src = ""; }
    load() {}
}
globalThis.Audio = FakeAudio;

const { startSound, playMusic, setVolumes } = await import("../src/sound.ts");
const { options } = await import("../src/options.ts");

test("music streams through one looping media element instead of fetching and decoding a whole track", async () => {
    await startSound();
    playMusic("te_bg_multi_08_changethegame_mr");
    assert.deepEqual(fetched, ["/game/sounds.pack"]);
    assert.equal(decoded, 0);
    assert.equal(players.length, 1);
    const first = players[0];
    assert.equal(first.src, "/game/music/te_bg_multi_08_changethegame_mr");
    assert.equal(first.loop, true);
    assert.equal(first.preload, "auto");
    assert.equal(first.paused, false);
    assert.equal(first.volume, options.musicVolume / 100);

    playMusic("te_bg_daegi");
    assert.equal(first.paused, true);
    assert.equal(first.src, "");
    assert.equal(players.length, 2);
    const second = players.at(-1);
    assert.equal(second.src, "/game/music/te_bg_daegi");
    assert.equal(second.paused, false);
    assert.deepEqual(fetched, ["/game/sounds.pack"]);
    assert.equal(decoded, 0);

    options.music = false;
    setVolumes();
    assert.equal(second.paused, true);
    options.music = true;
    setVolumes();
    assert.equal(players.length, 3);
    assert.equal(players.at(-1).src, "/game/music/te_bg_daegi");
    assert.equal(players.at(-1).paused, false);
});
