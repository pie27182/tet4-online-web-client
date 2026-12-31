// The game's messages as bytes and back, by the server's own table: its messages.txt explains it.
//
//   pack("Chatting_ChatStringToS", { member: "alice", k41e: "hello" })     a frame to send
//   unpack(bytes)       what is in a frame: [["AuthToC", { login_result: 0, ... }], ...]

const MARK = 0x584C4250;                    // "XLBP" begins each frame of a channel or a game
const EMPTY_SLOT = 0x09D0057A;
const layouts: Record<string, { name: string; id: number; layer: string; fields: [string, string][] }> = {};                         // by name
const layers: Record<string, Map<number, { name: string; id: number; layer: string; fields: [string, string][] }>> = { "-": new Map() };          // and those of each layer by ID

export async function loadMessages(address) {
    let layout;
    for (const line of (await (await fetch(address, { cache: "no-store" })).text()).split("\n")) {
        const words = line.split("#")[0].split(/\s+/).filter(Boolean);
        if (words.length && !/\s/.test(line[0])) {
            const [name, id, layer] = words;
            layout = layouts[name] = { name, id: parseInt(id, 16), layer, fields: [] };
            if (id) (layers[layer] ??= new Map()).set(layout.id, layout);
        } else for (const word of words) {
            const colon = word.lastIndexOf(":");
            layout.fields.push([word.slice(0, Math.max(colon, 0)) || `_${layout.fields.length}`,
                                word.slice(colon + 1)]);
        }
    }
}

export function pack(name, values = {}) {
    const { id, layer, fields } = layouts[name], writer = new Writer();
    if (layer !== "-") {
        writer.u32(MARK);
        for (let slot = 0; slot < Number(layer); slot++) writer.u32(EMPTY_SLOT);
    }
    writer.u32(id);
    writer.fields(fields, values);
    return writer.frame();
}

export function unpack(bytes: Uint8Array): [string, Record<string, any>][] {
    const reader = new Reader(bytes), messages: [string, Record<string, any>][] = [];
    let id: any = reader.value("u32"), layer: any = id === MARK ? 0 : "-";
    if (id === MARK) id = reader.value("u32");
    for (;; id = reader.value("u32"), layer++) {
        if (id !== EMPTY_SLOT) {
            const { name, fields } = layers[String(layer)].get(id)!;
            messages.push([name, reader.fields(fields)]);
        }
        if (reader.at >= bytes.length) return messages;
    }
}

const NUMBERS = {
    u8: [1, "Uint8"], u16: [2, "Uint16"], u32: [4, "Uint32"], i32: [4, "Int32"], f32: [4, "Float32"],
    u64: [8, "BigUint64"], i64: [8, "BigInt64"],
};

class Writer {
    bytes: Uint8Array;
    at: number;

    constructor() {
        this.bytes = new Uint8Array(256);
        this.at = 4;                        // after the frame's length
    }

    room(size) {
        if (this.at + size > this.bytes.length) {
            const larger = new Uint8Array(2 * (this.at + size));
            larger.set(this.bytes);
            this.bytes = larger;
        }
        this.at += size;
        return this.at - size;
    }

    number(type, value) {
        const [size, kind] = NUMBERS[type], at = this.room(size);
        new DataView(this.bytes.buffer)["set" + kind](at, size === 8 ? BigInt(value) : value);
    }

    u32(value) {
        this.number("u32", value);
    }

    raw(bytes) {
        const at = this.room(bytes.length);
        this.bytes.set(bytes, at);
    }

    fields(fields, values) {
        for (const [name, type] of fields) this.value(type, values[name]);
    }

    value(type, value) {
        if (type in NUMBERS) this.number(type, value ?? 0);
        else if (type === "str") {
            const text = encode(value ?? "");
            this.u32(text.length);
            this.raw(text);
        } else if (type === "board") this.raw(value ?? new Uint8Array(200));
        else if (type[0] === "[") {
            this.u32(value?.length ?? 0);
            for (const each of value ?? []) this.value(type.slice(1, -1), each);
        } else this.fields(layouts[type].fields, value ?? {});
    }

    frame() {
        new DataView(this.bytes.buffer).setUint32(0, this.at - 4);
        return this.bytes.subarray(0, this.at);
    }
}

class Reader {
    bytes: Uint8Array;
    view: DataView;
    at: number;

    constructor(bytes) {
        this.bytes = bytes;
        this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
        this.at = 0;
    }

    fields(fields) {
        const values = {};
        for (const [name, type] of fields) values[name] = this.value(type);
        return values;
    }

    /** The next value. Last fields that are missing count as zero. */
    value(type) {
        const left = this.bytes.length - this.at;
        if (type in NUMBERS) {
            if (!left) return 0;
            const [size, kind] = NUMBERS[type];
            this.at += size;
            const value = this.view["get" + kind](this.at - size);
            // Gift ids are nanoseconds: keep the exact integer of a u64 that a Number cannot hold.
            if (size === 8 && (value > BigInt(Number.MAX_SAFE_INTEGER) ||
                               value < BigInt(Number.MIN_SAFE_INTEGER))) return value;
            return Number(value);
        }
        if (type === "board") return this.raw(left ? 200 : 0);
        if (type === "str") return decode(this.raw(this.value("u32")));
        if (type[0] === "[") {
            return Array.from({ length: this.value("u32") }, () => this.value(type.slice(1, -1)));
        }
        return this.fields(layouts[type].fields);
    }

    raw(size) {
        this.at += size;
        return this.bytes.subarray(this.at - size, this.at);
    }
}

// ---- Texts are in CP949, which browsers can read but not write

const decoder = new TextDecoder("euc-kr");
let codes;                                  // of every letter outside of ASCII: two bytes

export const decode = (bytes) => decoder.decode(bytes);

export function encode(text) {
    if (!codes) {
        codes = new Map();
        for (let first = 0x81; first < 0xFF; first++) {
            for (let second = 0x41; second < 0xFF; second++) {
                const letter = decoder.decode(Uint8Array.of(first, second));
                if (letter.length === 1 && letter !== "\uFFFD") codes.set(letter, [first, second]);
            }
        }
    }
    const bytes = [];
    for (const letter of text) {
        bytes.push(...(letter < "\x80" ? [letter.charCodeAt()] : codes.get(letter) ?? [0x3F]));
    }
    return Uint8Array.from(bytes);
}
