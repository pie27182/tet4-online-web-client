// Scroll bars and windows with many lines of text, which work as those of the original.

import { write } from "./language.js";

// The letters for changing text: from this size on, in the only size in which they are sharp.
const LETTERS = [[24, "24px", "Mona"], [13, "16px", "Big"],
                 [12, "12px", "Mona"], [0, "10px", "Small"]];

export function setFont(element, { size, bold, color, mode, outline, format }) {
    const { style } = element, [, sharp, family] = LETTERS.find(([from]) => size >= from);
    style.font = `${bold && family === "Mona" ? "bold " : ""}${sharp}/${size}px ${family}`;
    style.wordSpacing = family === "Small" ? "2px" : "";        // texts of the client leave room by spaces of its font
    style.color = color;
    style.textAlign = ["left", "center", "right"][format & 3];
    if (mode === "Outline") {
        style.textShadow = ["1px 0", "-1px 0", "0 1px", "0 -1px"].map((at) => `${at} ${outline}`);
    } else if (mode === "Shadow") style.textShadow = `1px 1px ${outline}`;
}

/** The room, member and chat lists use a scroll value measured in rows. */
export class ScrollBar {
    constructor({ size: [width, length], range }, element) {
        const part = Math.min(width, Math.floor(length / 3));
        const add = (kind, at, height = part) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = `list-scroll-${kind}`;
            button.style.top = `${at}px`;
            button.style.height = `${height}px`;
            element.append(button);
            return button;
        };
        element.classList.add("list-scroll");
        this.element = element;
        this.height = part;
        this.way = length - 3 * part;
        this.changed = () => {};
        const track = add("track", part, length - 2 * part);
        track.tabIndex = -1;
        track.setAttribute("aria-label", "Scroll by page");
        track.onclick = ({ clientY }) => this.move(this.value + this.page *
            (clientY < this.thumb.getBoundingClientRect().top ? -1 : 1));
        const up = add("up", 0), down = add("down", length - part);
        up.setAttribute("aria-label", "Scroll up");
        down.setAttribute("aria-label", "Scroll down");
        up.onclick = () => this.move(this.value - this.step);
        down.onclick = () => this.move(this.value + this.step);
        this.thumb = add("thumb", part);
        this.thumb.setAttribute("role", "scrollbar");
        this.thumb.setAttribute("aria-label", "Scroll");
        this.thumb.setAttribute("aria-valuemin", "0");
        this.thumb.onkeydown = (event) => {
            const value = { ArrowUp: this.value - this.step, ArrowDown: this.value + this.step,
                PageUp: this.value - this.page, PageDown: this.value + this.page,
                Home: 0, End: this.most }[event.key];
            if (value === undefined) return;
            event.preventDefault();
            this.move(value);
        };
        this.thumb.onpointerdown = (press) => {
            if (press.button !== 0 || !this.most || !this.way) return;
            const from = this.value, scale = element.getBoundingClientRect().height / length;
            this.thumb.setPointerCapture(press.pointerId);
            this.thumb.onpointermove = ({ clientY }) => this.move(
                from + (clientY - press.clientY) / scale / this.way * this.most);
        };
        this.thumb.onlostpointercapture = () => this.thumb.onpointermove = null;
        this.wheel(element);
        this.range(range?.[1] ?? 0, 1, range?.[2]);
    }

    range(most, step = 1, page = 10) {
        Object.assign(this, { most: Math.max(most, 0), step, page });
        this.thumb.setAttribute("aria-valuemax", this.most);
        this.move(this.value ?? 0);
    }

    move(value) {
        const before = this.value;
        this.value = Math.min(Math.max(value, 0), this.most);
        this.thumb.style.top = `${this.height + this.way * (this.value / this.most || 0)}px`;
        this.thumb.setAttribute("aria-valuenow", Math.round(this.value));
        if (this.value !== before) this.changed(this.value);
    }

    /** From now on the mouse wheel over this element moves the bar, too. */
    wheel(element) {
        element.addEventListener("wheel", ({ deltaY }) => {
            this.move(this.value + Math.sign(deltaY) * this.step);
        }, { passive: true });
    }
}

/** The room's volume controls use the browser's range input. */
export class SlideBar {
    constructor({ range: [, most], name }, element) {
        const input = this.input = document.createElement("input");
        input.type = "range";
        input.min = 0;
        input.max = most;
        input.className = "room-range";
        input.setAttribute("aria-label", name === "slide_bgm" ? "Music volume" : "Effects volume");
        input.oninput = () => this.changed(input.valueAsNumber);
        this.changed = () => {};
        element.append(input);
    }

    move(value) {
        this.input.value = value;
    }
}

export class TextWindow {
    constructor({ size: [, height], space = 0, fonts }, element, bar) {
        this.fonts = fonts;
        this.bar = bar;
        this.lines = document.createElement("div");
        this.lines.className = "lines";
        this.row = fonts[0].size + space;
        this.rows = Math.floor(height / this.row);
        element.prepend(this.lines);
        if (!bar) return;
        bar.changed = (value) => this.lines.scrollTop = Math.round(value) * this.row;
        bar.wheel(this.lines);
        new ResizeObserver(() => this.toEnd()).observe(this.lines);     // when it is shown
    }

    /** One more line, or several, in one of the window's fonts; the last ones are seen. */
    add(text, font = 0) {
        const line = document.createElement("div");
        setFont(line, this.fonts[font]);
        line.style.lineHeight = `${this.row}px`;
        write(line, text);
        this.lines.append(line);
        if (this.lines.childElementCount > MOST_LINES) this.lines.firstChild.remove();
        this.toEnd();
    }

    /** One line of markup parts: each keeps its own colour, weight and size. */
    addLine({ text, parts = [] }, font = 0) {
        if (!parts.some((part) => part.color || part.bold || part.size)) return this.add(text, font);
        const base = this.fonts[font], line = document.createElement("div");
        setFont(line, base);
        line.style.lineHeight = `${this.row}px`;
        for (const part of parts) {
            const span = document.createElement("span");
            span.textContent = part.text;
            if (part.color) span.style.color = part.color;
            if (part.bold !== base.bold) span.style.fontWeight = part.bold ? "bold" : "normal";
            if (part.size && part.size !== base.size) {
                span.style.fontSize = `${part.size}px`;
                span.style.lineHeight = "inherit";
            }
            line.append(span);
        }
        this.lines.append(line);
        if (this.lines.childElementCount > MOST_LINES) this.lines.firstChild.remove();
        this.toEnd();
    }

    clear() {
        this.lines.replaceChildren();
        this.toEnd();
    }

    toEnd() {
        const last = this.lines.lastChild;
        const rows = last ? (last.offsetTop + last.offsetHeight) / this.row : 0;
        this.bar?.range(rows - this.rows);
        this.bar?.move(this.bar.most);
    }
}

const MOST_LINES = 200;
