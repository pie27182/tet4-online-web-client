// Phone/tablet controls for active games. Desktop keyboard play never touches this:
// the overlay is only created on coarse-pointer devices (or with ?touch=1) and only
// shown while the player has a falling piece. Gestures come from gesture.ts; buttons
// are large, translucent thumb pads placed in the landscape gutters so the playfield
// stays unobstructed.

import { TouchGesture, type TouchAction, type TouchRect } from "./gesture.ts";
import { options } from "./options.ts";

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

const MARKUP = `
<div class="tet4-touch-board" aria-label="Playfield gestures"></div>
<div class="tet4-mode-actions" hidden>
  <button type="button" class="tet4-pill" data-mode="skip">SKIP</button>
  <button type="button" class="tet4-pill" data-mode="end">END</button>
</div>
<button type="button" class="tet4-pill tet4-item-open" aria-label="Use item" hidden>ITEM</button>
<div class="tet4-pad tet4-pad-left">
  <button type="button" tabindex="-1" class="tet4-key tet4-key-wide" data-touch="down" aria-label="Soft drop">▼</button>
  <div class="tet4-row">
    <button type="button" tabindex="-1" class="tet4-key" data-touch="left" aria-label="Move left">◀</button>
    <button type="button" tabindex="-1" class="tet4-key" data-touch="right" aria-label="Move right">▶</button>
  </div>
</div>
<div class="tet4-pad tet4-pad-right">
  <div class="tet4-row">
    <button type="button" tabindex="-1" class="tet4-key" data-touch="counterclockwise" aria-label="Rotate counterclockwise">↺</button>
    <button type="button" tabindex="-1" class="tet4-key" data-touch="clockwise" aria-label="Rotate clockwise">↻</button>
  </div>
  <div class="tet4-row">
    <button type="button" tabindex="-1" class="tet4-key tet4-key-text" data-touch="hold" aria-label="Hold piece">HOLD</button>
    <button type="button" tabindex="-1" class="tet4-key tet4-key-text tet4-key-primary" data-touch="drop" aria-label="Hard drop">DROP</button>
  </div>
</div>
<div class="tet4-sheet" hidden>
  <div class="tet4-sheet-head">
    <span class="tet4-sheet-title">USE ITEM</span>
    <button type="button" class="tet4-sheet-close" aria-label="Close item menu">×</button>
  </div>
  <div class="tet4-sheet-grid" data-sheet="targets"></div>
  <div class="tet4-sheet-actions">
    <button type="button" data-item="self">SELF</button>
    <button type="button" data-item="auto">AUTO</button>
    <button type="button" data-item="order">ORDER</button>
    <button type="button" data-item="discard">DISCARD</button>
  </div>
</div>`;

export class TouchControls {
    room: any;
    root: HTMLElement | null = null;
    gesture: TouchGesture;
    private gestureEl: HTMLElement | null = null;
    private itemButton: HTMLButtonElement | null = null;
    private sheet: HTMLElement | null = null;
    private targets: HTMLElement | null = null;
    private rect: TouchRect | null = null;
    private pointers = new Map<number, { action: string; key: string; element: HTMLElement }>();
    private onResize = () => { if (this.root && !this.root.hidden) this.refresh(); };
    private onBlur = () => this.releaseAll();
    private onVisibility = () => { if (document.hidden) this.releaseAll(); else this.onResize(); };

    constructor(room: any) {
        this.room = room;
        this.gesture = new TouchGesture({
            action: (action) => this.gestureAction(action),
            soft: (down) => this.gestureSoft(down),
        });
        addEventListener("resize", this.onResize);
        addEventListener("orientationchange", this.onResize);
        window.visualViewport?.addEventListener("resize", this.onResize);
        window.visualViewport?.addEventListener("scroll", this.onResize);
        addEventListener("blur", this.onBlur);
        document.addEventListener("visibilitychange", this.onVisibility);
    }

    show() {
        if (!this.root) this.make();
        if (!this.root) return;
        this.localize();
        this.root.hidden = false;
        this.refresh();
    }

    hide() {
        this.releaseAll();
        this.closeSheet();
        if (this.root) this.root.hidden = true;
    }

    destroy() {
        this.releaseAll();
        removeEventListener("resize", this.onResize);
        removeEventListener("orientationchange", this.onResize);
        window.visualViewport?.removeEventListener("resize", this.onResize);
        window.visualViewport?.removeEventListener("scroll", this.onResize);
        removeEventListener("blur", this.onBlur);
        document.removeEventListener("visibilitychange", this.onVisibility);
        this.root?.remove();
        this.root = null;
        this.gestureEl = this.itemButton = this.sheet = this.targets = null;
    }

    private active(): boolean {
        return !!this.room.play && !(this.room.countdown > 0);
    }

    private canUseItem(): boolean {
        return this.active() && !!this.room.withItems && this.room.modeLetter !== "H"
            && !!this.room.isPlayingMember?.(this.room.me);
    }

    /** The overlay follows the game's language choice, defaulting to Korean like the original. */
    private localize() {
        if (!this.root) return;
        const word = (korean: string, english: string) => options.english ? english : korean;
        this.root.lang = options.english ? "en" : "ko";
        const set = (selector: string, korean: string, english: string) => {
            const element = this.root?.querySelector(selector);
            if (element) element.textContent = word(korean, english);
        };
        set('.tet4-key[data-touch="hold"]', "홀드", "HOLD");
        set('.tet4-key[data-touch="drop"]', "드롭", "DROP");
        set('[data-mode="skip"]', "스킵", "SKIP");
        set('[data-mode="end"]', "종료", "END");
        set(".tet4-sheet-title", "아이템 사용", "USE ITEM");
        set('[data-item="self"]', "자신", "SELF");
        set('[data-item="auto"]', "자동", "AUTO");
        set('[data-item="order"]', "순서", "ORDER");
        set('[data-item="discard"]', "버리기", "DISCARD");
        this.itemLabel();
    }

    private itemLabel() {
        if (!this.itemButton) return;
        const open = !!this.sheet && !this.sheet.hidden;
        this.itemButton.textContent = open ? (options.english ? "CLOSE" : "닫기")
            : (options.english ? "ITEM" : "아이템");
    }

    private make() {
        const root = document.createElement("div");
        root.id = "tet4-touch";
        root.className = "tet4-touch";
        root.innerHTML = MARKUP;
        root.addEventListener("contextmenu", (event) => event.preventDefault());
        document.body.append(root);
        this.root = root;
        this.gestureEl = root.querySelector(".tet4-touch-board") as HTMLElement;
        this.itemButton = root.querySelector(".tet4-item-open") as HTMLButtonElement;
        this.sheet = root.querySelector(".tet4-sheet") as HTMLElement;
        this.targets = root.querySelector('[data-sheet="targets"]') as HTMLElement;
        this.localize();

        for (const element of root.querySelectorAll<HTMLElement>("[data-touch]")) {
            this.bindHoldButton(element);
        }
        for (const element of root.querySelectorAll<HTMLButtonElement>("[data-mode]")) {
            element.addEventListener("click", (event) => {
                event.preventDefault();
                if (!this.active()) return;
                if (element.dataset.mode === "skip") this.room.skipPiece?.();
                else this.room.paintingEnd?.(true);
            });
        }
        this.itemButton?.addEventListener("click", (event) => {
            event.preventDefault();
            if (!this.canUseItem()) return;
            if (this.sheet?.hidden) this.openSheet(); else this.closeSheet();
        });
        root.querySelector(".tet4-sheet-close")?.addEventListener("click", (event) => {
            event.preventDefault();
            this.closeSheet();
        });
        root.querySelectorAll<HTMLButtonElement>("[data-item]").forEach((button) => {
            button.addEventListener("click", (event) => {
                event.preventDefault();
                this.itemAction(button.dataset.item!);
            });
        });
        this.bindGesture();
    }

    private bindHoldButton(element: HTMLElement) {
        element.addEventListener("pointerdown", (event: PointerEvent) => {
            if (event.pointerType === "mouse" && event.button !== 0) return;
            if (!this.room.play || this.blocked(event) || this.pointers.has(event.pointerId)) return;
            event.preventDefault();
            event.stopPropagation();
            try { element.setPointerCapture(event.pointerId); } catch { /* not fatal */ }
            const action = element.dataset.touch!;
            const key = `touch:${action}:${event.pointerId}`;
            this.pointers.set(event.pointerId, { action, key, element });
            element.classList.add("active");
            this.room.keys?.pressAction(action, key, { touch: true });
        });
        const release = (event: PointerEvent) => {
            const held = this.pointers.get(event.pointerId);
            if (!held) return;
            this.pointers.delete(event.pointerId);
            held.element.classList.remove("active");
            this.room.keys?.releaseAction(held.key);
        };
        element.addEventListener("pointerup", release);
        element.addEventListener("pointercancel", release);
        element.addEventListener("lostpointercapture", release);
        element.addEventListener("contextmenu", (event) => event.preventDefault());
    }

    private bindGesture() {
        const element = this.gestureEl!;
        element.addEventListener("pointerdown", (event: PointerEvent) => {
            if (event.pointerType === "mouse" && event.button !== 0) return;
            if (!this.room.play || this.blocked(event) || this.gesture.pointerId !== null) return;
            if (this.sheet && !this.sheet.hidden) {
                this.closeSheet();
                return;
            }
            if (!this.rect) this.refresh();
            if (!this.rect) return;
            event.preventDefault();
            event.stopPropagation();
            try { element.setPointerCapture(event.pointerId); } catch { /* not fatal */ }
            this.gesture.down(event.pointerId, event.clientX, event.clientY, performance.now(), this.rect);
        });
        element.addEventListener("pointermove", (event: PointerEvent) => {
            if (this.gesture.pointerId !== event.pointerId) return;
            event.preventDefault();
            this.gesture.move(event.pointerId, event.clientX, event.clientY, performance.now());
        });
        const finish = (event: PointerEvent) => {
            if (this.gesture.pointerId !== event.pointerId) return;
            this.gesture.up(event.pointerId, event.clientX, event.clientY, performance.now(),
                event.type !== "pointerup");
        };
        element.addEventListener("pointerup", finish);
        element.addEventListener("pointercancel", finish);
        element.addEventListener("lostpointercapture", finish);
    }

    private blocked(event: Event): boolean {
        const target = event.target as Element | null;
        return !!target?.closest?.("dialog[open]");
    }

    private gestureAction(action: TouchAction) {
        if (!this.room.play) return;
        this.room.act(action);
    }

    private gestureSoft(down: boolean) {
        if (down) {
            if (!this.room.play) return;
            this.room.keys?.pressAction("down", "touch:gesture:down", { touch: true });
        } else {
            this.room.keys?.releaseAction("touch:gesture:down");
        }
    }

    private itemAction(name: string) {
        if (!this.canUseItem()) return;
        const action = name === "self" ? { type: "self" }
            : name === "auto" ? { type: "auto" }
            : name === "order" ? { type: "order" }
            : { type: "discard" };
        this.room.itemKey?.(action);
        this.closeSheet();
    }

    private openSheet() {
        if (!this.sheet || !this.targets || !this.canUseItem()) return;
        this.targets.replaceChildren();
        for (let seat = 0; seat < 6; seat++) {
            const member = this.room.members?.[seat];
            if (!member || seat === this.room.seat || !this.room.isPlayingMember?.(member)) continue;
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = `${seat + 1}P`;
            button.title = member.member ?? "";
            button.setAttribute("aria-label", `Use item on ${member.member ?? `${seat + 1}P`}`);
            button.addEventListener("click", (event) => {
                event.preventDefault();
                if (this.canUseItem()) this.room.itemKey?.({ type: "seat", seat });
                this.closeSheet();
            });
            this.targets.append(button);
        }
        this.sheet.hidden = false;
        this.itemLabel();
    }

    private closeSheet() {
        if (this.sheet) this.sheet.hidden = true;
        this.itemLabel();
    }

    /** Place the invisible gesture surface over the visible playfield and refresh mode buttons. */
    refresh() {
        if (!this.root || !this.gestureEl) return;
        const modeActions = this.root.querySelector(".tet4-mode-actions") as HTMLElement | null;
        if (modeActions) modeActions.hidden = this.room.modeLetter !== "H";
        const hasItems = this.room.withItems && this.room.modeLetter !== "H";
        if (this.itemButton) this.itemButton.hidden = !hasItems;
        if (!hasItems && this.sheet && !this.sheet.hidden) this.closeSheet();
        const canvas = this.room?.me?.board?.settled?.canvas as HTMLCanvasElement | undefined;
        if (!canvas) {
            this.rect = null;
            this.gestureEl.hidden = true;
            return;
        }
        const box = canvas.getBoundingClientRect();
        if (!box.width || !box.height) {
            this.rect = null;
            this.gestureEl.hidden = true;
            return;
        }
        // The board canvas includes the hidden row above the visible field (21 rows total).
        const field: TouchRect = {
            left: box.left, top: box.top + box.height / 21,
            width: box.width, height: box.height * 20 / 21,
        };
        this.rect = field;
        const padX = Math.max(14, field.width * 0.28);
        const padY = Math.max(8, field.height * 0.04);
        this.gestureEl.hidden = false;
        Object.assign(this.gestureEl.style, {
            left: `${field.left - padX}px`, top: `${field.top - padY}px`,
            width: `${field.width + padX * 2}px`, height: `${field.height + padY * 2}px`,
        });
    }

    /** Release every pointer/gesture held by the touch layer. */
    releaseAll() {
        for (const held of this.pointers.values()) {
            held.element.classList.remove("active");
            this.room.keys?.releaseAction(held.key);
        }
        this.pointers.clear();
        this.gesture.cancel();
        this.room.keys?.releaseAction("touch:gesture:down");
    }
}
