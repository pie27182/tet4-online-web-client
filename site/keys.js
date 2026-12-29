// The keys of a game. Those held down act again and again, as in the original: left and right
// after a while, the one pressed last; down at once, but not on into the next piece.

const KEYS = {
    ArrowLeft: "left", ArrowRight: "right", ArrowDown: "down", Space: "drop",
    ArrowUp: "clockwise", KeyX: "clockwise", End: "clockwise", PageUp: "clockwise",
    KeyZ: "counterclockwise", ControlLeft: "counterclockwise", ControlRight: "counterclockwise",
    Home: "counterclockwise", PageDown: "counterclockwise",
    ShiftLeft: "hold", ShiftRight: "hold", KeyC: "hold", Insert: "hold",
    Numpad9: "clockwise", Numpad7: "counterclockwise",
};
const PAD = {
    Numpad0: "hold", Numpad1: "clockwise", Numpad2: "down", Numpad3: "counterclockwise",
    Numpad4: "left", Numpad6: "right",
};
const NUMPAD = [
    { ...PAD, Numpad5: "counterclockwise", Numpad8: "clockwise" },
    { ...PAD, Numpad5: "clockwise", Numpad8: "drop" },
    {},                                     // C reserves 1–6 for items
];
const REVERSED = { clockwise: "counterclockwise", counterclockwise: "clockwise" };
export const SPEEDS = { das: 145, arr: 33, sdf: 33 };       // the original's, in milliseconds
const FIRST_DOWN = 28;                      // soft drop: from the press until the second row

export const ownKeys = (action) => Object.keys(KEYS).filter((code) => KEYS[code] === action);

export class Keys {
    /** `act` does what a key means, and tells if that was possible. */
    constructor(act, options = {}) {
        this.act = act;
        this.options = options;
        this.held = [];                     // [key, action], the last pressed at the end
        this.repeats = new Map();           // by action: milliseconds until the next time
    }

    /** The player's own keys (keys-window.js) take the place of the original's; the number pad
     *  keeps its meaning where it has no other. */
    action(code) {
        const { numpad = 0, reverse, keys } = this.options;
        const own = keys && Object.keys(keys).find((action) => keys[action].includes(code));
        if (own) return own;
        const action = (keys && !code.startsWith("Numpad") ? undefined : KEYS[code]) ?? NUMPAD[numpad][code];
        return reverse && REVERSED[action] || action;
    }

    /** From the first time to the second, and from each to the next. */
    times(action) {
        const { das, arr, sdf } = { ...SPEEDS, ...this.options.speeds };
        return action === "down" ? [Math.min(FIRST_DOWN, sdf), sdf] : [das, arr];
    }

    /** True if the key belongs to the game. */
    press({ code, repeat }) {
        const action = this.action(code);
        if (!action || repeat) return !!action;
        this.held.push([code, action]);
        if (["left", "right", "down"].includes(action)) this.repeats.set(action, this.times(action)[0]);
        this.act(action);
        return true;
    }

    release({ code }) {
        const before = this.sideways();
        this.held = this.held.filter(([key]) => key !== code);
        const side = this.sideways();
        if (side && side !== before) this.repeats.set(side, this.times(side)[0]);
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
        if (!this.held.length) return;
        for (const action of [this.sideways(), this.held.find(([, one]) => one === "down")?.[1]]) {
            if (!action) continue;
            let left = this.repeats.get(action) - time;
            while (left <= 0) {
                const step = this.times(action)[1], done = this.act(action);
                left += step;
                if (!step && !done) left = 1;           // at the wall, or on the ground
                if (!this.held.some(([, one]) => one === action)) return;   // a new piece
            }
            this.repeats.set(action, left);
        }
    }
}
