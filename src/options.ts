// What the player has chosen, kept in this browser.

export const options = {
    english: false, numpad: 0, reverse: false, keys: null, speeds: null, lobbyMusic: true,
    ghost: true, music: true, musicVolume: 100, effects: true, effectsVolume: 100,
    ...JSON.parse(localStorage.options ?? "{}"),
};

export function choose(changes) {
    localStorage.options = JSON.stringify(Object.assign(options, changes));
}
