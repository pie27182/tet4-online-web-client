// The original client's screens add a few properties to DOM elements (their picture, words,
// animation/effect handles). These augmentations keep the UI modules ergonomic without
// weakening the gameplay modules, which are typed explicitly.
export {};

declare global {
    interface Element { [key: string]: any; }
    interface HTMLElement { [key: string]: any; }
    interface HTMLSpanElement { parts?: string[]; }
    interface HTMLFormControlsCollection { [key: string]: any; }
    interface EventTarget { [key: string]: any; }
    interface Event { [key: string]: any; }
}
