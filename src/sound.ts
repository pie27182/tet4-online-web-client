// The game's sounds and music through Web Audio: the sound effects come from the
// converted sounds pack, while music and the hurry-up alarm are streamed from
// game/music, decoded lazily, and looped through their own gain nodes.

import { options } from "./options.ts";
import { loadPack } from "./screen.ts";

let context: AudioContext | null = null;
let pack: any = null;
let effects: GainNode | null = null;
let musicGain: GainNode | null = null;
let warningGain: GainNode | null = null;
const sounds: Record<string, Promise<AudioBuffer>> = {};
const buffers: Record<string, AudioBuffer> = {};
const activeSources = new Set<AudioBufferSourceNode>();
const musicBuffers = new Map<string, AudioBuffer>();
const musicLoading = new Map<string, Promise<AudioBuffer>>();
let listenersAdded = false;
const resume = () => { if (context?.state === "suspended") context.resume().catch(() => {}); };
let observer: ((name: string) => void) | null = null;
let musicObserver: ((name: string | null) => void) | null = null;
let musicRequests: (string | null)[] | null = null;

/** Tests observe the effects that would be played, without an AudioContext. */
export function observeSounds(fn: ((name: string) => void) | null) {
    observer = fn;
}

/** Tests observe calls to the music stream, without an AudioContext. */
export function observeMusic(fn: ((name: string | null) => void) | null,
                             requests: (string | null)[] | null = null) {
    musicObserver = fn;
    musicRequests = requests;
}

/** The lobby's Sound toggle gates the main-frame mouse sounds (0x4f59d0). */
export function lobbySound(name: string) {
    if (options.lobbyMusic) play(name);
}

/** The lobby's main-frame sounds (FUN_004f59d0) and the direct dialog clicks. */
export const lobbyClick = () => lobbySound("TETRIS_WAITING_MOUSE_CLICK");
export const gooutClick = () => lobbySound("TETRIS_GOOUT_CLICK");
export const gameroomChange = () => lobbySound("TETRIS_GAMEROOM_CHANGE");
export const waitingClick = () => play("TETRIS_WAITING_MOUSE_CLICK");

/** Browsers allow sound only after a click or a key. */
export async function startSound() {
    if (typeof AudioContext === "undefined") return;
    if (!context) {
        context = new AudioContext();
        if (!listenersAdded) {
            listenersAdded = true;
            addEventListener("pointerdown", resume);
            addEventListener("keydown", resume);
        }
        effects = context.createGain();
        effects.connect(context.destination);
        musicGain = context.createGain();
        musicGain.connect(context.destination);
        warningGain = context.createGain();
        warningGain.connect(context.destination);
    }
    if (context.state === "suspended") context.resume().catch(() => {});
    setVolumes();
    pack = await loadPack("sounds");
    // Soft drop repeats every few milliseconds while held; have its sample ready
    // before the player can press Down.
    preloadEffect("softdrop");
}

const decodeEffect = async (file: Blob) => context!.decodeAudioData(await file.arrayBuffer());

const effectFile = (name: string) => [`te_se_${name}`, name].map((one) => one.toLowerCase())
    .find((one) => one in (pack?.files ?? {}));

function startEffect(buffer: AudioBuffer) {
    if (!options.effects || !context || !effects) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(effects);
    // Hold a reference until it ends: otherwise browsers may collect a playing
    // source while it is still audible (soft drop repeats this every few ms).
    activeSources.add(source);
    source.onended = () => activeSources.delete(source);
    source.start();
}

function decodeCached(file: string) {
    if (buffers[file]) return Promise.resolve(buffers[file]);
    let pending = sounds[file];
    if (!pending) {
        pending = decodeEffect(pack.file(file)).then((buffer) => {
            buffers[file] = buffer;
            return buffer;
        });
        sounds[file] = pending;
    }
    return pending;
}

/** Decode an effect ahead of time so its first playback can start synchronously. */
function preloadEffect(name: string) {
    if (!options.effects || !context) return;
    const file = effectFile(name);
    if (!file || buffers[file]) return;
    decodeCached(file).catch((error) => {
        delete sounds[file];
        console.warn("sound effect failed", file, error);
    });
}

/** One of the effects, `TE_SE_...`, or another sound by its whole name. */
export async function play(name: string) {
    observer?.(name);
    if (!options.effects || !context || !effects) return;
    const file = effectFile(name);
    if (!file) return;
    if (buffers[file]) {
        startEffect(buffers[file]);
        return;
    }
    try {
        const buffer = await decodeCached(file);
        startEffect(buffer);
    } catch (error) {
        delete sounds[file];
        console.warn("sound effect failed", file, error);
    }
}

let wanted: string | null = null;
let musicSource: AudioBufferSourceNode | null = null;
let musicToken = 0;
let fallbackMusic: HTMLAudioElement | null = null;

function stopMusicSource() {
    if (musicSource) {
        musicSource.onended = null;
        try { musicSource.stop(); } catch {}
        musicSource.disconnect();
        musicSource = null;
    }
    if (fallbackMusic) {
        fallbackMusic.pause();
        fallbackMusic = null;
    }
}

function loadMusic(name: string): Promise<AudioBuffer> {
    let pending = musicLoading.get(name);
    if (!pending) {
        pending = (async () => {
            const response = await fetch(`/game/music/${name}`);
            if (!response.ok) throw new Error(`music ${name}: ${response.status}`);
            const data = await response.arrayBuffer();
            const buffer = await context!.decodeAudioData(data);
            // Keep only the current track to stay small on weak machines.
            musicBuffers.clear();
            musicBuffers.set(name, buffer);
            return buffer;
        })();
        musicLoading.set(name, pending);
        pending.finally(() => musicLoading.delete(name)).catch(() => {});
    }
    return pending;
}

async function startMusic() {
    if (!context || !musicGain || !options.music || !wanted || musicSource || fallbackMusic) return;
    const name = wanted, token = ++musicToken;
    let buffer = musicBuffers.get(name);
    try {
        buffer ??= await loadMusic(name);
    } catch (error) {
        // Fall back to the browser's streaming player if Web Audio cannot decode this file.
        if (token !== musicToken || wanted !== name || !options.music) return;
        console.warn("music decode failed, using streaming audio", name, error);
        fallbackMusic = Object.assign(new Audio(`/game/music/${name}`), { loop: true });
        fallbackMusic.volume = options.musicVolume / 100;
        fallbackMusic.play().catch(() => {});
        return;
    }
    if (token !== musicToken || wanted !== name || !options.music || musicSource) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(musicGain);
    source.onended = () => { if (musicSource === source) musicSource = null; };
    musicSource = source;
    source.start();
}

/** Plays a file of game/music over and over. Without a name there is silence. */
export function playMusic(name?: string | null) {
    const next = name || null;
    musicRequests?.push(next);
    musicObserver?.(next);
    if (next === wanted) return;
    wanted = next;
    musicToken++;
    // Tet4 stops the current stream before starting the next one (0x4b8e40).
    stopMusicSource();
    if (next) startMusic();
}

let alarm: AudioBufferSourceNode | null = null;
let alarmWanted = false;
let alarmToken = 0;
let warning = false;

/** A separate stream, gated by effects and played at music volume, like Tet4. */
export function warn(on: boolean) {
    if (on === warning) return;
    warning = on;
    updateAlarm();
}

async function loadAlarm(): Promise<AudioBuffer> {
    const response = await fetch("/game/music/te_bg_hurryup");
    if (!response.ok) throw new Error(`alarm: ${response.status}`);
    return context!.decodeAudioData(await response.arrayBuffer());
}

function updateAlarm() {
    const on = warning && options.effects;
    if (!context || !warningGain) return;
    if (on) {
        if (alarmWanted) return;
        alarmWanted = true;
        const token = ++alarmToken;
        loadAlarm().then((buffer) => {
            if (token !== alarmToken || !alarmWanted || !context || !warningGain) return;
            const source = context.createBufferSource();
            source.buffer = buffer;
            source.loop = true;
            source.connect(warningGain);
            alarm = source;
            source.start();
        }).catch((error) => console.warn("alarm failed", error));
    } else {
        alarmWanted = false;
        alarmToken++;
        if (alarm) {
            try { alarm.stop(); } catch {}
            alarm.disconnect();
            alarm = null;
        }
    }
}

/** As the options say. */
export function setVolumes() {
    if (context) {
        const now = context.currentTime;
        if (effects) effects.gain.setValueAtTime(options.effects ? options.effectsVolume / 100 : 0, now);
        if (musicGain) musicGain.gain.setValueAtTime(options.music ? options.musicVolume / 100 : 0, now);
        if (warningGain) warningGain.gain.setValueAtTime(options.musicVolume / 100, now);
    }
    updateAlarm();
    if (options.music) startMusic();
    else {
        musicToken++;
        stopMusicSource();
    }
    if (fallbackMusic) fallbackMusic.volume = options.musicVolume / 100;
}
