// node look/add.mjs look/work/me AREA [NAME-TO-LEAVE-OUT ...]: puts finished drawings into the site.
//
// The rules become public/look/AREA.css, the words go into src/words.ts.

import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const PUBLIC = new URL("../public/", import.meta.url).pathname;
const SRC = new URL("../src/", import.meta.url).pathname;
const ROOT = new URL("../", import.meta.url).pathname;
const [folder, area, ...without] = process.argv.slice(2);
const read = (path) => readFileSync(path, "utf8");

const { WORDS: old } = await import(SRC + "words.ts");
const { WORDS: drawn } = await import(resolve(folder, "words.js"));
for (const name of without) delete drawn[name];

/** An entry in lines of 105 columns at most, if its words allow it. */
function entry([name, words]) {
    const lines = [`    ${/^[a-z_]\w*$/i.test(name) ? name : JSON.stringify(name)}: [`];
    for (const word of words.map((one) => `[${one.map((part) => JSON.stringify(part)).join(", ")}]`)) {
        if (lines.at(-1).length + word.length > 100) lines.push("        ");
        lines[lines.length - 1] += (/[[ ]$/.test(lines.at(-1)) ? "" : " ") + word + ",";
    }
    return lines.join("\n").replace(/,$/, "") + "],\n";
}

// Each area has its part of words.js, below a line of its own; one that is there already is written anew.
const mark = `    // look/${area}.css\n`, text = read(SRC + "words.ts"), from = text.indexOf(mark);
const until = from < 0 ? text.lastIndexOf("};") : text.slice(from + 1).search(/\n    \/\/|\n};/) + from + 2;
const twice = from < 0 ? Object.keys(drawn).filter((name) => name in old) : [];
if (twice.length) throw new Error(`drawn already: ${twice.join(" ")}`);
writeFileSync(SRC + "words.ts", text.slice(0, from < 0 ? until : from) + mark
              + Object.entries(drawn).map(entry).join("") + text.slice(until));
const all = { ...old, ...drawn };
const left = new RegExp(`\\.(${without.join("|") || " "})(?![\\w-])`);
writeFileSync(`${PUBLIC}look/${area}.css`, read(resolve(folder, "look.css")).replace(/([^{}]*)\{[^{}]*\}/g, (rule, names) => {
    const kept = names.split(",").filter((name) => !left.test(name));
    return kept.length === names.split(",").length ? rule : kept.length ? kept.join(",").trimEnd() + " " + rule.slice(names.length) : "";
}));

const page = read(ROOT + "index.html"), link = `<link rel="stylesheet" href="/look/${area}.css">\n`;
const last = page.lastIndexOf('<link rel="stylesheet" href="/look/'), after = page.indexOf("\n", last) + 1;
if (!page.includes(link)) writeFileSync(ROOT + "index.html", page.slice(0, after) + link + page.slice(after));

console.log(`${Object.keys(drawn).length} drawings in ${area}.css, ${Object.keys(all).length} in all`);
