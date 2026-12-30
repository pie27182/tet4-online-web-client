// node look/sheet.mjs OUT.png NAME[/PART] ...: the original above what the site has now, twice as large.
import { readFileSync, readdirSync } from "node:fs";
import { SITE, open } from "./lib.mjs";
import { html } from "./check.mjs";

const { WORDS } = await import(new URL("../src/words.ts", import.meta.url).pathname);
const [out, ...names] = process.argv.slice(2);
const index = JSON.parse(readFileSync(new URL("index.json", import.meta.url)));
const { browser, page } = await open();
const style = readFileSync(SITE + "style.css", "utf8").replaceAll("url(fonts", "url(http://look.test/fonts");
const css = readdirSync(SITE + "look").filter((file) => file.endsWith(".css"))
    .map((file) => readFileSync(`${SITE}look/${file}`, "utf8")).join("\n")
    .replaceAll(/url\((["']?)(?!data:|http|#)([^"')]+)\1\)/g, "url(http://look.test/look/$2)");
const cells = names.map((each) => {
    const [name, part = 0] = each.split("/"), { cell: [w, h], cells: [across] } = index[name];
    const at = `${-w * (part % across)}px ${-h * Math.floor(part / across)}px`;
    return `<div class="pair" style="width:${w}px;height:${2 * h + 4}px">
        <i style="width:${w}px;height:${h}px;background:url(http://look.test/S/look/orig/${name}.png) ${at}"></i>
        <div style="position:absolute;top:${h + 4}px">${html(name, 0, part, "", WORDS[name] ?? []).replace('style="', `style="--part:${part};`)}</div></div>`;
});
await page.setContent(`<style>${style}</style><style>${css}</style><style>
    body { display: block; background: #3a5a9a; } .pair, i { display: inline-block; position: relative; vertical-align: top; }
    .pair { margin: 3px; } #game { height: auto; overflow: visible; width: 900px; zoom: 2; }</style><div id="game">${cells.join("")}</div>`);
await page.evaluate(() => Promise.all([...document.fonts].map((font) => font.load().catch(() => {}))));
await page.waitForTimeout(300);
await page.locator("#game").screenshot({ path: out });
await browser.close();
