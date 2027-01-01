// The picture of the screen that the capture button saves. A browser draws no page on a canvas,
// but it does draw an SVG with a copy of the page, when all pictures and fonts are inside it.

const [WIDTH, HEIGHT] = [1024, 768];
const ADDRESS = /url\(["']?((?!data:|#)[^"')]+)["']?\)/g;

/** Downloads the screen as a JPEG, and says the file's name: that of the desktop client. */
export async function capture(account) {
    const time = new Date().toTimeString().slice(0, 8).replaceAll(":", "");
    const name = `TET4_${account}_${time}.jpg`, link = document.createElement("a");
    link.href = await picture();
    link.download = name;
    link.click();
    return name;
}

async function picture() {
    const page = copy(document.querySelector("#game"));
    const style = document.createElement("style");
    style.textContent = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules].map(
        ({ cssText }) => cssText.replace(ADDRESS, (_, url) =>
            `url("${new URL(url, sheet.href ?? location.href).href}")`))).join("\n");
    page.prepend(style);
    const used = new Set<string>(), inside = {};
    for (const element of [style, ...page.querySelectorAll("[style]")]) {
        const text = element === style ? style.textContent : element.getAttribute("style");
        for (const [, url] of text.matchAll(ADDRESS)) used.add(url);
    }
    await Promise.all([...used].map(async (url) => inside[url] = await embedded(url)));
    const embed = (text) => text.replace(ADDRESS, (_, url) => `url("${inside[url]}")`);
    style.textContent = embed(style.textContent);
    for (const element of page.querySelectorAll("[style]")) {
        element.setAttribute("style", embed(element.getAttribute("style")));
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">`
        + `<foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(page)}`
        + "</foreignObject></svg>";
    const image = await loaded(`data:image/svg+xml,${encodeURIComponent(svg)}`);
    return drawn(image, WIDTH, HEIGHT, "image/jpeg");
}

/** The elements that are seen, with what is typed, scrolled and drawn in them. */
function copy(element) {
    const twin = element instanceof HTMLCanvasElement ? document.createElement("img") : element.cloneNode(false);
    if (element instanceof HTMLCanvasElement) {
        for (const { name, value } of element.attributes) twin.setAttribute(name, value);
        twin.src = element.toDataURL();
        twin.style.position ||= "absolute";
    } else if (element instanceof HTMLInputElement) twin.setAttribute("value", element.value);
    if (element.id === "game") twin.removeAttribute("style");
    for (const child of element.childNodes) {
        if (child instanceof HTMLElement ? !child.hidden : child.nodeType === Node.TEXT_NODE) {
            twin.append(copy(child));
        }
    }
    if (element.scrollTop && twin.firstElementChild) {
        twin.firstElementChild.style.marginTop = `${-element.scrollTop}px`;
    }
    return twin;
}

/** A file as a data: address. The policy of the page lets only an image read a blob:. */
async function embedded(url) {
    if (url.startsWith("blob:")) {
        const image = await loaded(url);
        return drawn(image, image.width, image.height, "image/png");
    }
    const file = await (await fetch(url)).blob();
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsDataURL(file);
    });
}

async function loaded(address) {
    const image = new Image();
    image.src = address;
    await image.decode();
    return image;
}

function drawn(image, width, height, type) {
    const canvas = document.createElement("canvas");
    Object.assign(canvas, { width, height });
    canvas.getContext("2d").drawImage(image, 0, 0);
    return canvas.toDataURL(type);
}
