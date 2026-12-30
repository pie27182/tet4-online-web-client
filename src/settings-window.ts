// The lobby's settings share the values used by rooms and Single Mode.

import { keysEditor, openKeys } from "./keys-window.ts";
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

/** The settings form shared by the lobby dialog and the entry page's in-window sheet. */
export function createSettingsForm(saved, {
    titleId = "", onClose = () => {}, onKeys = () => openKeys({ english: true }),
} = {}) {
    const input = (type, name, words) => `<label class="setting-row">
        <span>${words}</span><input type="${type}" name="${name}" ${
            type === "range" ? 'min="0" max="100"' : ""}></label>`;
    const form = document.createElement("form");
    form.className = "window settings-window";
    form.method = "dialog";
    form.innerHTML = `<h1${titleId ? ` id="${titleId}"` : ""}>Settings</h1>
        <div class="settings-body">
            ${Object.entries(SWITCHES).map(([name, words]) => input("checkbox", name, words)).join("")}
            ${Object.entries(LEVELS).map(([name, words]) => input("range", name, words)).join("")}
        </div>
        <footer>
            <button type="button" class="window-button" name="keys">Keys</button>
            <button class="window-button">Save</button>
            <button type="button" class="window-button" name="cancel">Cancel</button>
        </footer>`;
    const elements: any = form.elements;
    for (const name in SWITCHES) elements[name].checked = options[name];
    for (const name in LEVELS) elements[name].value = options[name];
    elements.keys.onclick = () => onKeys();
    elements.cancel.onclick = () => onClose();
    form.onsubmit = (event) => {
        event.preventDefault();
        const changes = {};
        for (const name in SWITCHES) changes[name] = elements[name].checked;
        for (const name in LEVELS) changes[name] = elements[name].valueAsNumber;
        choose(changes);
        saved(changes);
        onClose();
    };
    return form;
}

/** One compact sheet for the entry page: game settings, keys and speeds together. */
export function createEntrySettingsForm(saved, { onClose = () => {} } = {}) {
    const input = (type, name, words) => `<label class="setting-row">
        <span>${words}</span><input type="${type}" name="${name}" ${
            type === "range" ? 'min="0" max="100"' : ""}></label>`;
    const editor = keysEditor({ english: true });
    const form = document.createElement("form");
    form.className = "window settings-window entry-settings-window";
    form.method = "dialog";
    form.innerHTML = `<h1>Settings</h1>
        <div class="entry-settings-grid">
            <fieldset class="settings-group">
                <legend>General</legend>
                <div class="general-rows">
                    ${Object.entries(SWITCHES).map(([name, words]) => input("checkbox", name, words)).join("")}
                    ${Object.entries(LEVELS).map(([name, words]) => input("range", name, words)).join("")}
                </div>
            </fieldset>
        </div>
        <output></output>
        <footer>
            <button type="button" class="window-button" name="reset">Reset keys</button>
            <button type="button" class="window-button" name="cancel">Cancel</button>
            <button class="window-button main" name="save">Save</button>
        </footer>`;
    form.querySelector(".entry-settings-grid").prepend(editor.element);
    const elements: any = form.elements;
    for (const name in SWITCHES) elements[name].checked = options[name];
    for (const name in LEVELS) elements[name].value = options[name];
    const output = form.querySelector("output");
    elements.reset.onclick = () => {
        editor.reset();
        output.textContent = "";
    };
    elements.cancel.onclick = onClose;
    form.onsubmit = (event) => {
        event.preventDefault();
        const keys = editor.read();
        if (typeof keys === "string") {
            output.textContent = keys;
            return;
        }
        const changes = {};
        for (const name in SWITCHES) changes[name] = elements[name].checked;
        for (const name in LEVELS) changes[name] = elements[name].valueAsNumber;
        choose({ ...changes, ...keys });
        saved(changes);
        onClose();
    };
    return form;
}

export function openSettings(saved) {
    const dialog = document.createElement("dialog");
    dialog.setAttribute("aria-labelledby", "settings-title");
    dialog.append(createSettingsForm(saved, { titleId: "settings-title", onClose: () => dialog.close() }));
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
}
