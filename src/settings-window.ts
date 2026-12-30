// The lobby's settings share the values used by rooms and Single Mode.

import { openKeys } from "./keys-window.ts";
import { choose, options } from "./options.ts";

const SWITCHES = {
    english: ["English", "한국어"],
    music: ["배경음악", "Music"],
    effects: ["효과음", "Sound effects"],
    ghost: ["고스트 모드", "Ghost piece"],
    reverse: ["회전방향 변경", "Reverse rotation"],
};
const LEVELS = {
    musicVolume: ["배경음악 음량", "Music volume"],
    effectsVolume: ["효과음 음량", "Effects volume"],
};

export function openSettings(saved) {
    const word = (labels) => labels[Number(options.english)];
    const input = (type, name, words) => `<label class="setting-row">
        <span>${word(words)}</span><input type="${type}" name="${name}" ${
            type === "range" ? 'min="0" max="100"' : ""}></label>`;
    const dialog = document.createElement("dialog");
    dialog.setAttribute("aria-labelledby", "settings-title");
    dialog.innerHTML = `<form class="window settings-window" method="dialog">
        <h1 id="settings-title">${word(["설정", "Settings"])}</h1>
        ${Object.entries(SWITCHES).map(([name, words]) => input("checkbox", name, words)).join("")}
        ${Object.entries(LEVELS).map(([name, words]) => input("range", name, words)).join("")}
        <footer>
            <button type="button" class="window-button" name="keys">${word(["키설정", "Keys"])}</button>
            <button class="window-button">${word(["저장", "Save"])}</button>
            <button type="button" class="window-button" name="cancel">${word(["취소", "Cancel"])}</button>
        </footer>
    </form>`;
    const form = dialog.querySelector("form")!, elements: any = form.elements;
    for (const name in SWITCHES) elements[name].checked = options[name];
    for (const name in LEVELS) elements[name].value = options[name];
    elements.keys.onclick = () => openKeys();
    elements.cancel.onclick = () => dialog.close();
    form.onsubmit = () => {
        const changes = {};
        for (const name in SWITCHES) changes[name] = elements[name].checked;
        for (const name in LEVELS) changes[name] = elements[name].valueAsNumber;
        choose(changes);
        saved(changes);
    };
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
}
