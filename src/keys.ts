// The keys of a game. Those held down act again and again, as in the original: left and right
// after a while, the one pressed last. Down changes the fall interval while held.

const KEYS = {
    ArrowLeft: "left", ArrowRight: "right", ArrowDown: "down", Space: "drop",
    ArrowUp: "clockwise", KeyX: "clockwise",
    KeyZ: "counterclockwise", ControlLeft: "counterclockwise", ControlRight: "counterclockwise",
    ShiftLeft: "hold", ShiftRight: "hold", KeyC: "hold",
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
export const SPEEDS = { das: 145, arr: 33, sdf: 33 };       // desktop launcher defaults, in milliseconds

export const ownKeys = (action) => Object.keys(KEYS).filter((code) => KEYS[code] === action);

export class Keys {
    act: (action: string) => any;
    options: any;
    held: [string, string][];
    repeats: Map<string, number>;
    repeating: Set<string>;
    suppressed: Set<string>;
    onSoftDrop?: () => void;
    downTimer: number;
    downRepeating: boolean;

    /** `act` does what a key means, and tells if that was possible. */
    constructor(act: (action: string) => any, options: any = {}) {
        this.act = act;
        this.options = options;
        this.held = [];                     // [key, action], the last pressed at the end
        this.repeats = new Map();           // by action: milliseconds until the next time
        this.repeating = new Set();         // actions that have passed DAS
        this.suppressed = new Set();        // held keys whose auto-repeat waits for a new press
        this.downTimer = 0;
        this.downRepeating = false;
    }

    /** The player's own keys (keys-window.js) take the place of the original's; the number pad
     *  keeps its meaning where it has no other. */
    action(code) {
        const { numpad = 0, reverse, keys } = this.options;
        const own = keys && Object.keys(keys).find((action) => keys[action].includes(code));
        const action = own || ((keys && !code.startsWith("Numpad") ? undefined : KEYS[code]) ?? NUMPAD[numpad][code]);
        return reverse && REVERSED[action] || action;
    }

    /** From the first time to the second, and from each to the next. */
    times() {
        const { das, arr } = this.options.speeds ?? SPEEDS;
        return [das ?? SPEEDS.das, arr ?? SPEEDS.arr];
    }

    /** The launcher's SDF, the gravity threshold while down is held (0x6593a6). The 10 ms floor in
     *  0x659370 belongs to the key's own repeat event, not to gravity. */
    softDrop() {
        if (!this.held.some(([, action]) => action === "down")) return;
        return this.options.speeds?.sdf ?? SPEEDS.sdf;
    }

    /** True if the key belongs to the game. */
    press({ code, repeat }) {
        const action = this.action(code);
        if (!action || repeat) return !!action;
        this.pressAction(action, code);
        return true;
    }

    /** Press an action directly (touch soft drop bypasses custom key bindings). */
    pressAction(action, key) {
        this.suppressed.delete(key);
        this.held.push([key, action]);
        const das = this.times()[0];
        if (action === "left" || action === "right") {
            this.repeats.set(action, das);
            this.repeating.delete(action);
        }
        if (action === "down") {
            // Action 4: The launcher's 0x659370 waits 0x1c ms before the first repeat.
            this.downTimer = 0x1c;
            this.downRepeating = false;
            this.onSoftDrop?.();
        } else {
            // Launcher hook 0x6595c4 sends left/right twelve times when DAS is 0.
            const count = (action === "left" || action === "right") && das === 0 ? 12 : 1;
            for (let at = 0; at < count; at++) this.act(action);
        }
        return true;
    }

    release({ code }) {
        this.releaseAction(code);
    }

    releaseAction(key) {
        this.suppressed.delete(key);
        const before = this.sideways();
        this.held = this.held.filter(([held]) => held !== key);
        const side = this.sideways();
        if (side && side !== before) {
            this.repeats.set(side, this.times()[0]);
            this.repeating.delete(side);
        }
        if (!this.held.some(([, action]) => action === "down")) {
            this.downTimer = 0;
            this.downRepeating = false;
        }
    }

    releaseAll() {
        this.held = [];
        this.repeating.clear();
        this.suppressed.clear();
        this.downTimer = 0;
        this.downRepeating = false;
    }

    /** The matrix calls 0x4c99d0 when no polyomino is active: every held key stops
     *  auto-repeating until it is released and pressed again. The held state itself
     *  remains, so SDF gravity still sees the down key (0x6593a6). */
    suppressRepeats() {
        for (const [key] of this.held) this.suppressed.add(key);
    }

    sidewaysEntry() {
        return this.held.findLast(([, action]) => action === "left" || action === "right");
    }

    sideways() {
        return this.sidewaysEntry()?.[1];
    }

    update(time) {
        const downHeld = this.held.some(([key, action]) => action === "down" && !this.suppressed.has(key));
        if (this.onSoftDrop && downHeld) {
            this.downTimer -= time;
            if (this.downTimer <= 0) {
                this.onSoftDrop();
                const interval = Math.max(this.options.speeds?.sdf ?? SPEEDS.sdf, 10);
                if (!this.downRepeating) {
                    // 0x4c8ca0 first transition stores the current time; repeats use the ARR.
                    this.downRepeating = true;
                    this.downTimer = interval;
                } else {
                    const overshoot = -this.downTimer;
                    this.downTimer = interval - (overshoot % interval);
                }
            }
        }
        const side = this.sidewaysEntry();
        if (!side || this.suppressed.has(side[0])) return;
        const action = side[1];
        const [das, interval] = this.times();
        let left = (this.repeats.get(action) ?? das) - time;
        if (left > 0) {
            this.repeats.set(action, left);
            return;
        }
        const repeating = this.repeating.has(action);
        this.act(action);                   // Desktop emits at most one repeat per input update.
        if (!repeating) {
            // 0x4c8ca0 / 0x659650: the DAS repeat sets its next start to the current time.
            this.repeating.add(action);
            this.repeats.set(action, interval);
            return;
        }
        if (!interval) {
            this.repeats.set(action, 0);
            return;
        }
        const overshoot = -left;
        this.repeats.set(action, interval - (overshoot % interval));
    }
}
