// One player's game: the pieces that come, what the keys do with them, how they fall and land.
//
//   const play = new Play(field, { seconds, level, landed, ... });
//   play.begin(); play.act("left"); play.update(milliseconds since the last time);

import { HAPPY_CELL, HIDDEN, NOTHING, TON10, Piece, cellsOf, fallTime, itemLevel, kindOf } from "./rules.ts";
import { GameRandom, randomBelow } from "./random.ts";

const [LOCK_TIME, MOST_DELAYS, SPAWN_FREEZE] = [500, 15, 200];     // Tet4 0x4c0750
export const NEXT = 6;                          // the six next boxes drawn on the field
export const LOOKAHEAD = 10;                    // matrix +0x54..+0x78: ten queued next pieces

// CTetMatrix's bag is one global list (DAT_0064ce10 / DAT_0064ce1c, 0x4e7840).
// A partial bag carries over into the next game, even between 7- and 11-type modes.
const sharedBag: number[] = [];
export const resetBag = () => { sharedBag.length = 0; };

interface PlayOptions {
    types?: number;
    items?: boolean;
    happy?: boolean;
    random?: () => number;
    below?: (limit: number) => number;
    pieceSeed?: number | null;
}

export class Play {
    [key: string]: any;
    /** `events` has a function for each thing that happens: next, moved, held, landed, stuck. */
    constructor(field, events, holds = 5,
                { types = 7, items = false, happy = false, random,
                  below = randomBelow(random), pieceSeed = null }: PlayOptions = {}) {
        this.field = field;
        this.events = events;
        this.holds = { used: 0, most: holds };
        this.types = types;                     // 7, or 11 in Painting
        this.level = 0;
        this.items = items;
        this.below = below;
        this.pieceBag = pieceSeed === null ? sharedBag : [];
        this.pieceRandom = pieceSeed === null ? null : new GameRandom(pieceSeed);
        this.fast = this.slow = false;          // item timers that change the gravity level
        this.happyActive = !!happy;             // the game's 4%/5% chance, rolled at the start
        this.happyUsed = false;                 // only one Happy Cube in a game
        this.happyRoll = false;                 // this bag's O is the Happy Cube
        this.drawnHappy = false;
        this.queue = [];
        this.happyQueue = [];                   // the Happy Cube O takes no item cell
        for (let at = 0; at < LOOKAHEAD; at++) {
            this.queue.push(this.draw());
            this.happyQueue.push(this.drawnHappy);
        }
        this.boxes = Array(LOOKAHEAD).fill(null); // item cells and bombs of each queued piece
        this.held = null;
        this.heldBox = null;
        this.heldHappy = false;
        this.freeze = 0;                        // spawn freeze left (0x649b84), 200 ms
        this.combo = 0;                         // pieces that cleared lines, one after another
        this.chain = 0;                         // four lines or a turned T, the same
        this.tally = { lines: 0, sent: 0, tetrises: 0, spins: 0, combo: 0, comboCount: 0 };
    }

    get bag() {
        return this.pieceBag;
    }

    set bag(value) {
        this.pieceBag.length = 0;
        this.pieceBag.push(...value);
    }

    /** All seven (or eleven), in any order, then all of them again. When a new bag is
     *  filled the Happy Cube chance is rolled, and if it wins that bag's O is the cube. */
    draw() {
        if (!this.bag.length) {
            this.bag = Array.from({ length: this.types }, (_, type) => type);
            this.happyRoll = this.happyActive && !this.happyUsed && this.below(100) < 4;
        }
        const index = this.pieceRandom ? this.pieceRandom.below(this.bag.length)
            : this.below(this.bag.length);
        const type = this.bag.splice(index, 1)[0];
        this.drawnHappy = type === 1 && this.happyRoll;     // O is type 1
        if (this.drawnHappy) {
            this.happyRoll = false;
            this.happyUsed = true;
        }
        return type;
    }

    begin() {
        this.next();
    }

    next({ keepClock = false } = {}) {
        const type = this.draw();
        this.queue.push(type);
        this.boxes.push(null);
        this.happyQueue.push(this.drawnHappy);
        const box = this.boxes.shift(), happy = this.happyQueue.shift();
        this.enter(this.queue.shift(), box, happy, keepClock);
        if (this.piece) this.events.next?.();
        this.mayHold = true;
    }

    /** A new piece appears at once and waits 200 ms before gravity starts (0x580bd0). */
    enter(type, box = null, happy = false, keepClock = false) {
        const piece = this.piece = new Piece(type, box);
        if (happy) {
            piece.happy = true;
            piece.box = piece.box.map((cell) => cell === 0x2e ? cell : cell ? HAPPY_CELL : 0);
        }
        if (!keepClock) {
            this.freeze = 0;
            this.fallen = 0;
            this.fresh = false;
        }
        piece.active = false;
        piece.lowest = 0;
        piece.ground = piece.delays = 0;
        piece.grounded = false;
        if (this.field.fits(piece)) return this.events.moved();
        // 0x57fd20 ignores a blocked spawn for the ten tons (piece+0x5d);
        // it stays in play and crushes the overlapping columns when it locks.
        if (piece.type === TON10) return this.events.moved();
        this.piece = null;
        this.field.putVisible(piece);
        this.events.stuck(piece);
    }

    update(time, softDrop = Infinity) {
        const { piece } = this;
        if (!piece) {
            // The next piece is made on the next tick after a lock (0x580bd0).
            if (!this.over) this.next();
            return;
        }
        let fresh = false;
        if (!piece.active) {
            if (softDrop < Infinity) {
                // A held soft drop wakes the piece early (0x6594ce, 0x659512).
                piece.active = true;
                fresh = true;
            } else {
                this.freeze += time;
                if (this.freeze >= SPAWN_FREEZE) piece.active = true;
                return;
            }
        } else {
            fresh = this.fresh;
            this.fresh = false;
        }
        if (this.isDown()) {
            // 0x4e70f0 compares the matrix Y, which includes the rotation's box offset.
            const row = piece.top + piece.offsetY;
            if (!piece.grounded && row > piece.lowest) {
                piece.lowest = row;
                piece.ground = piece.delays = 0;
            } else {
                piece.ground += time;
                if (piece.ground >= LOCK_TIME || piece.delays >= MOST_DELAYS) return this.land();
            }
            piece.grounded = true;
            return;
        }
        piece.grounded = false;
        // Both rates use the same fall clock. SDF changes its period (0x6593a6).
        const step = Math.min(fallTime(itemLevel(this.level, this.fast, this.slow)), softDrop);
        this.fallen = fresh && softDrop < Infinity ? step : this.fallen + time;
        if (this.fallen < step) return;
        this.fallen = 0;                    // Tet4 discards the rest after one row
        const held = softDrop < Infinity;
        let dropped = 0;
        if (step) {
            if (this.down()) dropped = 1;
        } else {
            // 0x6593f7: a zero period drops a row, then at SDF 0 up to 31 more in this tick.
            for (let rows = 0; rows < 32 && this.down(); rows++) dropped++;
        }
        // Held Down gives one point for every row it drops (0x57cb49, 0x6593f7).
        if (held && dropped > 0) this.events.softDrop?.(dropped);
        return held;
    }

    isDown() {
        const { box, left, top } = this.piece;
        return !this.field.fits({ box, left, top: top + 1 });
    }

    down() {
        const { piece } = this;
        if (this.isDown()) return false;
        piece.top++;
        piece.rotated = false;
        this.events.moved();
        return true;
    }

    /** What a key does; false if it cannot be done. */
    act(action) {
        if (!this.piece) return false;
        switch (action) {
        case "left": return this.move(-1);
        case "right": return this.move(1);
        case "drop": return this.drop();
        case "clockwise": return this.turn(true);
        case "counterclockwise": return this.turn(false);
        case "hold": return this.hold();
        }
    }

    move(columns) {
        const { piece } = this, { box, left, top } = piece;
        if (!this.field.fits({ box, left: left + columns, top })) return false;
        piece.left += columns;
        piece.rotated = false;
        this.moved();
        return true;
    }

    turn(clockwise) {
        if (this.piece.type === TON10) return false;
        for (const { number, ...turned } of this.piece.turned(clockwise)) {
            if (!this.field.fits(turned)) continue;
            Object.assign(this.piece, turned);
            this.piece.rotated = true;
            this.moved(number + 1);
            return true;
        }
        // 0x4e6ae0 writes the failed kick index + 1 (5) for a failed CCW turn; CW keeps it.
        if (!clockwise) this.piece.turn = 5;
        return false;
    }

    /** Moves on the ground delay the landing, but not for ever. */
    moved(turn = undefined) {
        const { piece } = this;
        if (turn !== undefined) piece.turn = turn;
        this.events.moved();
        if (piece.grounded) {
            piece.delays = piece.delays < MOST_DELAYS ? piece.delays + 1 : LOCK_TIME;
            piece.ground = 0;
        }
    }

    hold() {
        const { holds } = this;
        const hasHeld = this.held !== null;
        if (!this.mayHold || hasHeld && holds.used >= holds.most) return false;
        const { type, happy } = this.piece;
        const box = this.piece.canonicalBox();
        const held = this.held, heldBox = this.heldBox, heldHappy = this.heldHappy;
        this.held = type;
        this.heldBox = box;
        this.heldHappy = !!happy;
        this.mayHold = false;
        if (!hasHeld) {
            // The first hold stores the piece and does not count (0x57c25e).
            this.next({ keepClock: true });
            this.mayHold = false;
            this.events.held();
            return true;
        }
        holds.used++;
        this.swapIn(held, heldBox, heldHappy);
        this.events.held();
        return true;
    }

    /** The held piece takes the current piece's place, keeping its freeze and fall clock. */
    swapIn(type, box, happy) {
        const old = this.piece, piece = this.piece = new Piece(type, box);
        if (happy) {
            piece.happy = true;
            piece.box = piece.box.map((cell) => cell === 0x2e ? cell : cell ? HAPPY_CELL : 0);
        }
        piece.rotation = 0;
        // A hold swap changes the existing matrix in place (0x4e6ec0); the queue
        // refresh in 57fd20 then clears the contact and lock counters (0x57fdbc).
        piece.turn = old.turn;
        piece.rotated = old.rotated;
        piece.lastFailX = old.lastFailX ?? 0;
        piece.active = old.active;
        piece.lowest = old.lowest;
        piece.grounded = old.grounded;
        if (this.field.fits(piece)) {
            piece.ground = 0;
            piece.delays = 0;
            return this.events.moved();
        }
        piece.ground = old.ground;
        piece.delays = old.delays;
        // 0x57fd20 ignores a blocked ten-tons spawn and skips its lock-counter reset.
        if (piece.type === TON10) return this.events.moved();
        this.piece = null;
        this.field.putVisible(piece);
        this.events.stuck(piece);
    }

    drop() {
        const { piece } = this, row = this.field.landing(piece);
        const rows = row - piece.top;
        // 0x58047a: (landing top - piece anchor y) + 1, even when already grounded.
        const hardRows = rows - (piece.offsetY ?? 1) + 1;
        // 0x58031f: the ten tons crush at its current anchor, not at the landing row.
        if (piece.type !== TON10) piece.top = row;
        this.land(rows, hardRows, true);
        return true;
    }

    land(rows = 0, hardRows = rows, hard = false) {
        const { piece, field, tally } = this;
        if (piece.type === TON10) {             // the ten tons crushes instead of staying
            this.piece = null;
            this.combo = 0;
            // 0x58046c still passes the hard-drop row count to 0x57da90 scoring.
            this.events.landed(piece, { rows, hardRows, hard, lines: [], spin: 0, combo: 0,
                                        kind: NOTHING, ton10: true });
            return;
        }
        // 0x580190 checks the landing row against the anchor; for T that means
        // a hard drop from above (rows > 0) never counts as a spin.
        const spin = rows === 0 ? field.spin(piece) : 0;
        this.piece = null;
        field.put(piece);
        const full = field.fullRows(), lines = full.length;
        const again = this.chain > 0, great = lines === 4 || lines && spin;
        if (great) this.chain++;
        else if (lines) this.chain = 0;
        this.combo = lines ? this.combo + 1 : 0;
        tally.lines += lines;
        tally.tetrises += lines === 4;
        tally.spins += !!spin;
        tally.combo = Math.max(tally.combo, this.combo - 1);
        tally.comboCount = Math.max(tally.comboCount ?? 0, this.combo);
        this.events.landed(piece, { rows, hardRows, hard, lines: full, spin,
                                    combo: this.combo, kind: kindOf(lines, spin, again) });
    }

    /** Garbage from below; the piece is pushed up if it is in its way. */
    rise(count, hole) {
        for (let line = 0; line < count; line++) {
            if (!this.riseRow(Array.from({ length: 10 }, (_, column) => column === hole ? 0 : 15))) return;
        }
        if (this.piece) this.events.moved();
    }

    /** One row from below, as CTetMatrix::vf08 (0x57f470) adds a LineUp row. */
    riseRow(row) {
        if (!this.field.riseRow(row)) return this.stop();
        if (this.piece) {
            let mask = this.field.collision(this.piece);
            if (mask & 2) {
                this.piece.top--;
                mask = this.field.collision(this.piece);
                if (mask & 1) return this.stop();
            }
        }
        return true;
    }

    stop() {
        this.piece = null;
        this.over = true;
        this.events.stuck(null);
    }

    /** Puts an item cell (item + 0x10) or a bomb (0x2e) into a random cell of the
     *  first next piece, as 0x4e6260 / 0x4e6e10 do. The Happy Cube takes none. */
    putCell(value, allowHappy = false) {
        const type = this.queue[0];
        if (type === undefined) return false;
        if (!allowHappy && (this.happyQueue[0] || this.happy?.(0))) return false;
        const box = Uint8Array.from((this.boxes[0] ?? new Piece(type).box) as ArrayLike<number>);
        const free = [];
        for (let at = 0; at < 16; at++) if (box[at] > 0 && box[at] < 0x0e) free.push(at);
        if (!free.length) return false;
        box[free[this.below(free.length)]] = value;
        this.boxes[0] = box;
        return true;
    }

    putItem(item) {
        return this.putCell(item + 0x10);
    }

    putBomb() {
        return this.putCell(0x2e, true);
    }

    /** Item 14: the first next piece becomes the ten tons. */
    makeTon10() {
        if (!this.queue.length) return;
        this.queue[0] = TON10;
        this.boxes[0] = null;
        this.happyQueue[0] = false;
    }

    boxAt(index) {
        return this.boxes[index] ?? null;
    }

    /** Change/switch throws the piece away and pulls the next one at once (0x580110 -> 57fd20). */
    discardPiece() {
        if (!this.piece) return;
        this.piece = null;
        this.next({ keepClock: true });
    }
}
