// The game's texts in the language that the player has chosen: Korean, as they are, or English.

import { ENGLISH } from "./english.ts";
import { options } from "./options.ts";

// Those with something in them, such as "%s has left."
const PATTERNS: [RegExp, string][] = Object.entries(ENGLISH).filter(([korean]) => /%[ds]/.test(korean)).map(([korean, english]) => [
    new RegExp(`^${korean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replaceAll("%d", "(-?\\d+)").replaceAll("%s", "(.*)")}$`),
    english]);

export function t(text) {
    if (!options.english || !/[\uac00-\ud7a3]/.test(text) && text !== "English") return text;
    const known = ENGLISH[text] ?? ENGLISH[text.trim()];
    if (known !== undefined) return known;
    for (const [pattern, english] of PATTERNS) {
        const values = pattern.exec(text)?.slice(1).map((value) => ENGLISH[value] ?? value);
        if (values) return english.replace(/%[ds]/g, () => values.shift());
    }
    if (text.includes("\n")) {
        const lines = text.split("\n").map((line) => t(line));
        if (lines.some((line, at) => line !== text.split("\n")[at])) return lines.join("\n");
    }
    return text;
}

/** A text on the screen; it follows the language. */
export function write(element, text) {
    element.korean = String(text);
    element.textContent = t(element.korean);
}

/** The other language, for all that is on the screen already. */
export function relabel(root) {
    for (const element of root.querySelectorAll("*")) {
        if (element.korean !== undefined) element.textContent = t(element.korean);
        element.relabel?.();
    }
}

// ---- The words on a picture. English ones have another length: they take the middle of the Korean ones, or
//      their beginning, in the next smaller letters if there is no room.

const LETTERS = {
    big: "16px Big", strong: "bold 12px Mona", plain: "12px Mona", small: "10px Small",
};
/** What a word may become if it is too long. */
const STEPS = { big: ["big", "strong", "small"], strong: ["strong", "small"], plain: ["plain", "small"], small: ["small"] };
const GAP = 9, ROW = 4;
const context = document.createElement("canvas").getContext("2d");

export const loadLetters = () => Promise.all(Object.values(LETTERS).map((font) => document.fonts.load(font, "Aa가")));

function widthOf(text, size) {
    context.font = LETTERS[size];
    return Math.max(...text.split("|").map((part) => Math.ceil(context.measureText(part).width)));
}

const translated = (words) => {
    const english = words.split("|").map(t).join("|");
    return english[0] === "|" && words[0] !== "|" ? english.slice(1) : english;     // by the part only in English
};

/** Captions beside each other stay alike. */
const ALIKE: [RegExp, string][] = [[/^tap_|^btn(connectmember|guild|friend)$/, "strong"], [/^btnmyinfo|^connectlistbg|^btnque/, "small"]];
const partOf = (kind) => kind.match(/-p\d\b/)?.[0];          // it is there for one part of the picture

export function layOut(name, words, width) {
    if (!options.english || !words.some(([text]) => t(text) !== text || text.includes("|"))) return words;
    const placed = words.map(([text, x, y, kind = "", ...piece]) => {
        const size = Object.keys(STEPS).find((name) => kind.split(" ").includes(name)) ?? "plain";
        return { text, x, y, kind, piece, size, english: translated(text), end: x + widthOf(text, size) };
    });
    const wide = /-wide\b/;
    return placed.map((word) => {
        const { text, x, y, kind, size, english, end } = word;
        if (english === text || wide.test(kind)) return [english, x, y, kind, ...word.piece];
        const others = placed.filter((other) => other !== word && partOf(other.kind) === partOf(kind));
        const near = others.filter((other) => Math.abs(other.y - y) <= ROW);
        const row = near.filter((other) => other.text && (other.end <= x + 2 || other.x >= end - 2));
        const icon = others.some((other) => !other.text && other.x < x && Math.abs(other.y - y) < 16);
        const column = others.some((other) => other.text && other.y !== y && Math.abs(other.x - x) < 2);
        const before = row.filter((other) => other.x < x).sort((one, other) => other.x - one.x)[0];
        const after = row.filter((other) => other.x > x).sort((one, other) => one.x - other.x)[0];
        const from = before ? Math.max(before.placedEnd ?? before.end, 0) + 4 : 3;
        const flows = after && after.x - end <= GAP && after.english !== after.text;    // it makes room itself
        const to = flows ? Infinity : after ? after.x - 3 : width - 3;
        const follows = before && x - before.end < GAP;         // one sentence in several colours
        const middle = (x + end) / 2, centred = !follows && !icon && !column && (width < 130 || Math.abs(middle - width / 2) < 8);
        const steps = STEPS[size], alike = ALIKE.find(([names]) => names.test(name))?.[1];
        let at = Math.max(steps.indexOf(alike), 0), left, needs;
        for (;; at++) {
            needs = widthOf(english, steps[at]);
            left = follows ? from : centred ? Math.round(middle - needs / 2) : x;
            if (left < from && !follows) left = Math.min(from, x);
            if (left + needs <= to || at === steps.length - 1) break;
        }
        word.placedEnd = left + needs;
        return [english, left, y + Math.round((SIZE_OF[size] - SIZE_OF[steps[at]]) / 2),
                kind.replace(size, steps[at])];
    });
}

const SIZE_OF = { big: 16, strong: 12, plain: 12, small: 10 };

/** Fills in the %d and %s of one of the client's texts. */
export const format = (text, ...values) => text.replace(/%[ds]/g, () => values.shift());
