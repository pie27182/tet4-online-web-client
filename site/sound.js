// The game's sounds, by the names of their files, and its music.

import { options } from "./options.js";
import { loadPack } from "./screen.js";

let context, pack, effects;
const sounds = {};                          // decoded ones

/** Browsers allow sound only after a click or a key. */
export async function startSound() {
    context = new AudioContext();
    effects = context.createGain();
    effects.connect(context.destination);
    setVolumes();
    pack = await loadPack("sounds");
}

const decode = async (file) => context.decodeAudioData(await file.arrayBuffer());

/** One of the effects, `TE_SE_...`, or another sound by its whole name. */
export async function play(name) {
    if (!options.effects) return;
    const file = [`te_se_${name}`, name].map((one) => one.toLowerCase())
        .find((one) => one in (pack?.files ?? {}));
    if (!file) return;
    const source = context.createBufferSource();
    source.buffer = await (sounds[file] ??= decode(pack.file(file)));
    source.connect(effects);
    source.start();
}

let music, wanted, alarm, warning = false;

/** Plays a file of game/music over and over. Without a name there is silence. */
export function playMusic(name) {
    if (name === wanted) return;
    wanted = name;
    // Tet4 stops the current stream before starting the next one (0x4b8e40).
    music?.pause();
    music = name && Object.assign(new Audio(`game/music/${name}`), { loop: true });
    setVolumes();
}

/** A separate stream, gated by effects and played at music volume, like Tet4. */
export function warn(on) {
    if (on === warning) return;
    warning = on;
    updateAlarm();
}

function updateAlarm() {
    if (warning && options.effects) {
        alarm ??= new Audio("game/music/te_bg_hurryup");
        alarm.loop = true;
        alarm.volume = options.musicVolume / 100;
        if (alarm.paused) alarm.play().catch(() => {});
    } else if (alarm) {
        alarm.pause();
        alarm.currentTime = 0;
    }
}

/** As the options say. */
export function setVolumes() {
    if (effects) effects.gain.value = options.effects ? options.effectsVolume / 100 : 0;
    updateAlarm();
    if (!music) return;
    music.volume = options.musicVolume / 100;
    if (options.music) music.play().catch(() => {});
    else {
        music.pause();
        music.currentTime = 0;
    }
}
