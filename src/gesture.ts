// Swipe/tap/hold recogniser for phone play. No DOM access, so all timing and
// distance rules are unit-testable in Node.
//
// The distances and speeds follow the swipe control mode in play.tetris.com's
// mobile game (Cocos GestureInputMgr: distances in board cells, FXPT scale 1000,
// default velocity smoothing 0.9 per 10 ms):
//   tap rotate      <= 1.399 cells, <= 1000 ms, split at the board's middle column
//   horizontal drag 1.4 cells per column moved
//   soft drop       drag down >= 2 cells at >= 4 cells/s; stops on an upward drag
//   hard drop       flick down >= 1.5 cells at >= 8 cells/s, released quickly
//   hold            flick up   >= 1.5 cells at >= 8 cells/s, released quickly
//
// Screen y grows downward while board y grows upward, so downward gestures
// produce negative dy/vy, matching the original implementation.

export type TouchAction = "left" | "right" | "clockwise" | "counterclockwise" | "drop" | "hold";

export interface TouchRect {
    left: number; top: number; width: number; height: number;
}

export interface TouchGestureHandlers {
    action(action: TouchAction): void;
    soft(down: boolean): void;
}

const COLUMNS = 10;
const TAP_MAX_DISTANCE = 1.399;        // cells
const TAP_MAX_TIME = 1000;             // ms
const MOVE_DRAG_DISTANCE = 1.4;        // cells per column
const SOFT_DROP_DISTANCE = 2.0;        // cells
const SOFT_DROP_SPEED = 4.0;           // cells/s
const STOP_SOFT_DROP_DISTANCE = 1.0;   // cells
const STOP_SOFT_DROP_SPEED = 1.0;      // cells/s
const HARD_DROP_DISTANCE = 1.5;        // cells
const HARD_DROP_SPEED = 8.0;           // cells/s
const HOLD_DISTANCE = 1.5;             // cells
const HOLD_SPEED = 8.0;                // cells/s
const SMOOTHING_WEIGHT = 0.9;          // retained velocity per 10 ms
const SMOOTHING_PERIOD = 10;           // ms

export class TouchGesture {
    handlers: TouchGestureHandlers;
    pointerId: number | null = null;
    private rect: TouchRect = { left: 0, top: 0, width: 200, height: 400 };
    private cell = 20;
    private startX = 0; private startY = 0; private startTime = 0;
    private x = 0; private y = 0;
    private lastX = 0; private lastY = 0; private lastTime = 0;
    private vx = 0; private vy = 0;
    private horizontalDrag = 0;
    private tapValid = false;
    private softDown = false;
    private prevRotationCCW = false;

    constructor(handlers: TouchGestureHandlers) {
        this.handlers = handlers;
    }

    /** New piece spawned: the rotation split line returns to the board's middle. */
    pieceChanged() {
        this.prevRotationCCW = false;
    }

    down(pointerId: number, clientX: number, clientY: number, time: number, rect: TouchRect) {
        if (this.pointerId !== null) return false;
        this.pointerId = pointerId;
        this.rect = rect;
        this.cell = Math.max(1, rect.width / COLUMNS);
        const { x, y } = this.toCells(clientX, clientY);
        this.x = this.startX = this.lastX = x;
        this.y = this.startY = this.lastY = y;
        this.startTime = this.lastTime = time;
        this.vx = this.vy = 0;
        this.horizontalDrag = 0;
        this.tapValid = true;
        this.softDown = false;
        return true;
    }

    move(pointerId: number, clientX: number, clientY: number, time: number) {
        if (pointerId !== this.pointerId) return;
        const { x, y } = this.toCells(clientX, clientY);
        const stepX = x - this.x;
        this.updateVelocity(x, y, time);
        this.x = x; this.y = y;
        if (this.tapValid) {
            this.tapValid = Math.abs(x - this.startX) <= TAP_MAX_DISTANCE &&
                Math.abs(y - this.startY) <= TAP_MAX_DISTANCE;
        }
        // Only move sideways when the finger is moving more horizontally than
        // vertically; a downward swipe jittering a few pixels must not move.
        if (Math.abs(this.vx) > Math.abs(this.vy)) {
            this.horizontalDrag += stepX;
            this.drainHorizontalDrag();
        }
        const dy = y - this.startY;
        if (this.vy < 0) {
            if (!this.softDown && this.isVertical(dy, SOFT_DROP_SPEED, SOFT_DROP_DISTANCE)) {
                this.horizontalDrag = 0;
                this.setSoft(true);
            }
        } else if (this.vy > 0 && this.softDown &&
                   this.isVertical(dy, STOP_SOFT_DROP_SPEED, STOP_SOFT_DROP_DISTANCE)) {
            this.horizontalDrag = 0;
            this.setSoft(false);
        }
    }

    up(pointerId: number, clientX: number, clientY: number, time: number, cancelled = false) {
        if (pointerId !== this.pointerId) return;
        if (cancelled) {
            this.cancel();
            return;
        }
        const { x, y } = this.toCells(clientX, clientY);
        this.updateVelocity(x, y, time);
        this.x = x; this.y = y;
        const dx = x - this.startX, dy = y - this.startY;
        const duration = time - this.startTime;
        const tapValid = this.tapValid;
        this.setSoft(false);
        this.pointerId = null;
        this.tapValid = false;
        this.horizontalDrag = 0;
        if (duration <= TAP_MAX_TIME && tapValid &&
            Math.abs(dx) <= TAP_MAX_DISTANCE && Math.abs(dy) <= TAP_MAX_DISTANCE) {
            // Like the original, after a CCW tap the split moves one column left
            // so repeated taps around the middle do not accidentally flip back.
            let split = COLUMNS / 2;
            if (this.prevRotationCCW) split -= 1;
            if (x >= split) {
                this.prevRotationCCW = false;
                this.handlers.action("clockwise");
            } else {
                this.prevRotationCCW = true;
                this.handlers.action("counterclockwise");
            }
            return;
        }
        if (this.vy > 0 && dy >= HOLD_DISTANCE && this.isVertical(dy, HOLD_SPEED, HOLD_DISTANCE)) {
            this.handlers.action("hold");
        } else if (this.vy < 0 && dy <= -HARD_DROP_DISTANCE &&
                   this.isVertical(dy, HARD_DROP_SPEED, HARD_DROP_DISTANCE)) {
            this.handlers.action("drop");
        }
    }

    cancel() {
        if (this.pointerId === null) return;
        this.setSoft(false);
        this.pointerId = null;
        this.tapValid = false;
        this.horizontalDrag = 0;
        this.vx = this.vy = 0;
    }

    private toCells(clientX: number, clientY: number) {
        // Field bottom is y = 0 and board top is y = 20, as in the desktop game.
        return {
            x: (clientX - this.rect.left) / this.cell,
            y: (this.rect.top + this.rect.height - clientY) / this.cell,
        };
    }

    private updateVelocity(x: number, y: number, time: number) {
        const dt = Math.max(1, time - this.lastTime);
        const stepX = (x - this.lastX) * 1000 / dt;
        const stepY = (y - this.lastY) * 1000 / dt;
        const keep = Math.pow(SMOOTHING_WEIGHT, dt / SMOOTHING_PERIOD);
        this.vx = this.vx * keep + stepX * (1 - keep);
        this.vy = this.vy * keep + stepY * (1 - keep);
        this.lastX = x; this.lastY = y; this.lastTime = time;
    }

    private drainHorizontalDrag() {
        while (this.horizontalDrag >= MOVE_DRAG_DISTANCE) {
            this.horizontalDrag -= MOVE_DRAG_DISTANCE;
            this.handlers.action("right");
        }
        while (this.horizontalDrag <= -MOVE_DRAG_DISTANCE) {
            this.horizontalDrag += MOVE_DRAG_DISTANCE;
            this.handlers.action("left");
        }
    }

    private isVertical(dy: number, minVelocity: number, minDistance: number) {
        return Math.abs(this.vy) > Math.abs(this.vx) &&
            Math.abs(this.vy) >= minVelocity &&
            Math.abs(dy) >= minDistance;
    }

    private setSoft(down: boolean) {
        if (down === this.softDown) return;
        this.softDown = down;
        this.handlers.soft(down);
    }
}
