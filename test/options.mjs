import assert from "node:assert/strict";
import test from "node:test";

const store = { options: JSON.stringify({ english: true, ghost: false, musicVolume: 40 }) };
globalThis.localStorage = {
    get options() { return store.options; },
    set options(value) { store.options = value; },
};

const { options, choose } = await import("../src/options.ts");

test("older saved settings migrate to Korean default once, keeping other choices", () => {
    assert.equal(options.english, false);
    assert.equal(options.ghost, false);
    assert.equal(options.musicVolume, 40);
    const saved = JSON.parse(store.options);
    assert.equal(saved.english, false);
    assert.equal(saved.version, 2);
    assert.equal(saved.ghost, false);
});

test("choosing English afterwards persists it", () => {
    choose({ english: true, ghost: true });
    const saved = JSON.parse(store.options);
    assert.equal(saved.english, true);
    assert.equal(saved.ghost, true);
    assert.equal(saved.version, 2);
    assert.equal(options.english, true);
});
