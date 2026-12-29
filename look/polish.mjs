// node polish.mjs FOLDER NAME [STATES] [SECONDS] : changes the colours, px and % in the rules for .NAME until the drawing is as near
// to the original as they can bring it, and writes them back into FOLDER/look.css. STATES: 0 normal (default), 1 disabled, 2 hover,
// 3 pressed, 4-7 checked: for each one only the rules of that very state change. For a picture with parts "0,3" means
// [data-part="3"] rules. Letters and small shapes that are not drawn yet do no harm. With "words" at the end it fits the places in
// FOLDER/words.js and the numbers in the rules for ".NAME span" instead: size, spacing, weight, colours, shadows.
import { readFileSync, writeFileSync } from "node:fs";
import { HERE, index, original, open, draw, asClasses, rules, stateOf } from "./lib.mjs";
import { html, WORDS } from "./check.mjs";
const args = process.argv.slice(2), aboutWords = args.includes("words");
const [folder, name, which = "0", seconds = "15"] = args.filter((a) => a !== "words"), dir = folder.startsWith("/") ? folder : HERE + folder, path = dir + "/look.css";
const T = aboutWords ? 120 : 30, button = /Button|Radio|CheckBox/.test(index[name].type), [w, h] = index[name].cell;
const own = new RegExp(`\\.${name}(?![\\w-])`);
function writeWords() {
    writeFileSync(dir + "/words.js", "export const WORDS = {\n" + Object.entries(WORDS).map(([n, list]) => `    ${/^\w+$/.test(n) ? n : JSON.stringify(n)}: [${list.map((w) => "[" + w.map((v) => JSON.stringify(v)).join(", ") + "]").join(list.length > 1 ? ",\n        " : ", ")}],\n`).join("") + "};\n");
}
const { browser, page } = await open();
for (const state of which.split(",").map(Number)) {
    const css = readFileSync(path, "utf8"), all = rules(css), params = [];
    const mine = all.filter(({ selector }) => own.test(selector));
    const wanted = mine.filter(({ selector }) => (button ? stateOf(selector) === state : (selector.match(/data-part="?(\d+)/)?.[1] ?? "0") === String(state)) && /span/.test(selector) === aboutWords);
    const words = structuredClone(WORDS[name] ?? []);
    for (const { body, from } of wanted) for (const m of body.matchAll(/#([0-9a-f]{3,8})\b|(-?\d*\.?\d+)(px|%|deg)/gi)) {
        const start = from + m.index, end = start + m[0].length;
        if (m[1]) {
            const hex = m[1].length < 5 ? [...m[1]].map((c) => c + c).join("") : m[1], color = { start, end, values: hex.match(/../g).map((v) => parseInt(v, 16)) };
            color.values.forEach((_, k) => params.push({ color, k, step: 12, least: 1, low: 0, high: 255 }));
        } else params.push({ start, end, unit: m[3], value: Number(m[2]), step: m[3] === "%" ? 4 : 1, least: m[3] === "px" ? .5 : 1, low: m[2].startsWith("-") ? -99 : 0, high: 999 });
    }
    if (aboutWords) {
        for (const w of words) for (const k of [1, 2]) params.push({ word: w, k, step: 1, least: .5, low: -99, high: 2000 });
        for (const { body, from } of wanted) for (const m of body.matchAll(/(font-weight:\s*|font:\s*)(\d+)/g)) { const start = from + m.index + m[1].length; params.push({ start, end: start + m[2].length, unit: "", value: Number(m[2]), step: 100, least: 100, low: 100, high: 900 }); }
        for (const p of params) if (p.unit === "px") p.least = .25;
    }
    if (!params.length) { console.log(`state ${state}: no rule of that state has numbers to change`); continue; }
    const get = (p) => p.word ? p.word[p.k] : p.color ? p.color.values[p.k] : p.value;
    const text = (changes) => {             // the rules with some parameters changed, as Map(param -> value)
        const spots = new Map();
        for (const p of params) {
            const v = changes.get(p) ?? get(p);
            if (p.word) continue;
            if (p.color) { const s = spots.get(p.color) ?? { start: p.color.start, end: p.color.end, values: [...p.color.values] }; s.values[p.k] = v; spots.set(p.color, s); }
            else spots.set(p, { start: p.start, end: p.end, text: `${Math.round(v * 100) / 100}${p.unit}` });
        }
        return [...spots.values()].map((s) => ({ ...s, text: s.text ?? "#" + s.values.map((v) => v.toString(16).padStart(2, "0")).join("") })).sort((a, b) => a.start - b.start);
    };
    const patched = (changes, from = 0, to = css.length) => { let out = "", at = from; for (const s of text(changes)) if (s.start >= from && s.end <= to) { out += css.slice(at, s.start) + s.text; at = s.end; } return out + css.slice(at, to); };
    const others = readFileSync(HERE + "base.css", "utf8") + all.filter((r) => !mine.includes(r)).map((r) => `${r.selector}{${r.body}}`).join("\n");
    const orig = button ? original(name, state) : original(name, state % index[name].cells[0], Math.floor(state / index[name].cells[0]));
    const most = Math.max(4, Math.floor(1600 / (w + 6)) * Math.floor(1800 / (h + 6)));
    const wordsWith = (changes) => words.map((w) => w.map((v, k) => { const p = params.find((p) => p.word === w && p.k === k); return p && changes.has(p) ? changes.get(p) : v; }));
    const cost = async (list) => {
        const out = [];
        for (let i = 0; i < list.length; i += most) {
            const some = list.slice(i, i + most);
            const sheet = others + some.map((changes, k) => mine.map((r) => `${r.selector.replace(new RegExp(own, "g"), `.${name}.v${k}`)}{${patched(changes, r.from, r.to)}}`).join("\n")).join("\n");
            const pictures = await draw(page, asClasses(sheet), some.map((_, k) => ({ html: html(name, state, state, `v${k}`, wordsWith(some[k])), width: w, height: h })));
            for (const { rgba } of pictures) { let sum = 0; for (let p = 0; p < rgba.length; p++) { const d = Math.abs(rgba[p] - orig.rgba[p]); sum += d < T ? d : T + (d - T) * .02; } out.push(sum / rgba.length); }
        }
        return out;
    };
    let [base] = await cost([new Map()]); const first = base, until = Date.now() + seconds * 1000;
    while (Date.now() < until) {
        const tries = params.flatMap((p) => [1, -1].map((sign) => [p, Math.min(p.high, Math.max(p.low, get(p) + sign * p.step))])).filter(([p, v]) => v !== get(p));
        const costs = await cost(tries.map(([p, v]) => new Map([[p, v]]))), best = new Map();
        tries.forEach(([p, v], i) => { const gain = base - costs[i]; if (gain > .0008 && gain > (best.get(p)?.gain ?? 0)) best.set(p, { v, gain }); });
        for (const p of params) if (!best.has(p)) p.step = Math.max(p.least, p.color ? Math.floor(p.step / 2) : p.step / 2); 
        if (!best.size) { if (params.every((p) => p.step <= p.least || p.done)) break; continue; }
        const order = [...best].sort((a, b) => b[1].gain - a[1].gain), sizes = [...new Set([1, 2, 3, 5, 8, 13, 21, 34, 55, order.length].filter((n) => n <= order.length))];
        const groups = sizes.map((n) => new Map(order.slice(0, n).map(([p, { v }]) => [p, v]))), results = await cost(groups), k = results.indexOf(Math.min(...results));
        for (const [p, v] of groups[k]) if (p.word) p.word[p.k] = v; else if (p.color) p.color.values[p.k] = v; else p.value = v;
        base = results[k];
    }
    writeFileSync(path, patched(new Map()));
    if (aboutWords) {
        WORDS[name] = words; writeWords(); console.log(`${name}: ${JSON.stringify(words)}`);
    }
    console.log(`state ${state}: ${first.toFixed(2)} -> ${base.toFixed(2)}`);
    for (const { selector, from } of rules(readFileSync(path, "utf8")).filter(({ selector }) => wanted.some((r) => r.selector === selector))) { const t = readFileSync(path, "utf8"); console.log(`${selector} {${t.slice(from, t.indexOf("}", from))}}`); }
}
await browser.close();
