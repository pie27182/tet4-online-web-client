// What the player has chosen, kept in this browser.

export const options = {
    ghost: true, music: true, musicVolume: 100, effects: true, effectsVolume: 100,
    ...JSON.parse(localStorage.options ?? "{}"),
};

export function choose(changes) {
    localStorage.options = JSON.stringify(Object.assign(options, changes));
}
