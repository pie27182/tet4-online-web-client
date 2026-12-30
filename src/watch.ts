// The fan patch uses the old speed button for watching. Only the server changes the seats.

import { HAPPY_CELL, HAPPY_FACE } from "./rules.ts";

const RETRY = 3000;
const [OWN, SEND_BOARD, WAITING, START_AGAIN, WATCHING, NEW_ROOM, BUTTON, ACK] =
    [2, 3, 4, 5, 6, 7, 8, 9];

export class Watch {
    [key: string]: any;
    constructor(room) {
        this.room = room;
        this.sequence = 0;
        this.reset();
    }

    reset() {
        clearInterval(this.timer);
        this.pending = this.watching = this.waiting = 0;
        this.own = false;
    }

    watches(seat) {
        return !!(this.watching & (1 << seat));
    }

    toggle() {
        if (this.pending || !this.room.me) return;
        const sequence = this.sequence = this.sequence % 255 + 1;
        const value = Number(!this.own);
        const send = () => this.room.send("Room_OrderTypeSetSpeedLevelTetris",
                                         { kind: BUTTON, value, sequence });
        this.pending = sequence;
        this.timer = setInterval(send, RETRY);
        send();
        this.room.drawButtons();
    }

    receive({ kind, seat, value, sequence }) {
        const { room } = this;
        switch (kind) {
        case NEW_ROOM: this.reset(); return;
        case ACK:
            if (sequence !== this.pending) return;
            clearInterval(this.timer);
            this.pending = 0;
            break;
        case OWN:
            this.own = !!value;
            if (this.own && room.practising) room.finish();
            break;
        case WATCHING: this.watching = seat; break;
        case WAITING:
            this.waiting = seat;
            room.inGame = !!value;
            break;
        case START_AGAIN: room.starting = false; break;
        case SEND_BOARD:
            if (seat === room.seat && room.playing.includes(room.me)) room.share(value);
            return;
        default: return;
        }
        room.drawButtons();
    }

    draw() {
        const { room } = this, { screen } = room;
        screen.show("spectating_self", this.own);
        screen.show("waiting_self", !this.own && !!(this.waiting & (1 << room.seat)));
        for (let at = 0; at < 5; at++) {
            const seat = at < room.seat ? at : at + 1;
            screen.show(`spectating${at}`, !!room.members[seat] && this.watches(seat));
        }
    }
}

/** A player's state and field, for the one in the seat `to`. */
const plain = (cells: Uint8Array): Uint8Array => {
    if (!cells.some((cell) => cell === HAPPY_CELL || cell === HAPPY_FACE)) return cells;
    const copy = Uint8Array.from(cells);
    for (let at = 0; at < copy.length; at++) {
        if (copy[at] === HAPPY_CELL || copy[at] === HAPPY_FACE) copy[at] = 3;
    }
    return copy;
};

export function snapshot(member: any, to: any, playing: any, inGame: any) {
    const { field, team, rank = 255, lines, combo = 0, items = [] } = member;
    const slots = new Uint8Array(12);
    const list = Array.from((items ?? []) as Iterable<number>).slice(0, 12);
    slots.set(list);
    return {
        _1: Number(playing), _2: Number(inGame), _3: team, _4: list.length, to,
        _6: slots,                          // the twelve item slots
        _7: playing ? plain(field.cells.subarray(200)) : new Uint8Array(200),
        _8: playing ? plain(field.cells.subarray(0, 200)) : new Uint8Array(200),
        _11: rank, _12: lines, _13: combo,
    };
}
