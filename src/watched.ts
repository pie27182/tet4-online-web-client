// The player's own field for those who sit the game out. The desktop client writes it into
// observer-own.runtime.bin (0x66e527) and the launcher passes it on, so that the desktop's big
// field can show this player. Here it goes over the friends' connection, in the same 372 bytes.

import { HAPPY_CELL, HAPPY_FACE, HIDDEN, COLUMNS, type Piece } from "./rules.ts";

export const FIELD_SIZE = 372;
const [MARK, TILES, MOST_ITEMS] = ["HOC2", 0x43, 12];       // 0x66e72a leaves out higher tiles
const [NUMBER, SEAT, CELLS, PIECE, X, Y, NEXT, HOLD, ITEMS, COUNT, TURNS, END] =
    [8, 12, 16, 216, 232, 236, 240, 336, 352, 364, 365, 368];
const HAPPY_TILE = 3;                       // the face lies over the blocks of an O
const BESIDE = 0x42;                        // a block beside Painting's picture

const PAUSE = 65;                           // the launcher looks at the file as often
const UNWATCHED = 2000;                     // and waits so long when nobody watches
const AGAIN = 1000;                         // an old field disappears after two seconds

type Box = ArrayLike<number> | null;
export interface OwnField {
    seat: number;
    cells: ArrayLike<number>;               // the 200 that one sees, from the top left one
    piece?: Pick<Piece, "box" | "left" | "top"> | null;
    next: Box[];                            // all six: what hides them from the player lies over them
    hold: Box;
    items?: number[];
    turns?: number;                         // tabs that the server has not heard of
}

const tile = (cell: number) => cell === HAPPY_CELL || cell === HAPPY_FACE ? HAPPY_TILE
    : cell < TILES ? cell : 0;

/** The visible cells of a field. In Painting a block takes the picture's colour where it lies. */
export const seenCells = (cells: Uint8Array, picture: ArrayLike<number> | null = null) =>
    cells.slice(HIDDEN * COLUMNS).map((cell, at) => cell && picture ? picture[at] || BESIDE : cell);

/** What the desktop client writes for such a field. */
export function ownField({ seat, cells, piece, next, hold, items = [], turns = 0 }: OwnField,
                         number = 0): Uint8Array {
    const bytes = new Uint8Array(FIELD_SIZE), view = new DataView(bytes.buffer);
    const put = (at: number, box: Box) => {
        if (box) bytes.set(Array.from(box, tile), at);
    };
    bytes.set([...MARK].map((letter) => letter.charCodeAt(0)));
    view.setUint32(NUMBER, number, true);
    view.setUint32(END, number, true);
    view.setUint32(SEAT, seat, true);
    put(CELLS, cells);
    if (piece) {
        put(PIECE, piece.box);
        view.setInt32(X, piece.left, true);
        view.setInt32(Y, piece.top, true);
    }
    next.forEach((box, at) => put(NEXT + 16 * at, box));
    put(HOLD, hold);
    const slots = items.slice(0, MOST_ITEMS);
    bytes.set(slots, ITEMS);
    bytes[COUNT] = slots.length;
    bytes[TURNS] = turns;
    return bytes;
}

/** Sends the field while somebody wants it. */
export class Watched {
    private send: (request: object) => void;
    private number = 0;
    private asked = false;                  // whether the server takes fields at all: an older one
    private taken = false;                  // would end the connection for a line that it cannot read
    private next = 0;
    private again = 0;
    private last = "";

    constructor(send: (request: object) => void) {
        this.send = send;
    }

    /** On each new connection to the server. */
    connected() {
        this.asked = this.taken = false;
        this.next = this.again = 0;
        this.last = "";
    }

    /** True if an event was about fields. An older server takes the question for a player's name. */
    hears({ event, name }: { event?: string; name?: string }, now: number): boolean {
        if (event === "unwatched") {
            this.taken = true;
            this.next = now + UNWATCHED;
            return true;
        }
        if (event === "error" && !name && this.asked && !this.taken) return true;
        return event === "game" || event === "field";       // the web client draws by itself
    }

    /** As often as one likes, while the player plays. */
    update(now: number, look: () => OwnField) {
        if (!this.asked) {
            this.asked = true;
            this.send({ op: "field", name: "" });
            return;
        }
        if (!this.taken || now < this.next) return;
        this.next = now + PAUSE;
        const own = look(), seen = String(ownField(own));
        if (seen === this.last && now < this.again) return;
        this.last = seen;
        this.again = now + AGAIN;
        this.send({ op: "field", field: btoa(String.fromCharCode(...ownField(own, ++this.number))) });
    }
}
