import assert from "node:assert/strict";
import test from "node:test";
import { Play } from "../src/play.ts";
import { confirmedPieceSeed, GameRandom, seedFromQuery } from "../src/random.ts";
import { Field } from "../src/rules.ts";

test("the Tet4 CRT vector and bag match the shipped MSVCR90.dll", () => {
    const raw = new GameRandom(1);
    assert.deepEqual(Array.from({ length: 5 }, () => raw.next()), [41, 18467, 6334, 26500, 19169]);
    for (const [seed, expected] of [
        [0, "3451620153264036201546142530"],
        [0xffffffff, "0462135204365153164026320514"],
    ]) {
        const rng = new GameRandom(seed);
        const play = new Play(new Field(), { moved() {} }, 5, { below: n => rng.below(n) });
        const drawn = [...play.queue];
        for (let i = drawn.length; i < expected.length; i++) {
            if (i === 11 || i === 16) rng.next();    // local garbage/other game draw
            play.next();
            drawn.push(play.queue.at(-1));
        }
        assert.equal(drawn.join(""), expected);
    }
});

test("a confirmed shared seed restarts the bag and ignores other random draws", () => {
    assert.equal(seedFromQuery("?seed=0"), 0);
    assert.equal(seedFromQuery("?seed=4294967296"), null);
    assert.equal(confirmedPieceSeed([84, 52, 81, 63, 0, 0, 0, 0]), null);
    const seed = confirmedPieceSeed([84, 52, 81, 33, 0, 0, 0, 0]);
    assert.equal(seed, 0);
    const first = new Play(new Field(), { moved() {} }, 5, { pieceSeed: seed, below: () => 0 });
    const other = new GameRandom(987);
    const second = new Play(new Field(), { moved() {} }, 5,
                            { pieceSeed: seed, happy: true, below: n => other.below(n) });
    assert.equal(first.queue.join(""), "3451620153");
    for (let i = 0; i < 30; i++) {
        other.next();
        first.next();
        second.next();
        assert.equal(first.piece.type, second.piece.type);
        assert.deepEqual(first.queue, second.queue);
    }
    const legacy = new Play(new Field(), { moved() {} }, 5, { below: () => 0 });
    assert.equal(legacy.queue.join(""), "0123456012");
});

test("the first queue is drawn after the countdown and local music selection", () => {
    function draw(music) {
        const rng = new GameRandom(0);
        const play = new Play(new Field(), { moved() {} }, 5,
                              { below: n => rng.below(n), deferQueue: true });
        assert.deepEqual(play.queue, []);
        if (music) rng.below(19);                 // 0x4b90d0 -> 0x4b8e40
        play.update(16);
        let next = [play.piece.type, ...play.queue].join("");
        for (let at = next.length; at < 24; at++) {
            play.next();
            next += play.queue.at(-1);
        }
        return next;
    }
    assert.equal(draw(false), "345162015326046302145612");
    assert.equal(draw(true), "542613060415323602415452");
});
