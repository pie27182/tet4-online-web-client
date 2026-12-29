// Screens as the game's own files describe them: an element for each of their objects, at its
// place, found by its name.
//
//   const pack = await loadPack("lobby"), lobby = new Screen(pack, pack.screens.lobby);
//   lobby.click("ch_ChannelExitBut", leave);
//   lobby.text("ch_CMyInfo_Name", "alice");
//   const row = lobby.copy(["ch_channel_memberlist", "ch_memberlist_icon"]);

import { Animation } from "./animation.js";
import { ScrollBar, SlideBar, TextWindow, setFont } from "./controls.js";
import { draw, drawing, show } from "./draw.js";

/** What convert.py has put into a file: the screens, animations and pictures. */
export async function loadPack(name) {
    const file = await (await fetch(`game/${name}.pack`)).blob();
    const size = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(0);
    const head = file.slice(4, 4 + size).stream().pipeThrough(new DecompressionStream("deflate"));
    const pack = await new Response(head).json();
    pack.file = (name) => {                 // as a Blob
        const [from, to] = pack.files[name];
        return file.slice(4 + size + from, 4 + size + to);
    };
    const addresses = {};
    pack.address = (name) => addresses[name] ??= URL.createObjectURL(pack.file(name));
    return pack;
}

export class Screen {
    /** The element's place is `left`, `top` on the screen: those in the files are all there. */
    constructor(pack, items, left = 0, top = 0) {
        this.pack = pack;
        this.items = {};                    // what the file says of each object
        this.element = document.createElement("div");
        for (const item of items) this.build(item, this.element, left, top);
    }

    build(item, owner, left, top) {
        const [x, y] = item.at, [width, height] = item.size ?? [0, 0];
        const element = document.createElement(ELEMENTS[item.type] ?? "div"), { style } = element;
        element.className = item.type;
        element.dataset.name = item.name;
        element.hidden = !!item.hidden;
        style.left = `${x - left}px`;
        style.top = `${y - top}px`;
        style.width = item.type === "Group" ? 0 : `${width}px`;
        style.height = item.type === "Group" ? 0 : `${height}px`;
        this.items[item.name] = item = { ...item, element };
        owner.append(element);
        for (const child of item.inside ?? []) this.build(child, element, x, y);
        if (item.face) {
            element.classList.add("face", ...item.face.split(" "));
            if (item.label) {
                const label = document.createElement("span");
                label.textContent = item.label;
                element.append(label);
            }
            const template = document.getElementById(item.face);
            if (template) element.append(template.content.cloneNode(true));
        } else KINDS[item.type]?.call(this, item, element);
    }

    /** The same objects once more, as a screen of its own; the first one is at its corner. */
    copy(names) {
        const items = names.map((name) => this.items[name]);
        return new Screen(this.pack, items, ...items[0].at);
    }

    get(name) {
        return this.items[name].element;
    }

    /** All objects inside one. */
    *within({ inside = [] }) {
        for (const { name } of inside) {
            yield this.items[name];
            yield* this.within(this.items[name]);
        }
    }

    /** The one in a group whose name begins so: the parts of the small fields are numbered. */
    find(group, name) {
        return [...this.within(this.items[group])].filter((item) => item.name.startsWith(name))
            .sort((one, other) => one.name.length - other.name.length)[0];
    }

    show(name, shown = true) {
        this.get(name).hidden = !shown;
    }

    /** Of these objects, only one. */
    showOnly(names, shown) {
        for (const name of names) this.show(name, name === shown);
    }

    text(name, text) {
        this.get(name).textContent = text;
    }

    /** Which of its picture's parts an object shows. */
    tile(name, index) {
        const { element, size, split = [1, 1] } = this.items[name];
        if (Number(element.dataset.part) === Math.floor(index)) return;
        element.dataset.part = Math.floor(index);        // for the drawn ones
        show(element, Math.floor(index));
        element.style.backgroundPosition =
            `${-size[0] * (index % split[0])}px ${-size[1] * Math.floor(index / split[0])}px`;
    }

    click(name, action) {
        this.get(name).onclick = action;
    }

    enable(name, enabled = true) {
        this.get(name).disabled = !enabled;
    }

    /** Is a radio button or a check box checked? With `on`: from now on. */
    checked(name, on) {
        const { classList } = this.get(name);
        return on === undefined ? classList.contains("checked") : classList.toggle("checked", on);
    }

    /** Makes check boxes of these objects. */
    checks(names, changed = () => {}) {
        for (const name of names) {
            this.click(name, () => changed(name, this.checked(name, !this.checked(name))));
        }
    }

    /** Makes radio buttons of these: a click on one checks it, and no other. */
    radio(names, changed = () => {}) {
        for (const name of names) {
            this.click(name, () => {
                this.check(names, name);
                changed(name);
            });
        }
    }

    check(names, checked) {
        for (const name of names) this.checked(name, name === checked);
    }
}

// ---- What each type of object needs beside its place

const ELEMENTS = { Edit: "input", Button: "button", Radio: "button", CheckBox: "button",
                   CheckButton: "button" };

function picture(item, element) {
    if (drawing(item.picture)) draw(this.pack, item.picture, element);
    else if (item.picture in this.pack.files) {
        element.style.backgroundImage = `url(${this.pack.address(item.picture)})`;
    }
    this.tile(item.name, item.split?.[2] ?? 0);
}

/** Pictures side by side: normal, disabled, under the mouse, pressed; then the same checked. */
const strip = (count) => function (item, element) {
    if (drawing(item.picture)) return draw(this.pack, item.picture, element);
    if (!(item.picture in this.pack.files)) return;
    const [, , width, height] = this.pack.files[item.picture];
    element.style.setProperty("--picture", `url(${this.pack.address(item.picture)})`);
    element.style.setProperty("--width", `${width / count}px`);
    element.style.setProperty("--height", `${height}px`);
    element.classList.add("press");
};

function text(item, element) {
    setFont(element, item.font);
    if (item.font.format & 4) element.style.lineHeight = `${item.size[1]}px`;
    element.classList.toggle("line", !!(item.font.format & 32));
    element.classList.toggle("dots", !!item.dots);
    element.textContent = item.text ?? "";
}

const KINDS = {
    BackGround: picture,
    Tile: picture,
    Sprite: picture,
    ListItem: picture,
    ProgressiveBar: picture,
    Button: strip(4),
    Radio: strip(8),
    CheckBox: strip(8),
    CheckButton: strip(8),
    Text: text,
    List(item, element) {
        const bar = item.inside?.find((child) => child.type === "ScrollBar");
        item.window = new TextWindow(item, element, bar && this.items[bar.name].bar);
    },
    ScrollBar(item, element) {
        item.bar = new ScrollBar(item, element, this.pack);
    },
    SlideBar(item, element) {
        const { address, files } = this.pack;
        item.bar = new SlideBar(item, element, address.call(this.pack, item.picture),
                                address.call(this.pack, item.thumb), files[item.thumb]);
    },
    MakeHgsProject(item, element) {
        if (!(item.picture in this.pack.animations)) return;
        item.animation = new Animation(this.pack, item.picture, element);
    },
    Edit(item, element) {
        setFont(element, item.font);
        element.type = item.password ? "password" : "text";
        element.maxLength = item.limit ?? -1;
        element.spellcheck = false;
        element.autocomplete = "off";
    },
};
