// What check.mjs and sheet.mjs share: PNG files, rules of a style sheet, a page that draws elements.
import { createRequire } from "node:module";
import { inflateSync, deflateSync, crc32 } from "node:zlib";
import { readFileSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
export const HERE = new URL("./", import.meta.url).pathname, SITE = new URL("../public/", import.meta.url).pathname;
export const index = JSON.parse(readFileSync(HERE + "index.json", "utf8"));

export function png(data) {                         // 8 bits, RGB or RGBA -> premultiplied RGBA as floats
    let at = 8, width, height, kind; const parts = [];
    while (at < data.length) {
        const size = data.readUInt32BE(at), type = data.toString("latin1", at + 4, at + 8), body = data.subarray(at + 8, at + 8 + size);
        if (type === "IHDR") { width = body.readUInt32BE(0); height = body.readUInt32BE(4); kind = body[9]; }
        if (type === "IDAT") parts.push(body);
        at += size + 12;
    }
    const n = kind === 6 ? 4 : 3, raw = inflateSync(Buffer.concat(parts)), row = width * n, out = new Uint8Array(row * height);
    for (let y = 0; y < height; y++) {
        const f = raw[y * (row + 1)], s = y * (row + 1) + 1, d = y * row;
        for (let x = 0; x < row; x++) {
            const a = x >= n ? out[d + x - n] : 0, b = y ? out[d + x - row] : 0, c = x >= n && y ? out[d + x - row - n] : 0; let p = 0;
            if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = a + b >> 1;
            else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
            out[d + x] = raw[s + x] + p;
        }
    }
    const rgba = new Float32Array(width * height * 4);
    for (let i = 0, j = 0; i < out.length; i += n, j += 4) {
        const alpha = n === 4 ? out[i + 3] : 255;
        for (let k = 0; k < 3; k++) rgba[j + k] = out[i + k] * alpha / 255;
        rgba[j + 3] = alpha;
    }
    return { width, height, rgba };
}
export function writePng(path, width, height, rgb) {
    const raw = Buffer.alloc((width * 3 + 1) * height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width * 3; x++) raw[y * (width * 3 + 1) + 1 + x] = rgb[y * width * 3 + x];
    const chunk = (type, body) => { const b = Buffer.alloc(body.length + 12); b.writeUInt32BE(body.length); b.write(type, 4, "latin1"); body.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + body.length)), 8 + body.length); return b; };
    const head = Buffer.alloc(13); head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8);
    writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw, { level: 1 })), chunk("IEND", Buffer.alloc(0))]));
}
const cache = {};
export function original(name, cell = 0, row = 0) { // one cell of a picture of the original
    const whole = cache[name] ??= png(readFileSync(`${HERE}orig/${name}.png`)), [w, h] = index[name].cell, rgba = new Float32Array(w * h * 4);
    for (let y = 0; y < h; y++) { const from = ((row * h + y) * whole.width + cell * w) * 4; rgba.set(whole.rgba.subarray(from, from + w * 4), y * w * 4); }
    return { width: w, height: h, rgba };
}
export function cut({ width, rgba }, x, y, w, h) {
    const out = new Float32Array(w * h * 4);
    for (let i = 0; i < h; i++) { const from = ((y + i) * width + x) * 4; out.set(rgba.subarray(from, from + w * 4), i * w * 4); }
    return { width: w, height: h, rgba: out };
}

/** The rules of a style sheet: { selector, body, from, to } with the places of the body in the text. */
export function rules(css) {
    const plain = css.replace(/\/\*[^]*?\*\//g, (c) => c.replace(/[^\n]/g, " ")), found = [];
    for (const m of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const from = m.index + m[1].length + 1;
        found.push({ selector: m[1].trim().replace(/\s+/g, " "), body: m[2], from, to: from + m[2].length });
    }
    return found;
}
export const STATES = ["normal", "disabled", "hover", "pressed", "checked", "checked disabled", "checked hover", "checked pressed"];
/** Which state a selector is about. */
export function stateOf(selector) {
    selector = selector.split(",")[0].replace(/:not\([^)]*\)/g, "");
    const c = /\.checked/.test(selector) ? 4 : 0;
    return c + (/:disabled/.test(selector) ? 1 : /:active/.test(selector) ? 3 : /:hover/.test(selector) ? 2 : 0);
}
/** Pseudo-classes as classes, so that a test can set them. */
export const asClasses = (css) => css.replace(/:(hover|active|disabled)/g, ".is-$1").replaceAll(/url\((["']?)(?!data:)([^"')]+)\1\)/g, `url(http://look.test/$2)`);
export const classesOf = (state) => `${state >= 4 ? "checked " : ""}${["", "is-disabled", "is-hover", "is-hover is-active"][state % 4]}`;

export async function open(fontFiles = true) {
    const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 1 });
    await page.route("http://look.test/**", async (route) => {
        const path = new URL(route.request().url()).pathname;
        try { await route.fulfill({ headers: { "access-control-allow-origin": "*" }, body: path === "/" ? "<!doctype html><title>.</title>" : readFileSync(path.startsWith("/S/look/") ? HERE + path.slice(8) : SITE + path.slice(1)), contentType: path === "/" ? "text/html" : path.endsWith(".svg") ? "image/svg+xml" : path.endsWith(".css") ? "text/css" : undefined }); }
        catch { await route.fulfill({ status: 404, body: "" }); }
    });
    await page.goto("http://look.test/");
    await page.setContent(`<!doctype html><style>
@font-face { font-family: Mona; src: url(http://look.test/fonts/MonaS12TextKR.woff2); }
@font-face { font-family: Mona; src: url(http://look.test/fonts/MonaS12TextKR-Bold.woff2); font-weight: bold; }
@font-face { font-family: Small; src: url(http://look.test/fonts/MonaS10.woff2); }
@font-face { font-family: Big; src: url(http://look.test/fonts/NeoDunggeunmo.woff2); }
html, body { margin: 0; background: transparent; }
</style><style id="look"></style><div id="game" style="position:relative;width:1600px;height:1200px;overflow:hidden"></div>`);
    await page.evaluate(() => Promise.all([document.fonts.load("12px Mona", "입장"), document.fonts.load("bold 12px Mona", "입장"), document.fonts.load("10px Small", "입장"), document.fonts.load("16px Big", "입장")]));
    return { browser, page };
}
/** Draws elements side by side and gives the picture of each. each = { html, width, height } */
export async function draw(page, css, elements, gap = 6) {
    let x = gap, y = gap, line = 0, width = 0; const places = [];
    for (const { width: w, height: h } of elements) {
        if (x + w + gap > 1600) { x = gap; y += line + gap; line = 0; }
        places.push([x, y]); x += w + gap; line = Math.max(line, h); width = Math.max(width, x);
    }
    const height = y + line + gap;
    if (height > (page.viewportSize().height)) await page.setViewportSize({ width: 1600, height: Math.ceil(height / 200) * 200 });
    await page.evaluate(([css, html, h]) => {
        document.querySelector("#look").textContent = css; const g = document.querySelector("#game"); g.style.height = `${h}px`; g.innerHTML = html;
    }, [css, elements.map((e, i) => `<div style="position:absolute;left:${places[i][0]}px;top:${places[i][1]}px;width:${e.width}px;height:${e.height}px">${e.html}</div>`).join(""), height]);
    await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
    const shot = png(await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: 1600, height }, animations: "disabled", caret: "hide" }));
    return elements.map(({ width: w, height: h }, i) => cut(shot, ...places[i], w, h));
}
