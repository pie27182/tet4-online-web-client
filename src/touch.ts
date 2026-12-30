// Phone/tablet play without on-screen controls: swipes, drags and taps anywhere
// over the game. Desktop keyboard play never touches this: pointer listeners are
// only created on coarse-pointer devices (or with ?touch=1 for testing).
//
// Gesture mapping follows play.tetris.com's mobile swipe mode (see gesture.ts):
// drag left/right to move, drag down and hold to soft drop, flick down to hard
// drop, flick up to hold, tap the left/right half to rotate CCW/CW.

import { TouchGesture, type TouchAction, type TouchRect } from "./gesture.ts";

export { TouchGesture, type TouchAction, type TouchRect } from "./gesture.ts";

/** Whether this browser should offer touch play (or the ?touch=1/0 development override). */
export function touchCapable(): boolean {
    if (typeof window === "undefined" || typeof document === "undefined") return false;
    try {
        const force = new URLSearchParams(location.search).get("touch");
        if (force === "1") return true;
        if (force === "0") return false;
    } catch { /* ignore unusual location implementations */ }
    const media = typeof matchMedia === "function" ? matchMedia.bind(window) : null;
    if (media?.("(pointer: coarse)").matches) return true;
    return !!media?.("(hover: none)").matches && (navigator.maxTouchPoints ?? 0) > 0;
}

export class TouchControls {
    room: any;
    gesture: TouchGesture;
    private active = false;
    private onDown = (event: PointerEvent) => this.pointerDown(event);
    private onMove = (event: PointerEvent) => this.pointerMove(event);
    private onUp = (event: PointerEvent) => this.pointerUp(event, false);
    private onCancel = (event: PointerEvent) => this.pointerUp(event, true);
    private onBlur = () => this.cancelAll();
    private onVisibility = () => { if (document.hidden) this.cancelAll(); };
    private onResize = () => { if (this.gesture.pointerId !== null) this.cancelAll(); };

    constructor(room: any) {
        this.room = room;
        this.gesture = new TouchGesture({
            action: (action) => this.gestureAction(action),
            soft: (down) => this.gestureSoft(down),
        });
        addEventListener("pointerdown", this.onDown, true);
        addEventListener("pointermove", this.onMove, true);
        addEventListener("pointerup", this.onUp, true);
        addEventListener("pointercancel", this.onCancel, true);
        addEventListener("blur", this.onBlur);
        addEventListener("resize", this.onResize);
        addEventListener("orientationchange", this.onResize);
        document.addEventListener("visibilitychange", this.onVisibility);
    }

    show() {
        this.active = true;
        this.gesture.pieceChanged();
        document.body.classList.add("tet4-touch-active");
    }

    hide() {
        this.cancelAll();
        this.active = false;
        document.body.classList.remove("tet4-touch-active");
    }

    destroy() {
        this.cancelAll();
        this.active = false;
        removeEventListener("pointerdown", this.onDown, true);
        removeEventListener("pointermove", this.onMove, true);
        removeEventListener("pointerup", this.onUp, true);
        removeEventListener("pointercancel", this.onCancel, true);
        removeEventListener("blur", this.onBlur);
        removeEventListener("resize", this.onResize);
        removeEventListener("orientationchange", this.onResize);
        document.removeEventListener("visibilitychange", this.onVisibility);
        document.body.classList.remove("tet4-touch-active");
    }

    pieceChanged() {
        this.gesture.pieceChanged();
    }

    private pointerDown(event: PointerEvent) {
        if (!this.active || !this.room.play) return;
        if (event.pointerType === "mouse" && event.button !== 0) return;
        if (this.blocked(event)) return;
        if (this.gesture.pointerId !== null) {
            // One gesture finger at a time; keep a second finger from scrolling/zooming.
            if (event.pointerId !== this.gesture.pointerId) event.preventDefault();
            return;
        }
        const rect = this.fieldRect();
        if (!rect) return;
        if (!this.gesture.down(event.pointerId, event.clientX, event.clientY, performance.now(), rect))
            return;
        event.preventDefault();
        event.stopPropagation();
    }

    private pointerMove(event: PointerEvent) {
        if (event.pointerId !== this.gesture.pointerId) return;
        event.preventDefault();
        this.gesture.move(event.pointerId, event.clientX, event.clientY, performance.now());
    }

    private pointerUp(event: PointerEvent, cancelled: boolean) {
        if (event.pointerId !== this.gesture.pointerId) return;
        if (!cancelled) event.preventDefault();
        this.gesture.up(event.pointerId, event.clientX, event.clientY, performance.now(), cancelled);
    }

    private blocked(event: Event): boolean {
        const target = event.target as Element | null;
        if (!target?.closest) return false;
        // Leave the game's own menus, dialogs and text fields clickable.
        return !!target.closest("button, input, textarea, select, option, a, label, dialog, .room-range");
    }

    private fieldRect(): TouchRect | null {
        const canvas = this.room?.me?.board?.settled?.canvas as HTMLCanvasElement | undefined;
        if (!canvas) return null;
        const box = canvas.getBoundingClientRect();
        if (!box.width || !box.height) return null;
        // The settled canvas contains the hidden row above the visible field (21 rows).
        return {
            left: box.left,
            top: box.top + box.height / 21,
            width: box.width,
            height: box.height * 20 / 21,
        };
    }

    private gestureAction(action: TouchAction) {
        if (!this.room.play) return;
        this.room.act(action);
    }

    private gestureSoft(down: boolean) {
        if (down) {
            if (!this.room.play) return;
            this.room.keys?.pressAction("down", "touch:gesture:down");
        } else {
            this.room.keys?.releaseAction("touch:gesture:down");
        }
    }

    private cancelAll() {
        this.gesture.cancel();
        this.gestureSoft(false);
    }
}
