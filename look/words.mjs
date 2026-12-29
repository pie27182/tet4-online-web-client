// node words.mjs FOLDER NAME [STATE] : fits the words of a picture to the original's letters: the places in FOLDER/words.js, and in
// FOLDER/look.css font-size, width of the letters (scale: .87 1), letter-spacing, font-weight, colours and shadows of the rules for
// ".NAME span" and ".NAME .KIND".
// The words that share a rule get the same size. Put the words within about 4 px of their place and the size within 3 px first,
// and draw the ground first: letters are compared together with what is behind them.
import { readFileSync, writeFileSync } from "node:fs";
import { HERE, index, original, cut, open, draw, asClasses, rules, stateOf } from "./lib.mjs";
import { html, WORDS } from "./check.mjs";
const [folder, name, stateText = "0"] = process.argv.slice(2), dir = folder.startsWith("/") ? folder : HERE + folder, path = dir + "/look.css", state = Number(stateText);
const [W, H] = index[name].cell, button = /Button|Radio|CheckBox/.test(index[name].type), own = new RegExp(`\\.${name}(?![\\w-])`);
const orig = button ? original(name, state) : original(name, state % index[name].cells[0], Math.floor(state / index[name].cells[0]));
const signs = (WORDS[name] ?? []).filter((w) => !w[0]), words = (WORDS[name] ?? []).filter((w) => w[0]); if (!words.length) { console.log(`no words for ${name} in words.js`); process.exit(); }
const { browser, page } = await open(), T = 110;
let css = readFileSync(path, "utf8");
const rest = () => readFileSync(HERE + "base.css", "utf8") + css;

/** Regions of the words, and how far each variant is from the original there. A variant: { word, x, y, style } */
const boxes = await (async () => {
    await draw(page, asClasses(rest()), [{ html: html(name, state, state, "", words), width: W, height: H }]);
    return page.evaluate(() => { const at = document.querySelector(".drawn").getBoundingClientRect(); return [...document.querySelectorAll(".drawn span")].map((s) => { const r = s.getBoundingClientRect(); return [r.left - at.left, r.top - at.top, r.right - at.left, r.bottom - at.top]; }); });
})();
const regions = boxes.map(([a, b, c, d]) => { const x = Math.max(0, Math.floor(a) - 6), y = Math.max(0, Math.floor(b) - 5); return [x, y, Math.min(W, Math.ceil(c) + 8) - x, Math.min(H, Math.ceil(d) + 6) - y]; });
async function cost(variants) {
    const out = [];
    for (let i = 0; i < variants.length;) {
        const some = []; let area = 0;
        while (i < variants.length && area < 1.3e6 && some.length < 2500) { const [, , w, h] = regions[words.indexOf(variants[i].word)]; area += (w + 6) * (h + 6); some.push(variants[i++]); }
        const pictures = await draw(page, asClasses(rest()), some.map(({ word, x, y, style = "" }) => {
            const [rx, ry, w, h] = regions[words.indexOf(word)];
            const others = [...words.filter((o) => o !== word && overlap(regions[words.indexOf(o)], regions[words.indexOf(word)])), ...signs];
            const inner = html(name, state, state, "", others).replace("</button>", "").replace("</div>", "") + `<span class="${word[3] ?? ""}" style="left:${x}px;top:${y}px;${style}">${word[0]}</span></${button ? "button" : "div"}>`;
            return { html: `<div style="overflow:hidden;width:${w}px;height:${h}px"><div style="left:${-rx}px;top:${-ry}px">${inner}</div></div>`, width: w, height: h };
        }));
        pictures.forEach(({ rgba }, k) => {
            const [rx, ry, w, h] = regions[words.indexOf(some[k].word)], part = cut(orig, rx, ry, w, h).rgba; let sum = 0;
            for (let p = 0; p < rgba.length; p++) sum += Math.min(T, Math.abs(rgba[p] - part[p]));
            out.push(sum / rgba.length);
        });
    }
    return out;
}
const overlap = ([a, b, c, d], [e, f, g, h]) => a < e + g && e < a + c && b < f + h && f < b + d;
const ruleOf = (word) => { const all = rules(css).filter(({ selector }) => own.test(selector) && (word[3] ? new RegExp(`\\.${word[3]}(?![\\w-])`).test(selector) : /span/.test(selector)) && stateOf(selector) === (state && rules(css).some((r) => own.test(r.selector) && /span/.test(r.selector) && stateOf(r.selector) === state) ? state : 0)); return all.at(-1); };
const number = (body, property, otherwise) => Number(body?.match(new RegExp(`(?:^|[\\s;])${property}:\\s*(-?[\\d.]+)`))?.[1] ?? otherwise);
const set = (selector, property, value) => {
    const r = rules(css).filter((r) => r.selector === selector).at(-1), has = new RegExp(`((?:^|[\\s;])${property}:\\s*)[^;}]+`);
    const text = css.slice(r.from, r.to), made = has.test(text) ? text.replace(has, `$1${value}`) : text.replace(/\s*$/, ` ${property}: ${value}; `);
    css = css.slice(0, r.from) + made + css.slice(r.to);
};
const kinds = Map.groupBy(words, (w) => ruleOf(w)?.selector);
for (const [selector, group] of kinds) {
    if (!selector) { console.log("no rule for", group.map((w) => w[0]).join(", ")); continue; }
    const step = async (sizes, widths, spacings, weights, dx, dy) => {
        const variants = group.flatMap((word) => sizes.flatMap((s) => widths.flatMap((w) => spacings.flatMap((l) => weights.flatMap((f) => dx.flatMap((x) => dy.map((y) => ({ word, x: word[1] + x, y: word[2] + y, key: `${s}|${l}|${f}|${w}`, style: `font-size:${s}px;scale:${w} 1;letter-spacing:${l}px;font-weight:${f}` }))))))));
        const costs = await cost(variants), best = new Map();
        variants.forEach((v, i) => { const b = best.get(v.key) ?? new Map(); if (costs[i] < (b.get(v.word)?.cost ?? 1e9)) b.set(v.word, { ...v, cost: costs[i] }); best.set(v.key, b); });
        const total = (m) => [...m.values()].reduce((n, { cost, word }) => n + cost * regions[words.indexOf(word)][2], 0);
        const [key, places] = [...best].sort((a, b) => total(a[1]) - total(b[1]))[0], [s, l, f, w] = key.split("|").map(Number);
        for (const [word, { x, y }] of places) { word[1] = x; word[2] = y; }
        set(selector, "font-size", `${s}px`); set(selector, "letter-spacing", l ? `${l}px` : "0"); set(selector, "font-weight", f); if (w !== 1 || /scale:/.test(rules(css).filter((r) => r.selector === selector).at(-1).body)) set(selector, "scale", `${w} 1`);
        return total(places) / group.reduce((n, w) => n + regions[words.indexOf(w)][2], 0);
    };
    const now = () => { const { body } = rules(css).filter((r) => r.selector === selector).at(-1); return [number(body, "font-size", 12), number(body, "letter-spacing", 0), number(body, "font-weight", 400), number(body, "scale", 1)]; };
    const around = (v, steps) => steps.map((s) => Math.round((v + s) * 100) / 100), few = group.slice(0, 6);
    let [s, l, f, w] = now(); const bitmap = /Galmuri/.test(rules(css).filter((r) => r.selector === selector).at(-1).body);
    const size = bitmap ? [0] : [-3, -2, -1, 0, 1, 2, 3], space = [-1, -.5, 0, .5, 1], bold = bitmap ? [0] : [0];
    // size, width and place first, then the spacing with them
    let c = await step(around(s, size), bitmap ? [1] : [.76, .82, .88, .94, 1], [bitmap ? l : 0], [f], [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5], [-4, -3, -2, -1, 0, 1, 2, 3, 4]); const first = c;
    [s, l, f, w] = now(); c = await step(around(s, bitmap ? [0] : [-1, 0, 1]), bitmap ? [1] : around(w, [-.06, 0, .06]), bitmap ? around(l, space) : [-1, -.5, 0, .5, 1], [f], [-2, -1, 0, 1, 2], [-1, 0, 1]);
    for (const round of [0, 1]) {
        [s, l, f, w] = now(); c = await step(around(s, bitmap ? [0] : [-.5, 0, .5]), bitmap ? [1] : around(w, [-.03, 0, .03]), around(l, bitmap ? [-.5, 0, .5] : [-.25, 0, .25]), bitmap ? [f] : [f - 100, f, f + 100].filter((v) => v >= 100 && v <= 900), bitmap ? [-1, 0, 1] : [-.5, 0, .5], bitmap ? [-1, 0, 1] : [-.5, 0, .5]);
        // colours and shadows, one number after the other
        for (let steps = 24; steps >= 2; steps = Math.floor(steps / 2)) for (let turn = 0; turn < 2; turn++) {
            const { body, from } = rules(css).filter((r) => r.selector === selector).at(-1), tries = [];
            for (const m of body.matchAll(/#([0-9a-f]{3,8})\b/gi)) {
                const hex = m[1].length < 5 ? [...m[1]].map((x) => x + x).join("") : m[1], v = hex.match(/../g).map((x) => parseInt(x, 16));
                v.forEach((_, k) => { for (const d of [-steps, steps]) { const n = [...v]; n[k] = Math.max(0, Math.min(255, n[k] + d)); if (n[k] !== v[k]) tries.push({ at: m.index, end: m.index + m[0].length, text: "#" + n.map((x) => x.toString(16).padStart(2, "0")).join(""), k }); } });
            }
            const shadow = body.match(/text-shadow:[^;]+/); if (shadow && steps >= 12) for (const m of shadow[0].matchAll(/(-?[\d.]+)px/g)) for (const d of [-1, -.5, .5, 1]) { const at = shadow.index + m.index; if (Number(m[1]) + d >= -4) tries.push({ at, end: at + m[0].length, text: `${Number(m[1]) + d}px`, k: 0 }); }
            if (!tries.length) break;
            const styled = (list) => { let out = body; for (const t of [...list].sort((a, b) => b.at - a.at)) out = out.slice(0, t.at) + t.text + out.slice(t.end); return out; };
            const inline = (b) => b.replace(/\/\*[^]*?\*\//g, "").replace(/\s+/g, " ").replaceAll('"', "'");
            const variants = [null, ...tries].flatMap((t) => few.map((word) => ({ word, x: word[1], y: word[2], style: inline(t ? styled([t]) : body), t })));
            const costs = await cost(variants), sums = new Map(); variants.forEach((v, i) => sums.set(v.t, (sums.get(v.t) ?? 0) + costs[i]));
            const base = sums.get(null), good = [...sums].filter(([t, v]) => t && v < base - .002 * few.length).sort((a, b) => a[1] - b[1]).slice(0, 1);
            if (!good.length) break;
            css = css.slice(0, from) + styled(good.map(([t]) => t)) + css.slice(from + body.length); c = good[0][1] / few.length;
        }
    }
    console.log(`${selector} {${rules(css).filter((r) => r.selector === selector).at(-1).body.trim()}}   ${first.toFixed(1)} -> ${c.toFixed(1)}`);
    for (const w of group) console.log("   ", JSON.stringify(w));
}
await browser.close();
writeFileSync(path, css);
writeFileSync(dir + "/words.js", "export const WORDS = {\n" + Object.entries(WORDS).map(([n, list]) => `    ${/^\w+$/.test(n) ? n : JSON.stringify(n)}: [${list.map((w) => "[" + w.map((v) => JSON.stringify(v)).join(", ") + "]").join(",\n        ")}],\n`).join("") + "};\n");
