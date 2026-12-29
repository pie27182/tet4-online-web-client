// node look/type.mjs [AREA ...]: sets the words of drawings in the four letters of the page.
//
//   huge    Galmuri9, 20px, each pixel four        what one presses most
//   big     Galmuri14, 15px, one pixel bolder     the large buttons
//   strong  Galmuri11 Bold, 12px                  buttons, headings
//   plain   Galmuri11, 12px                       text
//   small   Galmuri9, 10px                        what has no room for more
//   tiny    Galmuri7, 8px                         the rights
//
// These are pixel letters: they are sharp only in their own size, on whole pixels, never scaled. So sizes, widths and
// shadows of letters do not belong into look/*.css; colours do. Each word keeps its place: its middle in a button, its
// left edge elsewhere, and what follows on the same line moves along.

import { readFileSync, writeFileSync } from "node:fs";
import { SITE, open } from "./lib.mjs";
import { WHOLE, html } from "./check.mjs";

const { WORDS } = await import(SITE + "words.js");
const index = JSON.parse(readFileSync(new URL("index.json", import.meta.url)));
const TYPES = ["huge", "big", "strong", "plain", "small", "tiny"], LETTERS = /^(font.*|letter-spacing|word-spacing|text-shadow|scale|-webkit-text-stroke.*)$/;
const text = readFileSync(SITE + "words.js", "utf8"), areas = process.argv.slice(2);
const names = [];                           // [name, area]
let area = "";
for (const line of text.split("\n")) {
    area = line.match(/^    \/\/ .*look\/([\w-]+)\.css/)?.[1] ?? area;
    const name = line.match(/^    "?([\w-]+)"?: \[/)?.[1];
    if (name in WORDS && name in index && (!areas.length || areas.includes(area))) names.push(name);
}
// Neighbours whose words have to be alike, though one has less room than another.
const ALIKE = [["btnmyitem", "btnshop", "btnsinglemode", "btncreateroom", "btndirect", "btnoption"],
               ["tap_tip", "tap_option", "tap_map", "tap_keysetting", "tap_myinfor"]];
const isButton = (name) => /Button|Radio|CheckBox/.test(index[name].type);
const { browser, page } = await open();
const page_ = readFileSync(SITE + "style.css", "utf8");
const base = readFileSync(new URL("base.css", import.meta.url), "utf8")
    + page_.match(/@font-face.*/g).join("\n").replaceAll("url(", "url(http://look.test/");
const letters = page_.match(/:where\(\.drawn span\)[^]*?(?=\.drawn span:not)/)[0];

/** Every word of the drawings: where its letters are, and how they look. */
async function measure(css, set = "") {
    const body = names.map((name) => `<div class="holder" style="position:relative;height:800px">${
        html(name, "normal", 0, "", WORDS[name]).replace(/>(<span)/, ">$1")}</div>`).join("");
    await page.setContent(`<style>${base}</style><style>${css}</style><style>${set} .drawn span { display: block !important; }</style><div id="game">${body}</div>`);
    await page.evaluate(() => document.fonts.ready.then(() => Promise.all([...document.fonts].map((font) => font.load()))));
    return page.evaluate(async (names) => {
        const context = document.createElement("canvas").getContext("2d"), all = {};
        for (const [at, drawing] of [...document.querySelectorAll(".holder > *")].entries()) {
            const picture = new Image(), paper = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
            picture.crossOrigin = "";
            picture.src = `http://look.test/S/look/orig/${names[at]}.png`;
            await picture.decode();
            Object.assign(paper.canvas, { width: picture.width, height: picture.height });
            paper.drawImage(picture, 0, 0);
            /** How light it is behind these words: most of the original's points there. */
            const behind = ({ left, top, width, height }) => {
                const { data } = paper.getImageData(Math.max(0, left), Math.max(0, top), Math.max(1, width), Math.max(1, height));
                const points = Array.from({ length: data.length / 4 }, (_, i) => .3 * data[4 * i] + .6 * data[4 * i + 1] + .1 * data[4 * i + 2]);
                return points.sort((a, b) => a - b)[points.length >> 1];
            };
            const home = drawing.getBoundingClientRect();
            all[names[at]] = [...drawing.querySelectorAll("span")].map((span) => {
                const box = span.getBoundingClientRect(), style = getComputedStyle(span);
                const size = parseFloat(style.fontSize), words = span.textContent;
                context.font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
                const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = context.measureText("가");
                const ink = context.measureText(words.split("\n")[0]);
                const high = parseFloat(style.scale.split(" ")[1] ?? style.scale) || 1;
                const row = parseFloat(style.lineHeight) || size;
                const middle = (row - up - down) / 2 + up - (ink.actualBoundingBoxAscent - ink.actualBoundingBoxDescent) / 2;
                const [r, g, b] = style.color.match(/[\d.]+/g).map(Number);
                return { words, left: box.left - home.left, top: box.top - home.top, width: box.width, middle: box.top - home.top + middle * high,
                         size: size * high, weight: Number(style.fontWeight), light: .3 * r + .6 * g + .1 * b,
                         paper: behind({ left: box.left - home.left, top: box.top - home.top, width: box.width, height: box.height }),
                         shown: style.display !== "none" };
            });
        }
        return all;
    }, names);
}

// What was there without a rule of its own had the letters of drawings that are not set yet.
const before = await measure(WHOLE(), ":where(.drawn span) { font: 600 12px/1 Caption; transform-origin: 0 0; }");
for (const name of names) WORDS[name].forEach((word, at) => {
    const was = before[name][at];
    if (!word[0]) return;
    const kinds = (word[3] ?? "").split(" ").filter((kind) => kind && ![...TYPES, "dark"].includes(kind));
    const type = was.size >= 18 ? "huge" : was.size >= 13.6 ? "big" : was.size < 9 ? "tiny" : was.size < 10.6 ? "small" : was.weight >= (isButton(name) ? 450 : 600) ? "strong" : "plain";
    word[3] = [...kinds, type, ...was.light < 110 || was.paper > 170 && was.light < 225 ? ["dark"] : []].join(" ");
});

// ---- The style sheets lose what is said about letters

const files = [...new Set([...readFileSync(SITE + "index.html", "utf8").matchAll(/look\/([\w-]+)\.css/g)].map((m) => m[1]))]
    .filter((file) => !areas.length || areas.includes(file));
const colours = {};                         // those of words: how often each is there
const near = {};                            // and which of the more frequent ones stands for it
const rgb = (colour) => (colour.length < 6 ? [...colour.slice(1)].map((c) => c + c) : colour.slice(1).match(/../g)).slice(0, 3).map((c) => parseInt(c, 16));
for (const last of [false, true]) for (const file of files) {
    const path = `${SITE}look/${file}.css`, css = readFileSync(path, "utf8");
    const parts = [...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)];
    const hits = await page.evaluate((selectors) => selectors.map((selector) => {
        const plain = selector.replace(/\/\*[^]*?\*\//g, "").replace(/:not\([^)]*\)|::?(hover|active|disabled|enabled|before|after)|\.checked|\[data-part[^\]]*\]/g, "");
        try { return [...document.querySelectorAll(plain)].some((e) => e.matches(".drawn span") && e.textContent); } catch { return false; }
    }), parts.map(([, selector]) => selector.trim()));
    let out = "", from = 0;
    parts.forEach((part, at) => {
        out += css.slice(from, part.index);
        from = part.index + part[0].length;
        if (!hits[at] || /::(before|after)/.test(part[1])) return out += part[0];
        for (const [, colour] of part[2].matchAll(/(?<![\w-])color: (#[0-9a-f]{3,6})\b/g)) colours[colour] = (colours[colour] ?? 0) + 1;
        const rest = part[2].replace(/(?<![\w-])color: (#[0-9a-f]{3,6})\b/g, (all, colour) => `color: ${near[colour] ?? colour}`).replace(/\s*([\w-]+)\s*:((?:\([^)]*\)|[^;])*);?/g, (all, property) => LETTERS.test(property) ? "" : all);
        if (rest.replace(/\/\*[^]*?\*\//g, "").trim()) out += `${part[1]}{${rest.replace(/\s+$/, "")}${part[2].match(/\s*$/)[0]}}`;
        else out += part[1].match(/^\s*(\/\*[^]*?\*\/)?/)[0].trimEnd();
    });
    if (last) writeFileSync(path, out + css.slice(from));
    else if (file === files.at(-1)) {
        const kept = [];
        for (const colour of Object.keys(colours).sort((a, b) => colours[b] - colours[a])) {
            const far = (other) => Math.hypot(...rgb(colour).map((value, at) => value - rgb(other)[at]));
            const best = kept.sort((a, b) => far(a) - far(b))[0];
            if (best && far(best) < 30) near[colour] = best;
            else kept.push(colour);
        }
        console.log(`${Object.keys(colours).length} colours of words are now ${kept.length}`);
    }
}

// ---- Places

const SPACE = 4;
for (let turn = 0; turn < 6; turn++) {
    const now = await measure(WHOLE(), letters);
    for (const name of names) {
        const small = [];                   // the lines that have become too long
        let ahead = null;                   // the word before on the same line: where it ended, and where it ends
        WORDS[name].forEach((word, at) => {
            const was = before[name][at], is = now[name][at];
            if (!word[0]) return;
            const follows = ahead && Math.abs(ahead.middle - was.middle) < 3 && was.left - ahead.ended < 7 && was.left - ahead.ended > -4;
            const sign = before[name].some((other) => !other.words && Math.abs(other.top - was.middle) < 14
                && other.left < was.left && was.left - other.left - other.width < 16);
            let left = was.left;            // beside a sign, too
            if (isButton(name) && !sign) left += (was.width - is.width) / 2;
            if (follows) left = ahead.ends + (was.left - ahead.ended > 2 ? SPACE : 0);
            word[1] = Math.round(word[1] + left - is.left);
            word[2] = Math.round(word[2] + was.middle - is.middle);
            ahead = { middle: was.middle, ended: was.left + was.width, ends: left + is.width };
            const { cell: [width] } = index[name], over = left + is.width > width - 3 && was.left + was.width < width - 3;
            if (turn < 3 && (over || !isButton(name) && is.width > was.width * 1.22 + 3)) small.push(was.middle);
        });
        // The words of one line, or of one button, stay alike.
        if (turn < 3) WORDS[name].forEach((word, at) => {
            if (!word[0] || !small.some((middle) => isButton(name) || Math.abs(middle - before[name][at].middle) < 3)) return;
            word[3] = word[3].replace(/huge|big|strong|plain/, (type) => TYPES[TYPES.indexOf(type) + (type === "strong" ? 2 : 1)]);
        });
    }
    if (turn < 5) for (const name of names) if (!isButton(name)) WORDS[name].forEach((word, at) => {
        const line = WORDS[name].filter((other, i) => other[0] && Math.abs(before[name][i].middle - before[name][at].middle) < 3);
        if (word[0] && line.some((other) => /small/.test(other[3]))) word[3] = word[3].replace(/huge|big|strong|plain/, "small");
    });
    for (const group of ALIKE.map((all) => all.filter((name) => names.includes(name)))) {
        const words = group.flatMap((name) => WORDS[name]).filter(([text]) => text), kind = /huge|big|strong|plain|small/;
        const least = Math.max(...words.map((word) => TYPES.indexOf(word[3].match(kind)[0])));
        if (turn < 5) for (const word of words) word[3] = word[3].replace(kind, TYPES[least]);
    }
}
await browser.close();

const entry = ([name, words]) => {
    const lines = [`    ${/^[a-z_]\w*$/i.test(name) ? name : JSON.stringify(name)}: [`];
    for (const word of words.map((one) => `[${one.map((part) => JSON.stringify(part)).join(", ")}]`)) {
        if (lines.at(-1).length + word.length > 100) lines.push("        ");
        lines[lines.length - 1] += (/[[ ]$/.test(lines.at(-1)) ? "" : " ") + word + ",";
    }
    return lines.join("\n").replace(/,$/, "") + "],";
};
const out = [];
let skip = false;
for (const line of text.split("\n")) {
    const name = line.match(/^    "?([\w-]+)"?: \[/)?.[1];
    if (name) { skip = true; out.push(entry([name, WORDS[name]])); }
    else if (/^    \/\/|^\S|^$/.test(line)) { skip = false; out.push(line); }
    else if (!skip) out.push(line);
}
writeFileSync(SITE + "words.js", out.join("\n"));
console.log(`${names.length} drawings set`);
