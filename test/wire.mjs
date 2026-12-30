import assert from "node:assert/strict";
import test from "node:test";
import { Field } from "../src/rules.ts";
import { snapshot } from "../src/watch.ts";

// The server's schema is the wire layout; load only the rows this test needs.
const schema = `
LayerAlignment 0x09D0057A 0

Room_OrderTypeBasicDataTetris 0x083D754A 3 relay
    seat:u8 u8 u8 u8 u8 u8 [u8] [u8] [u8] [u8] [u8] u8 u32 to:u8
`;
globalThis.fetch = async () => ({ text: async () => schema });
const { loadMessages, pack, unpack } = await import("../src/codec.ts");
await loadMessages("/messages.txt");

test("BasicData wire bytes put destination in _5 and combo in the last byte", () => {
    const field = new Field();
    field.set(1, 19, 5);
    field.set(2, -1, 6);
    const items = new Uint8Array(12);
    items.set([3, 10, 22]);
    const data = snapshot({ field, team: 1, rank: 255, lines: 7, combo: 9,
                            items: [3, 10, 22], turns: 0 }, 4, true, true);
    const frame = pack("Room_OrderTypeBasicDataTetris", { seat: 1, ...data });

    // length:u32, MARK, 3 layer slots, id:u32, then seat,_1.._5.
    assert.equal(frame[24], 1);                 // sender seat
    assert.equal(frame[25], 1);                 // _1 playing
    assert.equal(frame[26], 1);                 // _2 leaving
    assert.equal(frame[27], 1);                 // _3 team
    assert.equal(frame[28], 3);                 // _4 item count
    assert.equal(frame[29], 4);                 // _5 destination seat
    assert.equal(frame.at(-1), 9);              // final `to` byte = combo

    // Packing/unpacking round-trips through the real codec and schema names.
    const [[name, values]] = unpack(frame.subarray(4));
    assert.equal(name, "Room_OrderTypeBasicDataTetris");
    assert.equal(values.seat, 1);
    assert.equal(values._1, 1);
    assert.equal(values._2, 1);
    assert.equal(values._3, 1);
    assert.equal(values._4, 3);
    assert.equal(values._5, 4);
    assert.deepEqual(values._6, [3, 10, 22, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    assert.equal(values._7[19 * 10 + 1], 5);
    assert.equal(values._8[19 * 10 + 2], 6);
    assert.deepEqual(values._9, []);
    assert.deepEqual(values._10, []);
    assert.equal(values._11, 255);
    assert.equal(values._12, 7);
    assert.equal(values.to, 9);
    assert.equal("_13" in values, false);
});
