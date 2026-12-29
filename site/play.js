// One player's game: the pieces that come, what the keys do with them, how they fall and land.
//
//   const play = new Play(field, { seconds, level, landed, ... });
//   play.begin(); play.act("left"); play.update(milliseconds since the last time);

import { HIDDEN, Piece, fallTime, kindOf } from "./rules.js";

const [LOCK_TIME, MOST_DELAYS, SPAWN_DELAY] = [500, 15, 200];     // Tet4 0x4c0750
export const NEXT = 6;

export class Play {
    /** `events` has a function for each thing that happens: next, moved, held, landed, stuck. */
    constructor(field, events, holds = 5, { types = 7 } = {}) {
        this.field = field;
        this.events = events;
        this.holds = { used: 0, most: holds };
        this.types = types;                     // 7, or 11 in Painting
        this.level = 0;
        this.bag = [];
        this.queue = Array.from({ length: NEXT }, () => this.draw());
        this.held = null;
        this.spawn = 0;                         // milliseconds until the next piece comes
        this.combo = 0;                         // pieces that cleared lines, one after another
        this.chain = 0;                         // four lines or a turned T, the same
        this.tally = { lines: 0, sent: 0, tetrises: 0, spins: 0, combo: 0 };
    }

    /** All seven (or eleven), in any order, then all of them again. */
    draw() {
        if (!this.bag.length) this.bag = Array.from({ length: this.types }, (_, at) => at);
        return this.bag.splice(Math.floor(Math.random() * this.bag.length), 1)[0];
    }

    begin() {
        this.next();
    }

    next() {
        this.queue.push(this.draw());
        this.enter(this.queue.shift());
        if (this.piece) this.events.next?.();
        this.mayHold = true;
    }

    enter(type) {
        const piece = this.piece = new Piece(type);
        this.spawn = 0;
        this.fallen = 0;
        this.fresh = true;
        piece.lowest = -Infinity;
        piece.ground = piece.delays = 0;
        piece.grounded = false;
        if (this.field.fits(piece)) return this.events.moved();
        this.piece = null;
        this.field.put(piece);
        this.events.stuck(piece);
    }

    update(time, softDrop = Infinity) {
        const { piece } = this;
        if (!piece) {
            // The next piece comes 0.2 seconds after the last one locked (0x4c0750).
            if (this.spawn > 0) {
                this.spawn -= time;
                if (this.spawn <= 0) {
                    this.spawn = 0;
                    this.next();
                }
            }
            return;
        }
        const fresh = this.fresh;
        this.fresh = false;
        if (this.isDown()) {
            // First contact at a lower row starts a fresh lock delay (0x4e70f0).
            if (!piece.grounded && piece.top > piece.lowest) {
                piece.lowest = piece.top;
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
        const step = Math.min(fallTime(this.level), softDrop);
        // The launcher applies a held down key on the new piece's first update (0x6594ce).
        this.fallen = fresh && softDrop < Infinity ? step : this.fallen + time;
        if (this.fallen < step) return;
        this.fallen = 0;                    // Tet4 discards the rest after one row
        if (step) this.down();
        else {
            piece.top = this.field.landing(piece);
            piece.turn = 0;
            this.events.moved();
        }
        return softDrop < Infinity;
    }

    isDown() {
        const { box, left, top } = this.piece;
        return !this.field.fits({ box, left, top: top + 1 });
    }

    down() {
        const { piece } = this;
        if (this.isDown()) return false;
        piece.top++;
        piece.turn = 0;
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
        this.moved(0);
        return true;
    }

    turn(clockwise) {
        for (const { number, ...turned } of this.piece.turned(clockwise)) {
            if (!this.field.fits(turned)) continue;
            Object.assign(this.piece, turned);
            this.moved(number + 1);
            return true;
        }
        return false;
    }

    /** Moves on the ground delay the landing, but not for ever. */
    moved(turn) {
        const { piece } = this;
        piece.turn = turn;
        this.events.moved();
        if (piece.grounded && piece.delays < MOST_DELAYS) {
            piece.delays++;
            piece.ground = 0;
        }
    }

    hold() {
        const { holds } = this;
        if (!this.mayHold || holds.used >= holds.most) return false;
        const { type } = this.piece, held = this.held;
        this.held = type;
        holds.used++;
        this.mayHold = false;
        this.events.held();
        if (held === null) {
            this.next();
            this.mayHold = false;
        } else this.enter(held);
        return true;
    }

    drop() {
        const { piece } = this, row = this.field.landing(piece);
        const rows = row - piece.top;
        if (rows) piece.turn = 0;
        piece.top = row;
        this.land(rows);
        return true;
    }

    land(rows = 0) {
        const { piece, field, tally } = this, spin = field.spin(piece);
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
        this.events.landed(piece, { rows, lines: full, spin, combo: this.combo,
                                    kind: kindOf(lines, spin, again) });
        if (!this.over) this.spawn = SPAWN_DELAY;
    }

    /** Garbage from below; the piece is pushed up if it is in its way. */
    rise(count, hole) {
        for (let line = 0; line < count; line++) {
            if (!this.riseRow(Array.from({ length: 10 }, (_, column) => column === hole ? 0 : 15))) return;
        }
        if (this.piece) this.events.moved();
    }

    /** One row from below, as CTetMatrix_Survival::vf08 adds its pattern lines. */
    riseRow(row) {
        if (!this.field.riseRow(row)) return this.stop();
        if (this.piece) {
            while (!this.field.fits(this.piece)) {
                if (this.piece.top <= -HIDDEN) return this.stop();
                this.piece.top--;
            }
        }
        return true;
    }

    stop() {
        this.piece = null;
        this.over = true;
        this.events.stuck(null);
    }
}
