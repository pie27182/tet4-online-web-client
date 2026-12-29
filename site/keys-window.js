// The window for the player's own keys and speeds, as in the desktop launcher.

import { SPEEDS, ownKeys } from "./keys.js";
import { choose, options } from "./options.js";

const ACTIONS = {
    left: "Move left", right: "Move right", down: "Soft drop", drop: "Hard drop",
    clockwise: "Rotate right", counterclockwise: "Rotate left", hold: "Hold",
};
const LIMITS = {
    das: ["DAS", 1000, "until a held key repeats"], arr: ["ARR", 500, "between moves, 0: to the wall"],
    sdf: ["SDF", 500, "between rows, 0: to the ground"],
};
const PLACES = 3;                           // keys for an action
const TAKEN = ["Escape", "Enter", "Tab"];   // the page needs them
const SHORT = { ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", Control: "Ctrl",
                Numpad: "Num ", Key: "", Digit: "", Left: "L", Right: "R" };

/** KeyX: X, ShiftLeft: L Shift. */
function nameOf(code) {
    if (code in SHORT) return SHORT[code];
    const [, side] = code.match(/^(?:Shift|Control|Alt|Meta)(Left|Right)$/) ?? [];
    const name = (side ? code.slice(0, -side.length) : code).replace(/^(Key|Digit|Numpad|Control)/, (word) => SHORT[word]);
    return side ? `${SHORT[side]} ${name}` : name;
}

const make = (tag, values, ...inside) => {
    const element = Object.assign(document.createElement(tag), values);
    element.append(...inside);
    return element;
};

export function openKeys() {
    const boxes = {}, speeds = {};
    let waiting;                            // the box that the next key goes into

    const fill = (box, code) => {
        box.code = code;
        box.textContent = code ? nameOf(code) : "—";
        box.classList.remove("waiting");
    };
    const show = (keys, times) => {
        waiting = null;
        for (const [action, row] of Object.entries(boxes)) row.forEach((box, at) => fill(box, keys?.[action]?.[at]
            ?? (keys ? undefined : ownKeys(action)[at])));
        for (const name in LIMITS) speeds[name].value = times?.[name] ?? SPEEDS[name];
    };
    const stop = () => {
        if (waiting) fill(waiting, waiting.code);
        waiting = null;
    };
    const wait = (box) => {
        stop();
        waiting = box;
        box.textContent = "Press a key";
        box.classList.add("waiting");
    };
    const rows = Object.entries(ACTIONS).map(([action, words]) => {
        boxes[action] = Array.from({ length: PLACES }, () => {
            const box = make("button", { type: "button", className: "key" });
            box.onclick = () => wait(box);
            box.oncontextmenu = (event) => { event.preventDefault(); stop(); fill(box); };
            return box;
        });
        return make("div", { className: "key-row" }, make("span", { textContent: words }), ...boxes[action]);
    });
    const times = Object.entries(LIMITS).map(([name, [words, most, about]]) => {
        speeds[name] = make("input", { type: "number", min: 0, max: most, required: true });
        return make("label", { className: "speed-row" }, words, speeds[name], make("small", {}, `ms ${about}`));
    });
    const button = (words, onclick) => make("button", { type: "button", className: "window-button", onclick }, words);
    const output = make("output");
    const form = make("form", { className: "window keys-window", method: "dialog", onsubmit },
        make("h1", {}, "Keys and speed"),
        make("small", {}, "Click a box and press a key. Esc or the right mouse button empties it."),
        ...rows, ...times, output,
        make("footer", {}, make("button", { className: "window-button main" }, "Save"),
             button("Original", () => show(null, null)), button("Cancel", () => dialog.close())));
    const dialog = make("dialog", {}, form);

    function onsubmit(event) {
        const keys = Object.fromEntries(Object.entries(boxes).map(
            ([action, row]) => [action, row.map(({ code }) => code).filter(Boolean)]));
        const empty = Object.keys(keys).find((action) => !keys[action].length);
        if (empty) {
            event.preventDefault();
            output.textContent = `Set a key for: ${ACTIONS[empty]}.`;
            return;
        }
        const same = Object.entries(keys).every(
            ([action, row]) => row.join() === ownKeys(action).slice(0, PLACES).join());
        choose({ keys: same ? null : keys,
                 speeds: Object.fromEntries(Object.keys(LIMITS).map((name) => [name, Number(speeds[name].value)])) });
    }
    dialog.addEventListener("keydown", (event) => {
        event.stopPropagation();            // the game behind the window does not hear it
        if (!waiting) return;
        event.preventDefault();
        const { code } = event, box = waiting;
        if (code !== "Escape" && TAKEN.includes(code) || !code) return;
        stop();
        if (code === "Escape") return fill(box);
        for (const other of Object.values(boxes).flat()) if (other.code === code) fill(other);  // one key, one action
        fill(box, code);
    });
    dialog.oncancel = (event) => { if (waiting) event.preventDefault(); };
    dialog.onclose = () => dialog.remove();
    show(options.keys, options.speeds);
    document.body.append(dialog);
    dialog.showModal();
}
