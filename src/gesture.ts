// Pure swipe/tap/press-and-drag recogniser for one finger on the playfield. No DOM access,
// so the gesture rules can be unit-tested in Node.

export type TouchAction = "left" | "right" | "clockwise" | "counterclockwise" | "drop" | "hold";

export interface TouchRect {
    left: number; top: number; width: number; height: number;
}

interface Sample { x: number; y: number; t: number; }

export interface TouchGestureHandlers {
    action(action: TouchAction): void;
    soft(down: boolean): void;
}

/** Swipe/tap/press-and-drag recogniser for one finger on the playfield.
 *  - drag sideways: one move per drag threshold (about 1.4 cells), immediately
 *  - press-and-drag down: soft drop held until the finger returns/releases
 *  - tap left/right half: rotate counterclockwise/clockwise (ignored if held too long)
 *  - fast flick down: hard drop; fast flick up: hold (release velocity, not duration)
 */
export class TouchGesture {
    handlers: TouchGestureHandlers;
    pointerId: number | null = null;
    private rect: TouchRect = { left: 0, top: 0, width: 200, height: 400 };
    private startX = 0; private startY = 0; private startTime = 0;
    private axis: "x" | "y" | null = null;
    private emittedX = 0;
    private softDown = false;
    private samples: Sample[] = [];

    constructor(handlers: TouchGestureHandlers) {
        this.handlers = handlers;
    }

    down(pointerId: number, x: number, y: number, time: number, rect: TouchRect) {
        if (this.pointerId !== null) return false;
        this.pointerId = pointerId;
        this.rect = rect;
        this.startX = x;
        this.startY = y;
        this.startTime = time;
        this.axis = null;
        this.emittedX = 0;
        this.softDown = false;
        this.samples = [{ x, y, t: time }];
        return true;
    }

    move(pointerId: number, x: number, y: number, time: number) {
        if (pointerId !== this.pointerId) return;
        this.samples.push({ x, y, t: time });
        const cutoff = time - 120;
        while (this.samples.length > 1 && this.samples[0].t < cutoff) this.samples.shift();
        const dx = x - this.startX, dy = y - this.startY;
        const cellW = Math.max(1, this.rect.width / 10);
        const cellH = Math.max(1, this.rect.height / 20);
        if (!this.axis) {
            const trigger = Math.max(8, cellW * 0.75);
            if (Math.max(Math.abs(dx), Math.abs(dy)) >= trigger)
                this.axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
        }
        if (this.axis === "x") {
            const step = Math.max(18, cellW * 1.4);
            while (dx - this.emittedX >= step) {
                this.emittedX += step;
                this.handlers.action("right");
            }
            while (dx - this.emittedX <= -step) {
                this.emittedX -= step;
                this.handlers.action("left");
            }
        } else if (this.axis === "y") {
            const start = Math.max(11, cellH * 0.85);
            this.setSoft(dy > start);
        }
    }

    up(pointerId: number, x: number, y: number, time: number, cancelled = false) {
        if (pointerId !== this.pointerId) return;
        if (cancelled) {
            this.cancel();
            return;
        }
        this.samples.push({ x, y, t: time });
        const dx = x - this.startX, dy = y - this.startY;
        const duration = time - this.startTime;
        const distance = Math.hypot(dx, dy);
        const cutoff = time - 110;
        let first = this.samples.find((sample) => sample.t >= cutoff) ?? this.samples[0];
        if (first === this.samples[this.samples.length - 1] && this.samples.length > 1)
            first = this.samples[this.samples.length - 2];
        const dt = Math.max(1, time - first.t);
        const vy = (y - first.y) / dt;
        this.setSoft(false);
        const cellW = Math.max(1, this.rect.width / 10);
        const axis = this.axis;
        this.pointerId = null;
        this.axis = null;
        this.samples = [];
        if (!axis) {
            const tapDistance = Math.max(12, cellW * 1.1);
            if (duration <= 320 && distance <= tapDistance) {
                const leftHalf = this.startX < this.rect.left + this.rect.width / 2;
                this.handlers.action(leftHalf ? "counterclockwise" : "clockwise");
            }
            return;
        }
        if (axis !== "y") return;
        const flickDistance = Math.max(28, this.rect.height * 0.12);
        if (dy >= flickDistance && vy >= 0.65) this.handlers.action("drop");
        else if (dy <= -flickDistance && vy <= -0.65) this.handlers.action("hold");
    }

    cancel() {
        if (this.pointerId === null) return;
        this.setSoft(false);
        this.pointerId = null;
        this.axis = null;
        this.samples = [];
    }

    private setSoft(down: boolean) {
        if (down === this.softDown) return;
        this.softDown = down;
        this.handlers.soft(down);
    }
}

