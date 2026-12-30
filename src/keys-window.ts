// The window for the player's own keys and speeds, as in the desktop launcher.

import { SPEEDS, ownKeys } from "./keys.ts";
import { choose, options } from "./options.ts";

const ACTIONS = {
    left: ["왼쪽 이동", "Move left"], right: ["오른쪽 이동", "Move right"], down: ["소프트 드랍", "Soft drop"],
    drop: ["하드 드랍", "Hard drop"], clockwise: ["시계방향 회전", "Rotate right"],
    counterclockwise: ["반 시계방향 회전", "Rotate left"], hold: ["홀드", "Hold"],
};
const LIMITS: Record<string, [string, number, string[]]> = {
    das: ["DAS", 1000, ["ms  키를 누른 뒤 반복될 때까지", "ms  until a held key repeats"]],
    arr: ["ARR", 500, ["ms  이동 간격, 0: 벽까지 바로", "ms  between moves, 0: to the wall"]],
    sdf: ["SDF", 500, ["ms  낙하 간격, 0: 바닥까지 바로", "ms  between rows, 0: to the ground"]],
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

const make = (tag: string, values: any = {}, ...inside: any[]) => {
    const element = Object.assign(document.createElement(tag), values);
    element.append(...inside);
    return element;
};

/** The key and speed controls, reusable inside the lobby dialog and the entry settings sheet. */
export function keysEditor({ english = options.english } = {}) {
    const say = (words: string[]) => words[Number(english)];
    const boxes: Record<string, any[]> = {}, speeds: Record<string, any> = {};
    let waiting;                            // the box that the next key goes into

    const fill = (box: any, code: any = undefined) => {
        box.code = code;
        box.textContent = code ? nameOf(code) : "—";
        box.classList.remove("waiting");
    };
    const show = (keys: any, times: any) => {
        waiting = null;
        for (const [action, row] of Object.entries(boxes)) row.forEach((box, at) => fill(box, keys?.[action]?.[at]
            ?? (keys ? undefined : ownKeys(action)[at])));
        for (const name in LIMITS) speeds[name].value = times?.[name] ?? SPEEDS[name];
    };
    const stop = () => {
        if (waiting) fill(waiting, waiting.code);
        waiting = null;
    };
    const wait = (box: any) => {
        stop();
        waiting = box;
        box.textContent = say(["키 입력", "Press a key"]);
        box.classList.add("waiting");
    };
    const rows = Object.entries(ACTIONS).map(([action, words]) => {
        boxes[action] = Array.from({ length: PLACES }, () => {
            const box = make("button", { type: "button", className: "key" });
            box.onclick = () => wait(box);
            box.oncontextmenu = (event) => { event.preventDefault(); stop(); fill(box); };
            return box;
        });
        return make("div", { className: "key-row" }, make("span", { textContent: say(words) }), ...boxes[action]);
    });
    const times = Object.entries(LIMITS).map(([name, [words, most, about]]) => {
        speeds[name] = make("input", { type: "number", min: 0, max: most, required: true });
        return make("label", { className: "speed-row" }, words, speeds[name], make("small", {}, say(about)));
    });
    const part = (words, ...inside) => make("fieldset", {}, make("legend", {}, say(words)), ...inside);
    const element = make("div", { className: "keys-editor" },
        part(["조작 키", "Keys"], ...rows, make("small", { className: "keys-note" }, say(
            ["칸을 클릭하고 키를 누르세요. Esc 또는 오른쪽 클릭: 지우기", "Click a box and press a key. Esc or a right click empties it."]))),
        part(["속도", "Speed"], ...times));

    function read() {
        const keys = Object.fromEntries(Object.entries(boxes).map(
            ([action, row]) => [action, row.map(({ code }) => code).filter(Boolean)]));
        const empty = Object.keys(keys).find((action) => !keys[action].length);
        if (empty) return say(["키를 지정하세요: ", "Set a key for: "]) + say(ACTIONS[empty]);
        const same = Object.entries(keys).every(
            ([action, row]) => row.join() === ownKeys(action).slice(0, PLACES).join());
        return { keys: same ? null : keys,
                 speeds: Object.fromEntries(Object.keys(LIMITS).map((name) => [name, Number(speeds[name].value)])) };
    }

    element.addEventListener("keydown", (event) => {
        if (!waiting) return;
        event.stopPropagation();            // do not close the sheet while choosing a key
        event.preventDefault();
        const { code } = event, box = waiting;
        if (code !== "Escape" && TAKEN.includes(code) || !code) return;
        stop();
        if (code === "Escape") return fill(box);
        for (const other of Object.values(boxes).flat()) if (other.code === code) fill(other);  // one key, one action
        fill(box, code);
    });
    show(options.keys, options.speeds);
    return { element, read, reset: () => show(null, null) };
}

/** The lobby's own keys and speed dialog. */
export function createKeysForm({ english = options.english, titleId = "", onClose = () => {} } = {}) {
    const say = (words: string[]) => words[Number(english)];
    const editor = keysEditor({ english });
    const button = (words, onclick) => make("button", { type: "button", className: "window-button", onclick }, words);
    const output = make("output", {});
    const form = make("form", { className: "window keys-window", method: "dialog" },
        make("h1", titleId ? { id: titleId } : {}, say(["키 / 속도 설정", "Keys and speed"])),
        make("div", { className: "keys-body" }, editor.element),
        output,
        make("footer", {}, make("button", { className: "window-button" }, say(["저장", "Save"])),
             button(say(["기본값", "Original"]), editor.reset),
             button(say(["취소", "Cancel"]), onClose)));
    form.onsubmit = (event) => {
        event.preventDefault();
        const changes = editor.read();
        if (typeof changes === "string") {
            output.textContent = changes;
            return;
        }
        choose(changes);
        onClose();
    };
    form.addEventListener("keydown", (event) => {
        event.stopPropagation();            // the game behind the window does not hear it
        if (event.key === "Escape") {
            event.preventDefault();
            onClose();
        }
    });
    return form;
}

/** In the language of the game. */
export function openKeys({ english = options.english } = {}) {
    const dialog = make("dialog", {});
    dialog.setAttribute("aria-labelledby", "keys-title");
    dialog.append(createKeysForm({ english, titleId: "keys-title", onClose: () => dialog.close() }));
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
}
