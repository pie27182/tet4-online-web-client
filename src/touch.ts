// Phone/tablet play without on-screen controls: swipes, drags and taps anywhere
// over the screen, with multiple fingers allowed at once. Desktop keyboard play
// never touches this: pointer listeners are only created on coarse-pointer
// devices (or with ?touch=1 for testing).
//
// Gesture mapping (see gesture.ts):
//   drag sideways        move the piece; a diagonal drag also soft drops
//   drag down and hold   soft drop
//   aggressive flick down hard drop on release (pure drop: sideways drift ignored)
//   flick up             hold (sideways drift ignored)
//   tap left/right side  rotate CCW/CW on fixed halves (usable while another finger drags)

import { TouchGesture, gestureMetrics } from "./gesture.ts";

export { TouchGesture, gestureMetrics } from "./gesture.ts";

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
    const touchPoints = navigator.maxTouchPoints ?? 0;
    if (!!media?.("(hover: none)").matches && touchPoints > 0) return true;
    // Phones asking for the desktop site may report a fine pointer; keep touch play.
    return touchPoints > 0 && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent ?? "");
}

const PASSIVE_TARGETS = "dialog, input, textarea, select, option, .room-range";
const BUTTON_TARGETS = "button, a, label";

export class TouchControls {
    room: any;
    gesture: TouchGesture;
    private active = false;
    private buttonPointers = new Set<number>();
    private pointerTimes = new Map<number, number>();
    private suppressClickUntil = 0;
    private onDown = (event: PointerEvent) => this.pointerDown(event);
    private onMove = (event: PointerEvent) => this.pointerMove(event);
    private onUp = (event: PointerEvent) => this.pointerUp(event, false);
    private onCancel = (event: PointerEvent) => this.pointerUp(event, true);
    private onBlur = () => this.cancelAll();
    private onVisibility = () => { if (document.hidden) this.cancelAll(); };
    private onTouchMove = (event: TouchEvent) => {
        if (!this.active) return;
        const target = event.target as Element | null;
        if (target?.closest?.(PASSIVE_TARGETS)) return;
        event.preventDefault();
    };
    private onSelectStart = (event: Event) => {
        if (!this.active) return;
        const target = event.target as Element | null;
        if (target?.closest?.("input, textarea")) return;
        event.preventDefault();
    };
    private onContextMenu = (event: Event) => {
        if (!this.active) return;
        const target = event.target as Element | null;
        if (target?.closest?.("input, textarea")) return;
        event.preventDefault();
    };
    private onDragStart = (event: Event) => { if (this.active) event.preventDefault(); };
    private onGesture = (event: Event) => { if (this.active) event.preventDefault(); };
    private onClick = (event: MouseEvent) => {
        if (!this.active || performance.now() > this.suppressClickUntil) return;
        const target = event.target as Element | null;
        if (!target?.closest?.(BUTTON_TARGETS)) return;
        event.preventDefault();
        event.stopPropagation();
        this.suppressClickUntil = 0;
    };

    constructor(room: any) {
        this.room = room;
        this.gesture = new TouchGesture({
            action: (action) => this.gestureAction(action),
            soft: (down) => this.gestureSoft(down),
        });
        addEventListener("pointerdown", this.onDown, { capture: true, passive: false });
        addEventListener("pointermove", this.onMove, { capture: true, passive: false });
        addEventListener("pointerup", this.onUp, { capture: true, passive: false });
        addEventListener("pointercancel", this.onCancel, { capture: true, passive: false });
        addEventListener("touchmove", this.onTouchMove, { capture: true, passive: false });
        addEventListener("click", this.onClick, true);
        addEventListener("selectstart", this.onSelectStart, true);
        addEventListener("contextmenu", this.onContextMenu, true);
        addEventListener("dragstart", this.onDragStart, true);
        addEventListener("gesturestart", this.onGesture, true);
        addEventListener("gesturechange", this.onGesture, true);
        addEventListener("blur", this.onBlur);
        document.addEventListener("visibilitychange", this.onVisibility);
    }

    show() {
        this.active = true;
        this.gesture.cancelAll();
        this.gesture.pieceChanged();
        document.documentElement.classList.add("tet4-touch-active");
        document.body.classList.add("tet4-touch-active");
    }

    hide() {
        this.cancelAll();
        this.active = false;
        document.documentElement.classList.remove("tet4-touch-active");
        document.body.classList.remove("tet4-touch-active");
    }

    destroy() {
        this.cancelAll();
        this.active = false;
        removeEventListener("pointerdown", this.onDown, true);
        removeEventListener("pointermove", this.onMove, true);
        removeEventListener("pointerup", this.onUp, true);
        removeEventListener("pointercancel", this.onCancel, true);
        removeEventListener("touchmove", this.onTouchMove, true);
        removeEventListener("click", this.onClick, true);
        removeEventListener("selectstart", this.onSelectStart, true);
        removeEventListener("contextmenu", this.onContextMenu, true);
        removeEventListener("dragstart", this.onDragStart, true);
        removeEventListener("gesturestart", this.onGesture, true);
        removeEventListener("gesturechange", this.onGesture, true);
        removeEventListener("blur", this.onBlur);
        document.removeEventListener("visibilitychange", this.onVisibility);
        document.documentElement.classList.remove("tet4-touch-active");
        document.body.classList.remove("tet4-touch-active");
    }

    pieceChanged() {
        this.gesture.pieceChanged();
    }

    /** PointerEvent.timeStamp is high-res like performance.now(); guard against
     *  browsers that expose an epoch timestamp instead. Keep it monotonic per
     *  pointer so coalesced samples never run backwards. */
    private eventTime(event: { timeStamp?: number }, pointerId: number) {
        const now = performance.now();
        const stamp = Number.isFinite(event.timeStamp) && Math.abs(event.timeStamp - now) < 1000
            ? event.timeStamp : now;
        const previous = this.pointerTimes.get(pointerId);
        const time = previous !== undefined && stamp < previous ? previous : stamp;
        this.pointerTimes.set(pointerId, time);
        return time;
    }

    private pointerDown(event: PointerEvent) {
        if (!this.active || !this.room.play) return;
        if (event.pointerType === "mouse" && event.button !== 0) return;
        const target = event.target as Element | null;
        if (!target?.closest) return;
        // Dialogs, text fields and sliders keep their normal interaction.
        if (target.closest(PASSIVE_TARGETS)) return;
        const fromButton = !!target.closest(BUTTON_TARGETS);
        const rect = this.fieldRect();
        if (!rect) return;
        const width = window.visualViewport?.width ?? innerWidth;
        const height = window.visualViewport?.height ?? innerHeight;
        this.gesture.setMetrics(gestureMetrics(width, height));
        const id = event.pointerId;
        const time = this.eventTime(event, id);
        if (!this.gesture.down(id, event.clientX, event.clientY, time, rect,
                                { taps: !fromButton })) return;
        if (fromButton) {
            // Let the button receive focus/click for a tap; a swipe is swallowed on release.
            this.buttonPointers.add(id);
        } else {
            event.preventDefault();
            event.stopPropagation();
        }
    }

    private pointerMove(event: PointerEvent) {
        if (!this.gesture.has(event.pointerId)) return;
        event.preventDefault();
        const id = event.pointerId;
        // Coalesced pointer events keep fast drags and flick velocity smooth
        // instead of collapsing a frame's movement into one large jump.
        const coalesced = typeof event.getCoalescedEvents === "function"
            ? event.getCoalescedEvents() : [];
        const points = coalesced.length ? coalesced : [event];
        for (const point of points) {
            const time = this.eventTime(point, id);
            this.gesture.move(id, point.clientX, point.clientY, time);
        }
    }

    private pointerUp(event: PointerEvent, cancelled: boolean) {
        const fromButton = this.buttonPointers.delete(event.pointerId);
        if (!this.gesture.has(event.pointerId)) {
            this.pointerTimes.delete(event.pointerId);
            return;
        }
        const id = event.pointerId;
        const now = this.eventTime(event, id);
        this.pointerTimes.delete(id);
        const consumed = this.gesture.up(id, event.clientX, event.clientY, now, cancelled);
        if (consumed) {
            if (fromButton) this.suppressClickUntil = now + 400;
            if (!cancelled) event.preventDefault();
        }
    }

    private fieldRect() {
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

    private gestureAction(action: "left" | "right" | "clockwise" | "counterclockwise" | "drop" | "hold") {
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
        this.buttonPointers.clear();
        this.pointerTimes.clear();
        this.suppressClickUntil = 0;
        this.gesture.cancelAll();
        this.gestureSoft(false);
    }
}
