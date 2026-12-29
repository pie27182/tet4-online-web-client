// node dump.mjs FOLDER NAME STATE x0,y0,x1,y1 : the pixels of a piece, the original's above, the drawn ones below, as rrggbb over #5a6d8c
import { readFileSync } from "node:fs"; import { HERE, index, original, open, draw, asClasses } from "./lib.mjs"; import { html } from "./check.mjs";
const [folder, name, state, box] = process.argv.slice(2), dir = folder.startsWith("/") ? folder : HERE + folder, s = Number(state), [w, h] = index[name].cell, [x0, y0, x1, y1] = box.split(",").map(Number);
const { browser, page } = await open(), button = /Button|Radio|CheckBox/.test(index[name].type);
const [drawn] = await draw(page, asClasses(readFileSync(HERE + "base.css", "utf8") + readFileSync(dir + "/look.css", "utf8")), [{ html: html(name, s, s), width: w, height: h }]); await browser.close();
const orig = button ? original(name, s) : original(name, s % index[name].cells[0], Math.floor(s / index[name].cells[0]));
for (const [title, { rgba }] of [["original", orig], ["drawn", drawn]]) {
    console.log(title + "\n     " + Array.from({ length: x1 - x0 }, (_, i) => String(x0 + i).padEnd(7)).join(""));
    for (let y = y0; y < y1; y++) console.log(String(y).padStart(3) + ": " + Array.from({ length: x1 - x0 }, (_, i) => { const p = (y * w + x0 + i) * 4; return [90, 109, 140].map((b, c) => Math.round(Math.min(255, rgba[p + c] + b * (1 - rgba[p + 3] / 255))).toString(16).padStart(2, "0")).join(""); }).join(" "));
}
