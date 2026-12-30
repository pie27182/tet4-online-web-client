// What the player has chosen, kept in this browser.

const OPTIONS_VERSION = 2;                  // the Korean-default release; older saves may hold English

let saved: any = {};
try {
    saved = JSON.parse(localStorage.options ?? "{}") ?? {};
} catch {
    saved = {};
}
if (saved.version !== OPTIONS_VERSION) {
    // Settings saved before Korean became the default must not keep the whole client in English.
    saved = { ...saved, english: false, version: OPTIONS_VERSION };
    localStorage.options = JSON.stringify(saved);
}

export const options = {
    english: false, numpad: 0, reverse: false, keys: null, speeds: null, lobbyMusic: true,
    ghost: true, music: true, musicVolume: 100, effects: true, effectsVolume: 100,
    ...saved,
};

export function choose(changes) {
    localStorage.options = JSON.stringify(Object.assign(options, changes, { version: OPTIONS_VERSION }));
}
