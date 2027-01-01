import assert from "node:assert/strict";
import test from "node:test";
import { Field, HAPPY_CELL, HAPPY_FACE, Piece } from "../src/rules.ts";
import { FIELD_SIZE, Watched, ownField, seenCells } from "../src/watched.ts";

const empty = { seat: 0, cells: new Uint8Array(200), next: [], hold: null };
const bytesOf = (text) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));

test("a field has the bytes of the desktop's observer-own.runtime.bin", () => {
    const field = new Field(), piece = new Piece(0);
    field.set(0, 0, 9);
    field.set(9, 19, 15);
    field.set(4, -1, 6);                    // hidden, so nobody sees it
    Object.assign(piece, { left: -1, top: -2 });
    const bytes = ownField({
        seat: 3, cells: seenCells(field.cells), piece, next: [1, 2, 3, 4, 5, 6].map((type) => new Piece(type).box),
        hold: new Piece(2).box, items: [4, 0, 11], turns: 2,
    }, 0x01020304);
    const view = new DataView(bytes.buffer);
    assert.equal(bytes.length, FIELD_SIZE);
    assert.equal(String.fromCharCode(...bytes.subarray(0, 4)), "HOC2");
    assert.deepEqual([4, 8, 12, 368].map((at) => view.getUint32(at, true)), [0, 0x01020304, 3, 0x01020304]);
    assert.equal(bytes[16], 9);
    assert.equal(bytes[215], 15);
    assert.equal(bytes.subarray(16, 216).filter(Boolean).length, 2);
    assert.deepEqual([...bytes.subarray(216, 224)], [0, 7, 0, 0, 7, 7, 7, 0]);
    assert.deepEqual([view.getInt32(232, true), view.getInt32(236, true)], [-1, -2]);
    assert.deepEqual([0, 1, 2, 3, 4, 5].map((at) => Math.max(...bytes.subarray(240 + 16 * at, 256 + 16 * at))),
                     [3, 5, 2, 6, 1, 4]);
    assert.deepEqual([...bytes.subarray(340, 344)], [5, 5, 5, 5]);
    assert.deepEqual([...bytes.subarray(352, 368)], [4, 0, 11, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 2, 0, 0]);
});

test("between two pieces the desktop writes none, at 0, 0", () => {
    assert.ok(ownField({ ...empty, piece: null }).subarray(216, 240).every((byte) => byte === 0));
});

test("only tiles of the desktop are written", () => {
    const cells = new Uint8Array(200);
    cells.set([HAPPY_CELL, HAPPY_FACE, 0x42, 0x43]);
    assert.deepEqual([...ownField({ ...empty, cells }).subarray(16, 20)], [3, 3, 0x42, 0]);
});

test("in Painting a block has the picture's colour, or the crossed tile beside it", () => {
    const field = new Field(), picture = new Uint8Array(200);
    picture[190] = 62;
    picture[192] = 52;
    field.set(0, 19, 7);
    field.set(1, 19, 7);
    assert.deepEqual([...seenCells(field.cells, picture).subarray(190, 193)], [62, 0x42, 0]);
});

test("the field goes out only while somebody watches", () => {
    const sent = [], watched = new Watched((request) => sent.push(request));
    let cells = new Uint8Array(200);
    const at = (now) => { watched.update(now, () => ({ ...empty, cells })); return sent.splice(0); };

    assert.deepEqual(at(0), [{ op: "field", name: "" }]);      // does the server know of fields?
    assert.deepEqual(at(50), []);
    assert.equal(watched.hears({ event: "unwatched" }, 100), true);
    assert.deepEqual(at(2099), []);
    const [{ op, field }] = at(2100);
    assert.equal(op, "field");
    assert.equal(bytesOf(field).length, FIELD_SIZE);
    assert.deepEqual(at(2164), []);
    assert.deepEqual(at(2200), []);                            // nothing new
    cells = Uint8Array.from(cells);
    cells[7] = 1;
    assert.equal(bytesOf(at(2300)[0].field)[16 + 7], 1);
    assert.equal(at(3200).length, 0);
    assert.equal(at(3300).length, 1);                          // or it would disappear
    watched.hears({ event: "unwatched" }, 3400);
    assert.deepEqual(at(5399), []);
    assert.equal(at(5400).length, 1);
    watched.connected();
    assert.deepEqual(at(5401), [{ op: "field", name: "" }]);
});

test("an older server is asked once and its answer is not shown", () => {
    const sent = [], watched = new Watched((request) => sent.push(request));
    const refusal = { event: "error", name: "", text: "is not a player" };
    assert.equal(watched.hears(refusal, 0), false);
    watched.update(0, () => empty);
    assert.equal(watched.hears(refusal, 1), true);
    watched.update(5000, () => empty);
    assert.equal(sent.length, 1);
});

test("what belongs to others stays with them", () => {
    const watched = new Watched(() => {});
    assert.equal(watched.hears({ event: "whisper", name: "bob" }, 0), false);
    assert.equal(watched.hears({ event: "error", name: "bob" }, 0), false);
    assert.equal(watched.hears({ event: "game" }, 0), true);
    assert.equal(watched.hears({ event: "field" }, 0), true);
});
