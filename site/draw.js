// Buttons, panels and windows that the page draws itself, in place of the original's pictures: how one
// looks is in look/, by the picture's name, and what is written on it is in words.js.
//
// A picture that has no entry in words.js is shown as it is. docs/DRAWING.md says how to draw one.

import { WORDS } from "./words.js";

/** The name under which a picture is drawn, if it is: that of its file. */
export function drawing(picture) {
    const name = picture?.match(/([^/]*)\.\w+$/)[1].replaceAll(" ", "");
    return name in WORDS ? name : undefined;
}

/** Gives an element the look of a picture, with the words as text that can be selected. */
export function draw(pack, picture, element) {
    const name = drawing(picture), [from, to] = pack.files[picture];
    element.classList.add("drawn", name);
    // Of some pictures a piece is shown as it is: a logo, a figure. The others have no bytes.
    if (to > from) element.style.setProperty("--picture", `url(${pack.address(picture)})`);
    element.prepend(...WORDS[name].map(([words, x, y, kind = ""]) => {
        const span = document.createElement("span");
        span.className = kind;
        span.style.left = `${x}px`;
        span.style.top = `${y}px`;
        span.textContent = words;
        return span;
    }));
}

// Pulling the mouse over a button's words selects them: that is no click.
document.addEventListener("click", (event) => {
    if (event.detail && !getSelection().isCollapsed) event.stopPropagation();
}, true);
