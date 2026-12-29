// Buttons, panels and windows that the page draws itself, in place of the original's pictures: how one
// looks is in look/, by the picture's name, and what is written on it is in words.js.
//
// A picture that has no entry in words.js is shown as it is. look/README.md says how to draw one.

import { layOut } from "./language.js";
import { WORDS } from "./words.js";

/** The name under which a picture is drawn, if it is: that of its file, or FOLDER-FILE if two have one name. */
export function drawing(picture) {
    const [folder, name] = picture?.replaceAll(" ", "").match(/([^/]*)\/([^/]*)\.\w+$/)?.slice(1) ?? [];
    return [`${folder}-${name}`, name].find((known) => known in WORDS);
}

/** Gives an element the look of a picture, with the words as text that can be selected. */
export function draw(pack, picture, element) {
    const name = drawing(picture), [from, to] = pack.files[picture] ?? [0, 0];
    element.classList.add("drawn", name);
    // Of some pictures a piece is shown as it is: a logo, a figure. The others have no bytes.
    if (to > from) element.style.setProperty("--picture", `url(${pack.address(picture)})`);
    element.relabel = () => label(element, name);
    element.relabel();
}

function label(element, name) {
    for (const span of element.querySelectorAll(":scope > .word")) span.remove();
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

// Pulling the mouse over a button's words selects them: that is no click.
document.addEventListener("click", (event) => {
    if (event.detail && !getSelection().isCollapsed) event.stopPropagation();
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
        if (!below.dispatchEvent(new event.constructor(kind, event))) event.preventDefault();
    }, { capture: true, passive: false });
}

// The words stand apart from each other. A pull that leaves them would lose them, so it ends at their edge.
let pulled, from, pressed, mouse;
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
    selection.setBaseAndExtent(...from, pulled, mouse < (left + right) / 2 ? 0 : pulled.childNodes.length);
}
