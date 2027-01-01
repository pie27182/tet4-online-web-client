// Scroll bars and windows with many lines of text, which work as those of the original.

import { draw, drawing } from "./draw.ts";
import { write } from "./language.ts";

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

/** A bar whose value goes from 0 to `most`. Its picture has four rows, each as high as the bar is
 *  wide or so: the button up, what is behind the thumb, the thumb and the button down. */
export class ScrollBar {
    [key: string]: any;
    constructor({ size, range, picture }, element, pack) {
        const [, , width, height] = pack.files[picture], part = this.height = height / 4;
        const lies = size[0] > size[1], length = Math.max(...size);
        this.start = lies ? "left" : "top";
        const add = (row, at, long = part) => {
            const button = document.createElement("button"), { style } = button;
            if (drawing(picture)) draw(pack, picture, button);
            else {
                button.className = "press";
                style.setProperty("--picture", `url(${pack.address(picture)})`);
                style.setProperty("--width", `${width / 4}px`);
                style.setProperty("--height", `${part}px`);
                style.setProperty("--row", row);
            }
            button.dataset.part = row;
            style.width = `${lies ? long : width / 4}px`;
            style.height = `${lies ? part : long}px`;
            style[this.start] = `${at}px`;
            element.append(button);
            return button;
        };
        element.style.overflow = "hidden";
        this.element = element;
        this.way = length - 3 * part;       // of the thumb
        this.changed = () => {};
        const track = add(1, part, length - 2 * part);
        if (lies && !drawing(picture)) {        // the vertical ones show nothing there
            track.className = "";
            track.style.background = `url(${pack.address(picture)}) 0 ${-part}px repeat-x`;
        }
        track.onclick = (click) => {
            const above = click[lies ? "clientX" : "clientY"] < this.thumb.getBoundingClientRect()[this.start];
            this.move(this.value + (above ? -this.page : this.page));
        };
        add(0, 0).onclick = () => this.move(this.value - this.step);
        add(3, length - part).onclick = () => this.move(this.value + this.step);
        this.thumb = add(2, part);
        this.thumb.onpointerdown = (press) => {
            const from = this.value, scale = element.getBoundingClientRect()[lies ? "width" : "height"] / length;
            const place = lies ? "clientX" : "clientY";
            this.thumb.setPointerCapture(press.pointerId);
            this.thumb.onpointermove = (move) => this.move(
                from + (move[place] - press[place]) / scale / this.way * this.most);
        };
        this.thumb.onpointerup = () => this.thumb.onpointermove = null;
        this.wheel(element);
        this.range(range?.[1] ?? 0, 1, range?.[2]);
    }

    range(most, step = 1, page = 10) {
        Object.assign(this, { most: Math.max(most, 0), step, page });
        this.move(this.value ?? 0);
    }

    move(value) {
        const before = this.value;
        this.value = Math.min(Math.max(value, 0), this.most);
        this.thumb.style[this.start] = `${this.height + this.way * (this.value / this.most || 0)}px`;
        if (this.value !== before) this.changed(this.value);
    }

    /** From now on the mouse wheel over this element moves the bar, too. */
    wheel(element) {
        element.addEventListener("wheel", ({ deltaY }) => {
            this.move(this.value + Math.sign(deltaY) * this.step);
        }, { passive: true });
    }
}

/** A bar with a thumb to pull. Its picture is full above and empty below. */
export class SlideBar {
    [key: string]: any;
    constructor({ size: [length], range: [, most], picture, thumb }, element, pack) {
        const [, , width, height] = pack.files[thumb];
        const add = (name, row) => {
            const part = document.createElement("div");
            if (drawing(name)) draw(pack, name, part);
            else part.style.background = `url(${pack.address(name)}) 0 ${-row * height}px no-repeat`;
            part.dataset.part = row;
            part.style.height = `${height}px`;
            element.append(part);
            return part;
        };
        add(picture, 1).style.width = `${length}px`;
        Object.assign(this, { full: add(picture, 0), thumb: add(thumb, 0), way: length - width / 4, most });
        this.thumb.style.width = `${width / 4}px`;
        this.changed = () => {};
        element.style.height = `${height}px`;
        element.onpointerdown = (event) => {
            element.setPointerCapture(event.pointerId);
            element.onpointermove = ({ clientX }) => {
                const { left, width: shown } = element.getBoundingClientRect();
                const x = (clientX - left) / shown * length - width / 8;
                this.move(Math.round(Math.min(Math.max(x / this.way, 0), 1) * most));
                this.changed(this.value);
            };
            element.onpointermove(event);
        };
        element.onpointerup = () => element.onpointermove = null;
    }

    move(value) {
        this.value = value;
        const x = this.way * value / this.most;
        this.thumb.style.left = `${x}px`;
        this.full.style.width = `${x + 4}px`;
    }
}

export class TextWindow {
    [key: string]: any;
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
            write(span, part.text);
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
        if (!this.bar) return void (this.lines.scrollTop = this.lines.scrollHeight);
        this.bar.range(rows - this.rows);
        this.bar.move(this.bar.most);
    }
}

const MOST_LINES = 200;
