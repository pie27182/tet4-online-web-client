// Multi-finger touch recogniser for phone play. No DOM access, so all timing,
// distance and multi-touch rules are unit-testable in Node.
//
// One pointer may drag sideways while another drags down, and one or more other
// fingers may tap the fixed left/right halves to rotate at the same time.
// Sideways and downward components of a diagonal drag work simultaneously;
// a fast vertical flick ignores any sideways drift (pure hard drop/hold).
//
// Refinements are deliberately tiny so the feel stays the same:
// - Touch slop only absorbs a few pixels of finger jitter; crossing it keeps
//   the full displacement, so drags start at the same distance as before.
// - Gesture disambiguation locks a fast vertical flick and keeps soft drop out
//   of it. A vertically dominant fast approach buffers horizontal steps until
//   the gesture is known not to be a flick, so a hard drop cannot shift the
//   piece diagonally.
// - Intent prediction ignores a lift-off pause and keeps the recent velocity
//   when the pointerup event arrives a few ms after the last move.
//
// Distances and speeds are derived from the viewport's short side (bounded in
// CSS pixels) so a gesture feels the same on a small phone and a tablet instead
// of shrinking with the scaled game field.

export type TouchAction = "left" | "right" | "clockwise" | "counterclockwise" | "drop" | "hold";

export interface TouchRect {
    left: number; top: number; width: number; height: number;
}

export interface TouchGestureHandlers {
    action(action: TouchAction): void;
    soft(down: boolean): void;
}

export interface TouchMetrics {
    unit: number;
    tapDistance: number;
    tapTime: number;
    touchSlop: number;
    columnDistance: number;
    softStart: number;
    softStop: number;
    hardDropDistance: number;
    hardDropSpeed: number;
    holdDistance: number;
    holdSpeed: number;
}

interface Sample { x: number; y: number; t: number; }

interface PointerState {
    id: number;
    startX: number; startY: number; startTime: number;
    x: number; y: number;
    horizontalDrag: number;
    tapValid: boolean;
    softDown: boolean;
    taps: boolean;
    consumed: boolean;
    moved: boolean;
    /** Tiny movement below touchSlop is ignored without losing real drag distance. */
    slopPassed: boolean;
    velocityY: number;
    // Horizontal steps that arrived while a vertical flick looked likely. They
    // are emitted if the gesture turns out to be a drag, and discarded if a
    // hard drop/hold takes over, preventing diagonal shifts on flicks.
    pending: ("left" | "right")[];
    // A fast vertical flick locks out horizontal steps and soft drop until
    // release, so an accidental sideways drift does not move the piece and the
    // flick does not start soft drop before the drop/hold.
    flick: "drop" | "hold" | null;
    samples: Sample[];
}

const RELEASE_WINDOW = 100;            // ms of recent movement used for flick velocity
const RELEASE_PAUSE = 32;              // rest longer than this before lifting cancels a flick
const AXIS_BIAS = 0.75;                // vertical intent must be this much stronger than drift

/** Comfortable gesture distances for a viewport. The short side sets the unit
 *  (24..44 CSS px): small phones use the lower bound, tablets the upper one. */
export function gestureMetrics(width: number, height: number): TouchMetrics {
    const shortSide = Math.max(1, Math.min(width, height));
    const unit = Math.max(24, Math.min(44, shortSide * 0.075));
    return {
        unit,
        tapDistance: Math.max(8, unit * 0.32),  // a tap may wobble a little
        tapTime: 450,                           // ms; a long press is not a tap
        touchSlop: Math.max(2, Math.min(5, unit * 0.1)), // tiny finger-jitter dead zone
        columnDistance: Math.max(12, unit * 0.55), // drag per column of movement
        softStart: unit * 0.85,                 // deliberate downward drag starts soft drop
        softStop: unit * 0.35,                  // moving back near the start stops it
        hardDropDistance: unit * 1.6,           // a deliberate downward flick
        hardDropSpeed: unit * 0.020,            // CSS px/ms, quick and aggressive
        holdDistance: unit * 1.5,               // a deliberate upward flick
        holdSpeed: unit * 0.015,                // CSS px/ms
    };
}

export class TouchGesture {
    handlers: TouchGestureHandlers;
    private metrics: TouchMetrics;
    private pointers = new Map<number, PointerState>();
    private softActive = false;
    private splitCenter = 0;

    constructor(handlers: TouchGestureHandlers, metrics: TouchMetrics = gestureMetrics(844, 390)) {
        this.handlers = handlers;
        this.metrics = metrics;
    }

    setMetrics(metrics: TouchMetrics) {
        this.metrics = metrics;
    }

    get pointerCount() {
        return this.pointers.size;
    }

    has(pointerId: number) {
        return this.pointers.has(pointerId);
    }

    /** New piece spawned: reset horizontal leftovers and any pending flick. */
    pieceChanged() {
        for (const pointer of this.pointers.values()) {
            pointer.horizontalDrag = 0;
            pointer.moved = false;
            pointer.flick = null;
            pointer.slopPassed = true;
            pointer.velocityY = 0;
            pointer.pending.length = 0;
        }
    }

    down(pointerId: number, clientX: number, clientY: number, time: number,
         rect: TouchRect, { taps = true } = {}) {
        if (this.pointers.has(pointerId)) return false;
        if (this.pointers.size === 0) {
            this.splitCenter = rect.left + rect.width / 2;
        }
        this.pointers.set(pointerId, {
            id: pointerId,
            startX: clientX, startY: clientY, startTime: time,
            x: clientX, y: clientY,
            horizontalDrag: 0,
            tapValid: taps,
            softDown: false,
            taps,
            consumed: false,
            moved: false,
            slopPassed: false,
            velocityY: 0,
            pending: [],
            flick: null,
            samples: [{ x: clientX, y: clientY, t: time }],
        });
        return true;
    }

    move(pointerId: number, clientX: number, clientY: number, time: number) {
        const p = this.pointers.get(pointerId);
        if (!p) return;
        const dx = clientX - p.x;
        p.x = clientX; p.y = clientY;
        this.addSample(p, clientX, clientY, time);

        const rx = clientX - p.startX, ry = clientY - p.startY;
        if (!p.slopPassed) {
            if (Math.max(Math.abs(rx), Math.abs(ry)) <= this.metrics.touchSlop) return;
            p.slopPassed = true;
            // Keep the full displacement from the start so the first column
            // still moves at exactly the same distance, without a jump/stick.
            p.horizontalDrag = rx;
        } else if (dx) {
            p.horizontalDrag += dx;
        }
        if (Math.abs(rx) > this.metrics.tapDistance || Math.abs(ry) > this.metrics.tapDistance) {
            p.tapValid = false;
            p.consumed = true;
        }
        const velocityY = p.velocityY = this.verticalVelocity(p);
        if (!p.flick) {
            // Start buffering horizontal movement as soon as the pointer looks
            // like a deliberate vertical flick. The check happens before any
            // horizontal step, so even the first diagonal event stays pure.
            const verticalEnough = Math.abs(ry) >= this.metrics.softStop &&
                Math.abs(ry) >= Math.abs(rx) * 0.6;
            if (verticalEnough && ry > 0 &&
                velocityY >= this.metrics.hardDropSpeed * 0.6) {
                p.flick = "drop";
            } else if (verticalEnough && ry < 0 &&
                       -velocityY >= this.metrics.holdSpeed * 0.6) {
                p.flick = "hold";
            }
        } else if (p.flick === "drop" &&
                   velocityY < this.metrics.hardDropSpeed * 0.25) {
            p.flick = null;             // slowed down or held still: not a flick
        } else if (p.flick === "hold" &&
                   -velocityY < this.metrics.holdSpeed * 0.25) {
            p.flick = null;
        }
        // Horizontal and vertical components are independent: a diagonal drag
        // moves sideways and soft drops at the same time. A predicted vertical
        // flick is pure: no sideways steps and no soft-drop bubbling/scoring.
        if (p.flick) {
            p.pending.length = 0;
            if (p.softDown) {
                p.softDown = false;
                this.syncSoft();
            }
            return;
        }
        const verticalDominant = Math.abs(ry) >= Math.abs(rx) * AXIS_BIAS;
        const verticalPressure = verticalDominant && !p.softDown &&
            (velocityY >= this.metrics.hardDropSpeed * 0.35 ||
             -velocityY >= this.metrics.holdSpeed * 0.35);
        if (p.pending.length && !verticalPressure) this.flushPending(p);
        this.drainHorizontal(p, verticalPressure);
        let startedSoft = false;
        if (!p.softDown && ry >= this.metrics.softStart &&
            ry >= Math.abs(rx) * AXIS_BIAS) {
            p.softDown = true;
            p.consumed = true;
            startedSoft = true;
            this.syncSoft();
        } else if (p.softDown && ry <= this.metrics.softStop) {
            p.softDown = false;
            this.syncSoft();
        }
        if (startedSoft) this.flushPending(p);
    }

    /** Returns true when this pointer was consumed as a gesture (so a click that
     *  started on a button must be swallowed). A plain button tap returns false. */
    up(pointerId: number, clientX: number, clientY: number, time: number, cancelled = false) {
        const p = this.pointers.get(pointerId);
        if (!p) return false;
        if (cancelled) {
            p.softDown = false;
            this.pointers.delete(pointerId);
            this.syncSoft();
            return false;
        }
        const dx = clientX - p.startX, dy = clientY - p.startY;
        const last = p.samples[p.samples.length - 1];
        const pause = last ? time - last.t : 0;
        let velocityY = 0;
        if (pause <= RELEASE_PAUSE) {
            // Intent prediction: a pointerup a few ms after the last move is
            // still part of the same flick, so do not let the duplicate final
            // sample dilute its velocity. A resting finger (longer pause) has
            // no flick velocity at all.
            if (!last || last.x !== clientX || last.y !== clientY) {
                this.addSample(p, clientX, clientY, time);
            } else {
                const cutoff = time - RELEASE_WINDOW;
                while (p.samples.length > 1 && p.samples[0].t < cutoff) p.samples.shift();
            }
            velocityY = this.verticalVelocity(p);
        }
        const duration = time - p.startTime;
        const tap = p.taps && p.tapValid && duration <= this.metrics.tapTime &&
            Math.abs(dx) <= this.metrics.tapDistance && Math.abs(dy) <= this.metrics.tapDistance;
        const verticalDominant = Math.abs(dy) >= Math.abs(dx) * AXIS_BIAS;
        const hardDrop = dy > 0 && verticalDominant && dy >= this.metrics.hardDropDistance &&
            velocityY >= this.metrics.hardDropSpeed;
        const hold = !hardDrop && dy < 0 && verticalDominant &&
            -dy >= this.metrics.holdDistance && -velocityY >= this.metrics.holdSpeed;
        if (hardDrop || hold) {
            p.horizontalDrag = 0;       // pure drop / hold: discard sideways drift
            p.pending.length = 0;
        } else {
            this.flushPending(p);
            if (p.horizontalDrag) this.drainHorizontal(p); // a slowed flick was a drag
            if (!p.moved && Math.abs(dx) > this.metrics.tapDistance &&
                Math.abs(dx) > Math.abs(dy)) {
                // A short horizontal swipe still moves one column.
                this.handlers.action(dx > 0 ? "right" : "left");
                p.moved = true;
                p.consumed = true;
            }
        }
        p.softDown = false;
        this.pointers.delete(pointerId);
        this.syncSoft();
        if (tap) {
            this.rotate(clientX);
            return true;
        }
        let acted = false;
        if (hardDrop) {
            this.handlers.action("drop");
            acted = true;
        } else if (hold) {
            this.handlers.action("hold");
            acted = true;
        }
        const dragged = p.consumed || Math.abs(dx) > this.metrics.tapDistance ||
            Math.abs(dy) > this.metrics.tapDistance;
        return dragged || acted;
    }

    cancelAll() {
        if (this.pointers.size) {
            for (const p of this.pointers.values()) p.softDown = false;
            this.pointers.clear();
        }
        this.syncSoft();
    }

    private rotate(clientX: number) {
        if (clientX >= this.splitCenter) this.handlers.action("clockwise");
        else this.handlers.action("counterclockwise");
    }

    private addSample(p: PointerState, x: number, y: number, time: number) {
        p.samples.push({ x, y, t: time });
        const cutoff = time - RELEASE_WINDOW;
        while (p.samples.length > 1 && p.samples[0].t < cutoff) p.samples.shift();
    }

    private verticalVelocity(p: PointerState) {
        if (p.samples.length < 2) return 0;
        const first = p.samples[0], last = p.samples[p.samples.length - 1];
        const dt = last.t - first.t;
        return dt > 0 ? (last.y - first.y) / dt : 0;
    }

    private flushPending(p: PointerState) {
        if (!p.pending.length) return;
        for (const action of p.pending) this.handlers.action(action);
        p.pending.length = 0;
    }

    private drainHorizontal(p: PointerState, defer = false) {
        const step = this.metrics.columnDistance;
        const emit = (action: "left" | "right") => {
            p.consumed = true;
            p.moved = true;
            if (defer) p.pending.push(action);
            else this.handlers.action(action);
        };
        while (p.horizontalDrag >= step) {
            p.horizontalDrag -= step;
            emit("right");
        }
        while (p.horizontalDrag <= -step) {
            p.horizontalDrag += step;
            emit("left");
        }
    }

    private syncSoft() {
        let wanted = false;
        for (const p of this.pointers.values()) {
            if (p.softDown) { wanted = true; break; }
        }
        if (wanted === this.softActive) return;
        this.softActive = wanted;
        this.handlers.soft(wanted);
    }
}
