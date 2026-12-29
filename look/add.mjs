// node look/add.mjs look/work/me AREA [NAME-TO-LEAVE-OUT ...]: puts finished drawings into the site.
//
// The rules become site/look/AREA.css, the words go into site/words.js, and what is drawn leaves skins/.

import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const HOME = new URL("../", import.meta.url).pathname, SITE = HOME + "site/";
const [folder, area, ...without] = process.argv.slice(2);
const read = (path) => readFileSync(path, "utf8");

const { WORDS: old } = await import(SITE + "words.js");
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
const mark = `    // look/${area}.css\n`, text = read(SITE + "words.js"), from = text.indexOf(mark);
const until = from < 0 ? text.lastIndexOf("};") : text.slice(from + 1).search(/\n    \/\/|\n};/) + from + 2;
const twice = from < 0 ? Object.keys(drawn).filter((name) => name in old) : [];
if (twice.length) throw new Error(`drawn already: ${twice.join(" ")}`);
writeFileSync(SITE + "words.js", text.slice(0, from < 0 ? until : from) + mark
              + Object.entries(drawn).map(entry).join("") + text.slice(until));
const all = { ...old, ...drawn };
writeFileSync(`${SITE}look/${area}.css`, read(resolve(folder, "look.css")));

const page = read(SITE + "index.html"), link = `<link rel="stylesheet" href="look/${area}.css">\n`;
const last = page.lastIndexOf('<link rel="stylesheet" href="look/'), after = page.indexOf("\n", last) + 1;
if (!page.includes(link)) writeFileSync(SITE + "index.html", page.slice(0, after) + link + page.slice(after));

for (const file of readdirSync(HOME + "skins")) {
    const lines = read(HOME + "skins/" + file).split("\n").filter((line) => {
        const name = line.match(/^(.+?)\.\w+ /)?.[1].split("/").at(-1).replaceAll(" ", "");
        return line.startsWith("#") || !(name in all);
    });
    writeFileSync(HOME + "skins/" + file, lines.join("\n"));
}
console.log(`${Object.keys(drawn).length} drawings in ${area}.css, ${Object.keys(all).length} in all`);
