// Pictures that the original draws as one bitmap, and the browser may draw again from HTML and
// CSS in English so their captions can be translated. In the original language the exact bitmap
// is used: it is faster, scales identically and keeps every bevel, gloss and baked caption.
//
// A picture with no entry in words.js is always shown as it is. look/README.md describes how the
// HTML and CSS version is made and compared.

import { layOut } from "./language.ts";
import { options } from "./options.ts";
import { WORDS } from "./words.ts";

/** The name under which a picture may be drawn as HTML, if it is in words.js. */
export function drawing(picture) {
    const [folder, name] = picture?.replaceAll(" ", "").match(/([^/\n]*)\/([^/\n]*)\.\w+$/)?.slice(1) ?? [];
    return [`${folder}-${name}`, name].find((known) => known in WORDS);
}

/** Gives an element its picture and words, choosing native bitmap or translatable HTML by language. */
export function applyPicture(pack, picture, element, item = {}, strip = null) {
    element.picturePack = pack;
    element.pictureSource = picture;
    element.pictureItem = item;
    element.pictureStrip = strip;
    element.relabel = () => paintPicture(element);
    paintPicture(element);
}

/** Keeps the current part, state and label in step when the picture changes its form. */
function paintPicture(element) {
    const { picturePack: pack, pictureSource: picture, pictureItem: item, pictureStrip: strip } = element;
    const name = drawing(picture), known = !!(name && options.english);
    const [from, to] = pack.files[picture] ?? [0, 0], hasBytes = to > from;

    for (const span of element.querySelectorAll(":scope > .word")) span.remove();
    if (element.pictureClassName) element.classList.remove(element.pictureClassName);
    element.pictureClassName = name;

    if (known || !hasBytes) {
        // The translatable HTML and CSS version, or the old fallback when a pack has no bitmap.
        element.classList.remove("press", "original-picture");
        for (const prop of ["background-image", "background-position", "background-repeat", "background-size"]) {
            element.style.removeProperty(prop);
        }
        element.style.removeProperty("--height");
        element.style.removeProperty("--row");
        if (name) {
            element.classList.add("drawn", name);
            if (strip) element.style.setProperty("--width", `${strip.width}px`);
            else element.style.removeProperty("--width");
            if (hasBytes) element.style.setProperty("--picture", `url(${pack.address(picture)})`);
            label(element, name);
        }
        return;
    }

    // The original bitmap: normal tiles use the picture directly; button strips use the same
    // four/eight-state background positioning as the desktop client.
    element.classList.remove("drawn");
    if (element.pictureClassName) element.classList.remove(element.pictureClassName);
    if (strip) {
        element.classList.add("press", "original-picture");
        element.style.removeProperty("background-image");
        element.style.removeProperty("background-position");
        element.style.removeProperty("background-repeat");
        element.style.removeProperty("background-size");
        element.style.setProperty("--picture", `url(${pack.address(picture)})`);
        element.style.setProperty("--width", `${strip.width}px`);
        element.style.setProperty("--height", `${strip.height}px`);
        if (strip.row !== undefined) element.style.setProperty("--row", strip.row);
        return;
    }
    element.classList.remove("press");
    element.classList.add("original-picture");
    element.style.setProperty("--picture", `url(${pack.address(picture)})`);
    element.style.removeProperty("--width");
    element.style.removeProperty("--height");
    const part = Number(element.dataset.part ?? item.split?.[2] ?? 0);
    paintPart(element, item, part);
}

/** Which part of a split picture or text strip is shown. */
export function paintPart(element, item, index) {
    const part = Math.floor(index);
    element.dataset.part = part;
    element.style.setProperty("--part", part);
    if (element.classList.contains("drawn")) {
        show(element, part);
        return;
    }
    if (element.classList.contains("press") || !element.pictureSource) return;
    const { size = [0, 0], split = [1, 1] } = item;
    element.style.backgroundImage = `url(${element.picturePack.address(element.pictureSource)})`;
    element.style.backgroundRepeat = "no-repeat";
    element.style.backgroundPosition = `${-size[0] * (part % split[0])}px ${-size[1] * Math.floor(part / split[0])}px`;
}

/** Draws a plain picture element in the current language. Kept for callers outside Screen. */
export function draw(pack, picture, element, item = {}, strip = null) {
    applyPicture(pack, picture, element, item, strip);
}

function label(element, name) {
    element.prepend(...layOut(name, WORDS[name], parseInt(element.style.width) || 0).map(([words, x, y, kind = "", ...piece]) => {
        const span = document.createElement("span");
        span.className = `word ${kind}`;
        span.style.left = `${x}px`;
        span.style.top = `${y}px`;
        if (piece.length) {                     // of the original's picture, moving with the button's state
            const [width, height, left = x, top = y] = piece;
            span.style.cssText += `width: ${width}px; height: ${height}px; --x: ${left}px; --y: ${top}px`;
        }
        span.textContent = words;
        if (words.includes("|")) span.parts = words.split("|");
        return span;
    }));
    show(element, Number(element.dataset.part ?? 0));
}

/** The words for one part of a picture, such as a digit; data-words is for a second layer in CSS. */
export function show(element, part) {
    for (const span of element.children) {
        if (span.parts) span.dataset.words = span.textContent = span.parts[part] ?? "";
    }
}

// Pulling the mouse over a button's words selects them: that is no click. What a double click on
// a player's name has selected does not count.
document.addEventListener("click", (event) => {
    if (event.detail && event.clientX !== pressed && !getSelection().isCollapsed) event.stopPropagation();
}, true);

// Plain words lie over the rows and buttons that they belong to; the mouse has to reach those as well.
for (const kind of ["click", "dblclick", "contextmenu", "wheel"]) {
    document.addEventListener(kind, (event) => {
        const words = event.target.closest?.("#game .Text, #game .Tile span");
        if (!words || !event.isTrusted) return;
        const { clientX: x, clientY: y } = event;
        const choice = [...document.querySelectorAll("#game .btnradio")].find((button) => {
            const box = button.getBoundingClientRect();
            return x >= box.left && x < box.right && y >= box.top && y < box.bottom;
        });
        const below = choice ?? document.elementsFromPoint(x, y)
            .find((element) => !element.closest(".Text") && !words.contains(element));
        if (!below || below.contains(words)) return;
        event.stopPropagation();
        const EventType = event.constructor as typeof Event;
        if (!below.dispatchEvent(new EventType(kind, event))) event.preventDefault();
    }, { capture: true, passive: false });
}

// The words stand apart from each other. A pull that leaves them would lose them, so it ends at their edge.
let pulled: Element | null, from: [Node, number] | null, pressed: number, mouse: number;
document.addEventListener("pointerdown", ({ target, button, clientX }) => {
    pressed = mouse = clientX;
    pulled = button === 0 && target.closest?.("#game .Text, #game .drawn span");
    from = null;
}, true);
document.addEventListener("pointermove", ({ clientX }) => { mouse = clientX; hold(); }, true);
document.addEventListener("pointerup", () => { hold(); pulled = null; }, true);
document.addEventListener("selectionchange", hold);

function hold() {
    if (!pulled) return;
    const selection = getSelection(), { left, right } = pulled.getBoundingClientRect();
    from ??= pulled.contains(selection.anchorNode) ? [selection.anchorNode, selection.anchorOffset] : [pulled, 0];
    const inside = mouse >= left && mouse < right && pulled.contains(selection.focusNode);
    if (inside || selection.isCollapsed && mouse === pressed) return;
    selection.setBaseAndExtent(from[0], from[1], pulled, mouse < (left + right) / 2 ? 0 : pulled.childNodes.length);
}
