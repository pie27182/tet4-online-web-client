// Multi-finger touch recogniser for phone play. No DOM access, so all timing,
// distance and multi-touch rules are unit-testable in Node.
//
// One pointer may drag sideways while another drags down, and one or more other
// fingers may tap left/right to rotate at the same time. Sideways and downward
// components of a diagonal drag work simultaneously.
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
    samples: Sample[];
}

const RELEASE_WINDOW = 100;            // ms of recent movement used for flick velocity

/** Comfortable gesture distances for a viewport. The short side sets the unit
 *  (24..44 CSS px): small phones use the lower bound, tablets the upper one. */
export function gestureMetrics(width: number, height: number): TouchMetrics {
    const shortSide = Math.max(1, Math.min(width, height));
    const unit = Math.max(24, Math.min(44, shortSide * 0.075));
    return {
        unit,
        tapDistance: Math.max(10, unit * 0.38), // a tap may wobble a little
        tapTime: 450,                           // ms; a long press is not a tap
        columnDistance: unit * 0.9,             // drag per column of movement
        softStart: unit * 0.7,                  // downward component that starts soft drop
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
    private prevRotationCCW = false;
    private splitCenter = 0;
    private splitHysteresis = 0;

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

    /** New piece spawned: reset horizontal leftovers and the rotation split line. */
    pieceChanged() {
        this.prevRotationCCW = false;
        for (const pointer of this.pointers.values()) pointer.horizontalDrag = 0;
    }

    down(pointerId: number, clientX: number, clientY: number, time: number,
         rect: TouchRect, { taps = true } = {}) {
        if (this.pointers.has(pointerId)) return false;
        if (this.pointers.size === 0) {
            this.splitCenter = rect.left + rect.width / 2;
            this.splitHysteresis = Math.min(rect.width / 10, this.metrics.unit * 0.45);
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
            samples: [{ x: clientX, y: clientY, t: time }],
        });
        return true;
    }

    move(pointerId: number, clientX: number, clientY: number, time: number) {
        const p = this.pointers.get(pointerId);
        if (!p) return;
        const dx = clientX - p.x;
        p.x = clientX; p.y = clientY;
        p.samples.push({ x: clientX, y: clientY, t: time });
        const cutoff = time - RELEASE_WINDOW;
        while (p.samples.length > 1 && p.samples[0].t < cutoff) p.samples.shift();

        const rx = clientX - p.startX, ry = clientY - p.startY;
        if (Math.abs(rx) > this.metrics.tapDistance || Math.abs(ry) > this.metrics.tapDistance) {
            p.tapValid = false;
            p.consumed = true;
        }
        // Horizontal and vertical components are independent: a diagonal drag
        // moves sideways and soft drops at the same time.
        if (dx) {
            p.horizontalDrag += dx;
            this.drainHorizontal(p);
        }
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
        p.samples.push({ x: clientX, y: clientY, t: time });
        const cutoff = time - RELEASE_WINDOW;
        while (p.samples.length > 1 && p.samples[0].t < cutoff) p.samples.shift();
        let velocityY = 0;
        if (p.samples.length >= 2) {
            const first = p.samples[0], last = p.samples[p.samples.length - 1];
            const dt = last.t - first.t;
            if (dt > 0) velocityY = (last.y - first.y) / dt;
        }
        const duration = time - p.startTime;
        const tap = p.taps && p.tapValid && duration <= this.metrics.tapTime &&
            Math.abs(dx) <= this.metrics.tapDistance && Math.abs(dy) <= this.metrics.tapDistance;
        p.softDown = false;
        this.pointers.delete(pointerId);
        this.syncSoft();
        if (tap) {
            this.rotate(clientX);
            return true;
        }
        let acted = false;
        if (dy >= this.metrics.hardDropDistance && velocityY >= this.metrics.hardDropSpeed) {
            this.handlers.action("drop");
            acted = true;
        } else if (-dy >= this.metrics.holdDistance && -velocityY >= this.metrics.holdSpeed) {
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
        let split = this.splitCenter;
        if (this.prevRotationCCW) split -= this.splitHysteresis;
        if (clientX >= split) {
            this.prevRotationCCW = false;
            this.handlers.action("clockwise");
        } else {
            this.prevRotationCCW = true;
            this.handlers.action("counterclockwise");
        }
    }

    private drainHorizontal(p: PointerState) {
        const step = this.metrics.columnDistance;
        while (p.horizontalDrag >= step) {
            p.horizontalDrag -= step;
            p.consumed = true;
            this.handlers.action("right");
        }
        while (p.horizontalDrag <= -step) {
            p.horizontalDrag += step;
            p.consumed = true;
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
