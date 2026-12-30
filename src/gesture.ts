// Multi-finger touch recogniser for phone play. No DOM access, so all timing,
// distance and multi-touch rules are unit-testable in Node.
//
// One pointer may drag sideways while another drags down, and one or more other
// fingers may tap the fixed left/right halves to rotate at the same time.
// Sideways and downward components of a diagonal drag work simultaneously;
// a fast vertical flick ignores any sideways drift (pure hard drop/hold).
//
// Gesture disambiguation / intent prediction / touch slop:
// - A touch stays undecided inside a small slop radius. Jitter there does not
//   move the piece, start a soft drop or cancel a tap; crossing the slop commits
//   the touch to a gesture and cancels the tap so a missed drag never rotates.
// - As soon as a fast, vertically dominant movement appears, the recogniser
//   predicts a hard-drop/hold flick and locks out horizontal movement and soft
//   drop, so the flick cannot leak sideways steps or award soft-drop rows/sound.
// - On release, recent vertical velocity is projected a few milliseconds ahead
//   to compensate for finger-lift/event latency. A quick deliberate flick just
//   short of the full distance still registers; a slow drag or a held-still
//   finger does not.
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
    intentLead: number;
}

interface Sample { x: number; y: number; t: number; }

interface PointerState {
    id: number;
    startX: number; startY: number; startTime: number;
    x: number; y: number;
    lastTime: number;
    horizontalDrag: number;
    tapValid: boolean;
    softDown: boolean;
    taps: boolean;
    consumed: boolean;
    moved: boolean;
    /** False until movement leaves the touch-slop radius. */
    active: boolean;
    // A fast vertical flick locks out horizontal steps and soft drop until
    // release, so an accidental sideways drift does not move the piece and the
    // flick does not start bubbling / soft-drop scoring before the drop.
    flick: "drop" | "hold" | null;
    samples: Sample[];
}

const RELEASE_WINDOW = 100;            // ms of recent movement used for flick velocity
const VERTICAL_DOMINANCE = 1.0;        // vertical flick must be at least as long as sideways drift
const RELEASE_DOMINANCE = 0.75;        // vertical component must dominate at release
const FLICK_ARM_SPEED = 0.5;           // fraction of the flick speed that predicts intent
const FLICK_KEEP_SPEED = 0.25;         // flick is cancelled when it slows below this fraction
const FLICK_MIN_DISTANCE = 0.65;       // with velocity prediction, this much travel is enough
const TAP_TIME = 350;                  // ms; a resting/long press is not a tap

/** Comfortable gesture distances for a viewport. The short side sets the unit
 *  (24..44 CSS px): small phones use the lower bound, tablets the upper one. */
export function gestureMetrics(width: number, height: number): TouchMetrics {
    const shortSide = Math.max(1, Math.min(width, height));
    const unit = Math.max(24, Math.min(44, shortSide * 0.075));
    return {
        unit,
        tapDistance: Math.max(8, unit * 0.32),  // a tap may wobble a little
        tapTime: TAP_TIME,
        touchSlop: Math.max(4, unit * 0.16),    // ignored movement before a gesture commits
        columnDistance: Math.max(12, unit * 0.55), // drag per column of movement
        softStart: unit * 0.7,                  // downward component that starts soft drop
        softStop: unit * 0.35,                  // moving back near the start stops it
        hardDropDistance: unit * 1.6,           // a deliberate downward flick
        hardDropSpeed: unit * 0.020,            // CSS px/ms, quick and aggressive
        holdDistance: unit * 1.5,               // a deliberate upward flick
        holdSpeed: unit * 0.015,                // CSS px/ms
        intentLead: 20,                         // ms of velocity projected at release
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

    /** New piece spawned: rebase each active finger at its current point and
     *  discard sideways leftovers and any pending flick. Soft drop stays held
     *  like a held Down key, but leftover motion must not move the new piece. */
    pieceChanged() {
        for (const pointer of this.pointers.values()) {
            pointer.startX = pointer.x;
            pointer.startY = pointer.y;
            pointer.horizontalDrag = 0;
            pointer.moved = true;
            pointer.active = false;
            pointer.tapValid = false;
            pointer.flick = null;
            pointer.samples = [{ x: pointer.x, y: pointer.y, t: pointer.lastTime }];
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
            x: clientX, y: clientY, lastTime: time,
            horizontalDrag: 0,
            tapValid: taps,
            softDown: false,
            taps,
            consumed: false,
            moved: false,
            active: false,
            flick: null,
            samples: [{ x: clientX, y: clientY, t: time }],
        });
        return true;
    }

    move(pointerId: number, clientX: number, clientY: number, time: number) {
        const p = this.pointers.get(pointerId);
        if (!p) return;
        const dx = clientX - p.x;
        p.x = clientX; p.y = clientY; p.lastTime = time;
        this.addSample(p, clientX, clientY, time);

        const rx = clientX - p.startX, ry = clientY - p.startY;
        if (!p.active) {
            // Touch slop / mistouch prevention: micro-jitter while resting stays
            // a tap candidate and produces no movement or soft drop.
            if (Math.max(Math.abs(rx), Math.abs(ry)) <= this.metrics.touchSlop) return;
            p.active = true;
            p.tapValid = false;
            p.consumed = true;
        }
        if (dx) p.horizontalDrag += dx;

        const velocityY = this.verticalVelocity(p);
        const projectedY = ry + velocityY * this.metrics.intentLead;
        if (!p.flick) {
            // Gesture disambiguation: only a fast, vertically dominant movement
            // predicts a flick. Once predicted, horizontal and soft drop are
            // held back so a drop/hold is pure.
            const verticalDominant = Math.abs(ry) >= Math.abs(rx) * VERTICAL_DOMINANCE;
            const farEnough = Math.abs(ry) >= this.metrics.softStop;
            if (verticalDominant && farEnough && ry > 0 &&
                velocityY >= this.metrics.hardDropSpeed * FLICK_ARM_SPEED &&
                projectedY >= this.metrics.softStart) {
                p.flick = "drop";
            } else if (verticalDominant && farEnough && ry < 0 &&
                       -velocityY >= this.metrics.holdSpeed * FLICK_ARM_SPEED &&
                       -projectedY >= this.metrics.softStart) {
                p.flick = "hold";
            }
        } else if (p.flick === "drop" &&
                   (velocityY < this.metrics.hardDropSpeed * FLICK_KEEP_SPEED || ry <= 0)) {
            p.flick = null;             // slowed down, held still or turned around
        } else if (p.flick === "hold" &&
                   (-velocityY < this.metrics.holdSpeed * FLICK_KEEP_SPEED || ry >= 0)) {
            p.flick = null;
        }
        if (p.flick) {
            // A predicted flick cancels any soft drop that was starting so the
            // hard drop does not also bubble or award soft-drop rows.
            if (p.softDown) {
                p.softDown = false;
                this.syncSoft();
            }
            return;
        }
        // Horizontal and vertical components are independent: a diagonal drag
        // moves sideways and soft drops at the same time, except during a
        // vertical flick whose sideways drift is discarded on release.
        this.drainHorizontal(p);
        if (!p.softDown && ry >= this.metrics.softStart) {
            p.softDown = true;
            p.consumed = true;
            this.syncSoft();
        } else if (p.softDown && ry <= this.metrics.softStop) {
            p.softDown = false;
            this.syncSoft();
        }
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
        // Include any movement carried only by the pointerup event.
        const step = clientX - p.x;
        if (step) p.horizontalDrag += step;
        p.x = clientX; p.y = clientY; p.lastTime = time;
        this.addSample(p, clientX, clientY, time);
        if (!p.active && Math.max(Math.abs(dx), Math.abs(dy)) > this.metrics.touchSlop) {
            p.active = true;
            p.tapValid = false;
            p.consumed = true;
        }

        const velocityY = this.verticalVelocity(p);
        const projectedY = dy + velocityY * this.metrics.intentLead;
        const duration = time - p.startTime;
        const tap = p.taps && p.tapValid && !p.active && duration <= this.metrics.tapTime &&
            Math.abs(dx) <= this.metrics.tapDistance && Math.abs(dy) <= this.metrics.tapDistance;
        const verticalDominant = Math.abs(dy) >= Math.abs(dx) * RELEASE_DOMINANCE;
        const down = dy > 0 && velocityY > 0 && verticalDominant;
        const upDirection = dy < 0 && velocityY < 0 && verticalDominant;
        const dropEnough = dy >= this.metrics.hardDropDistance ||
            (dy >= this.metrics.hardDropDistance * FLICK_MIN_DISTANCE &&
             projectedY >= this.metrics.hardDropDistance);
        const holdEnough = -dy >= this.metrics.holdDistance ||
            (-dy >= this.metrics.holdDistance * FLICK_MIN_DISTANCE &&
             -projectedY >= this.metrics.holdDistance);
        const hardDrop = down && velocityY >= this.metrics.hardDropSpeed && dropEnough;
        const hold = !hardDrop && upDirection && -velocityY >= this.metrics.holdSpeed && holdEnough;
        if (hardDrop || hold) {
            p.horizontalDrag = 0;       // pure drop / hold: discard sideways drift
        } else {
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

    private drainHorizontal(p: PointerState) {
        const step = this.metrics.columnDistance;
        while (p.horizontalDrag >= step) {
            p.horizontalDrag -= step;
            p.consumed = true;
            p.moved = true;
            this.handlers.action("right");
        }
        while (p.horizontalDrag <= -step) {
            p.horizontalDrag += step;
            p.consumed = true;
            p.moved = true;
            this.handlers.action("left");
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
