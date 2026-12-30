// node check.mjs FOLDER NAME[:STATE,STATE] ... : draws pictures by FOLDER/look.css and FOLDER/words.js and compares them with the
// original's. Says how far they are from it and writes FOLDER/check/NAME.png: original | drawn | difference x 6, a row for each state.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { HERE, SITE, index, original, open, draw, asClasses, classesOf, writePng, STATES } from "./lib.mjs";
const [folder, ...names] = process.argv.slice(2);
const dir = (folder ?? "").startsWith("/") ? folder : HERE + folder, site = folder === "site";
export const WHOLE = () => readdirSync(SITE + "look").filter((f) => f.endsWith(".css")).map((f) => readFileSync(SITE + "look/" + f, "utf8")).join("\n")
    .replaceAll(/url\((["']?)(?!data:|https?:|\/|look\/|var\()([^"')]+)\1\)/g, "url($1look/$2$1)");
const css = readFileSync(HERE + "base.css", "utf8") + (site ? WHOLE() : existsSync(dir + "/look.css") ? readFileSync(dir + "/look.css", "utf8") : "");
const { WORDS } = site ? await import(new URL("../src/words.ts", import.meta.url).pathname) : existsSync(dir + "/words.js") ? await import(dir + "/words.js") : { WORDS: {} };
export { WORDS };
export function html(name, state, part, extra = "", own = WORDS[name] ?? []) {
    const { type, cell: [w, h] } = index[name], button = /Button|Radio|CheckBox/.test(type);
    const words = own.map(([all, x, y, kind = "", width, height, left = x, top = y]) => { const text = all.includes("|") ? all.split("|")[part ?? 0] ?? "" : all;
        return `<span class="word ${kind}" data-words="${text}" style="left:${x}px;top:${y}px${width ? `;width:${width}px;height:${height}px;--x:${left}px;--y:${top}px` : ""}">${text}</span>`; }).join("");
    const tag = button ? "button" : "div";
    return `<${tag} class="drawn ${name} ${button ? classesOf(state) : ""} ${extra}" ${button ? "" : `data-part="${part}"`} style="width:${w}px;height:${h}px;--width:${button ? w : 0}px;--picture:url(http://look.test/S/look/orig/${name}.png)">${words}</${tag}>`;
}
if (process.argv[1].endsWith("check.mjs")) {
    const { browser, page } = await open(), list = [];
    for (const each of names) {
        const [name, which] = each.split(":"), i = index[name];
        if (!i) { console.log(`${name}: no such picture`); continue; }
        const button = /Button|Radio|CheckBox/.test(i.type), count = i.cells[0] * i.cells[1];
        const states = which ? which.split(",").map(Number) : [...Array(count).keys()];
        for (const state of states) list.push({ name, state, button, html: html(name, state, state), width: i.cell[0], height: i.cell[1] });
    }
    const drawn = await draw(page, asClasses(css), list);
    const boxes = await page.evaluate(() => [...document.querySelectorAll("#game > div")].map((holder) => {
        const at = holder.getBoundingClientRect();
        return [...holder.querySelectorAll("span")].map((s) => { const r = s.getBoundingClientRect(); return [r.left - at.left - 3, r.top - at.top - 2, r.right - at.left + 3, r.bottom - at.top + 3]; });
    }));
    await browser.close();
    mkdirSync(dir + "/check", { recursive: true });
    const groups = Map.groupBy(list.map((one, k) => ({ ...one, drawn: drawn[k], boxes: boxes[k] })), ({ name }) => name);
    for (const [name, ones] of groups) {
        const [w, h] = index[name].cell, zoom = w <= 130 ? 4 : w <= 230 ? 3 : w <= 420 ? 2 : 1, across = 3 * (w * zoom + 8), rowHeight = h * zoom + 8;
        const sheet = new Uint8Array(across * rowHeight * ones.length * 3).fill(28);
        for (const [n, one] of ones.entries()) {
            const orig = original(name, one.button ? one.state : one.state % index[name].cells[0], one.button ? 0 : Math.floor(one.state / index[name].cells[0]));
            let sum = 0, over = 0, far = 0, ground = 0, wsum = 0, wn = 0; const rows = new Float64Array(h), cols = new Float64Array(w);
            for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
                const p = (y * w + x) * 4; let d = 0;
                for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(orig.rgba[p + c] - one.drawn.rgba[p + c]));
                if (one.boxes.some(([a, b, c, e]) => x >= a && x < c && y >= b && y < e)) { wsum += d; wn++; } else { sum += d; ground++; over += d > 8; far += d > 24; rows[y] += d; cols[x] += d; }
                const back = [90, 109, 140];
                for (let c = 0; c < 3; c++) {
                    const a = orig.rgba[p + c] + back[c] * (1 - orig.rgba[p + 3] / 255), b = one.drawn.rgba[p + c] + back[c] * (1 - one.drawn.rgba[p + 3] / 255);
                    for (let i = 0; i < zoom; i++) for (let j = 0; j < zoom; j++) for (const [k, v] of [[0, a], [1, b], [2, Math.min(255, 6 * d)]])
                        sheet[((n * rowHeight + 4 + y * zoom + i) * across + 4 + k * (w * zoom + 8) + x * zoom + j) * 3 + c] = v;
                }
            }
            const worst = (list, other) => [...list].map((v, i) => [v / other, i]).filter(([v]) => v > 2.5).sort((a, b) => b[0] - a[0]).slice(0, 6).map(([v, i]) => `${i}(${v.toFixed(0)})`).join(" ");
            const mean = sum / ground, good = mean <= 1.5 && far / ground <= .005;
            console.log(`${name} ${one.button ? STATES[one.state] : "part " + one.state}: ground mean ${mean.toFixed(2)}, over 8: ${(100 * over / ground).toFixed(1)}%, over 24: ${(100 * far / ground).toFixed(1)}%${wn ? ` | words mean ${(wsum / wn).toFixed(0)}` : ""}${good ? "  GOOD" : `  worst rows ${worst(rows, w)} columns ${worst(cols, h)}`}`);
        }
        writePng(`${dir}/check/${name}.png`, across, rowHeight * ones.length, sheet);
    }
}
