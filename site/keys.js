// The keys of a game. Those held down act again and again, as in the original: left and right
// after a while, the one pressed last; down at once, but not on into the next piece.

const KEYS = {
    ArrowLeft: "left", ArrowRight: "right", ArrowDown: "down", Space: "drop",
    ArrowUp: "clockwise", KeyX: "clockwise", End: "clockwise", PageUp: "clockwise",
    ControlLeft: "counterclockwise", ControlRight: "counterclockwise", KeyZ: "counterclockwise",
    Home: "counterclockwise", PageDown: "counterclockwise",
    ShiftLeft: "hold", ShiftRight: "hold", KeyC: "hold", Insert: "hold",
    Numpad4: "left", Numpad6: "right", Numpad2: "down", Numpad0: "hold",
    Numpad1: "clockwise", Numpad8: "clockwise", Numpad9: "clockwise",
    Numpad3: "counterclockwise", Numpad5: "counterclockwise", Numpad7: "counterclockwise",
};
const TIMES = { left: [145, 33], right: [145, 33], down: [28, 33] };    // to the second, the next

export class Keys {
    constructor(act) {
        this.act = act;
        this.held = [];                     // [key, action], the last pressed at the end
        this.repeats = new Map();           // by action: milliseconds until the next time
    }

    /** True if the key belongs to the game. */
    press({ code, repeat }) {
        const action = KEYS[code];
        if (!action || repeat) return !!action;
        this.held.push([code, action]);
        if (action in TIMES) this.repeats.set(action, TIMES[action][0]);
        this.act(action);
        return true;
    }

    release({ code }) {
        const before = this.sideways();
        this.held = this.held.filter(([key]) => key !== code);
        const side = this.sideways();
        if (side && side !== before) this.repeats.set(side, TIMES[side][0]);
    }

    releaseAll() {
        this.held = [];
    }

    sideways() {
        return this.held.findLast(([, action]) => action === "left" || action === "right")?.[1];
    }

    /** A new piece: down has to be pressed again. */
    newPiece() {
        this.held = this.held.filter(([, action]) => action !== "down");
    }

    update(time) {
        for (const action of [this.sideways(), this.held.find(([, one]) => one === "down")?.[1]]) {
            if (!action) continue;
            let left = this.repeats.get(action) - time;
            while (left <= 0) {
                left += TIMES[action][1];
                this.act(action);
                if (!this.held.some(([, one]) => one === action)) return;   // a new piece
            }
            this.repeats.set(action, left);
        }
    }
}
