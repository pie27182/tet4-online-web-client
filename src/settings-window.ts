// The lobby's settings share the values used by rooms and Single Mode.

import { openKeys } from "./keys-window.ts";
import { choose, options } from "./options.ts";

// The settings window stays in English, like the sign-in window.
const SWITCHES = {
    english: "English",
    music: "Music",
    effects: "Sound effects",
    ghost: "Ghost piece",
    reverse: "Reverse rotation",
};
const LEVELS = {
    musicVolume: "Music volume",
    effectsVolume: "Effects volume",
};

export function openSettings(saved) {
    const input = (type, name, words) => `<label class="setting-row">
        <span>${words}</span><input type="${type}" name="${name}" ${
            type === "range" ? 'min="0" max="100"' : ""}></label>`;
    const dialog = document.createElement("dialog");
    dialog.setAttribute("aria-labelledby", "settings-title");
    dialog.innerHTML = `<form class="window settings-window" method="dialog">
        <h1 id="settings-title">Settings</h1>
        ${Object.entries(SWITCHES).map(([name, words]) => input("checkbox", name, words)).join("")}
        ${Object.entries(LEVELS).map(([name, words]) => input("range", name, words)).join("")}
        <footer>
            <button type="button" class="window-button" name="keys">Keys</button>
            <button class="window-button">Save</button>
            <button type="button" class="window-button" name="cancel">Cancel</button>
        </footer>
    </form>`;
    const form = dialog.querySelector("form")!, elements: any = form.elements;
    for (const name in SWITCHES) elements[name].checked = options[name];
    for (const name in LEVELS) elements[name].value = options[name];
    elements.keys.onclick = () => openKeys({ english: true });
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
