// Screens as the game's own files describe them: an element for each of their objects, at its
// place, found by its name.
//
//   const pack = await loadPack("lobby"), lobby = new Screen(pack, pack.screens.lobby);
//   lobby.click("ch_ChannelExitBut", leave);
//   lobby.text("ch_CMyInfo_Name", "alice");
//   const row = lobby.copy(["ch_channel_memberlist", "ch_memberlist_icon"]);

import { Animation } from "./animation.ts";
import { ScrollBar, SlideBar, TextWindow, setFont } from "./controls.ts";
import { applyPicture, paintPart } from "./draw.ts";
import { ParticleEffect } from "./hef.ts";
import { write } from "./language.ts";

/** What convert.py has put into a file: the screens, animations and pictures. */
export async function loadPack(name) {
    const file = await (await fetch(`/game/${name}.pack`)).blob();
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
    [key: string]: any;
    pack: any;
    items: Record<string, any>;
    element: HTMLDivElement;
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
        KINDS[item.type]?.call(this, item, element);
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
        write(this.get(name), text);
    }

    /** Which of its picture's parts an object shows. */
    tile(name, index) {
        const item = this.items[name], { element } = item;
        const part = Math.floor(index);
        if (Number(element.dataset.part) === part) return;
        paintPart(element, item, part);
    }

    click(name, action) {
        this.get(name).onclick = action;
    }

    enable(name, enabled = true) {
        this.get(name).disabled = !enabled;
    }

    /** Is a radio button or a check box checked? With `on`: from now on. */
    checked(name: string, on?: any) {
        const element = this.get(name);
        if (on === undefined) return element.classList.contains("checked");
        element.setAttribute("aria-pressed", String(on));
        return element.classList.toggle("checked", on);
    }

    /** Makes check boxes of these objects. */
    checks(names: string[], changed: (name?: string, on?: boolean) => void = () => {}) {
        for (const name of names) {
            this.click(name, () => changed(name, this.checked(name, !this.checked(name))));
        }
    }

    /** Makes radio buttons of these: a click on one checks it, and no other. */
    radio(names: string[], changed: (name?: string) => void = () => {}) {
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
    if (item.picture in this.pack.files) applyPicture(this.pack, item.picture, element, item);
    this.tile(item.name, item.split?.[2] ?? 0);
}

/** Pictures side by side: normal, disabled, under the mouse, pressed; then the same checked. */
const strip = (count) => function (item, element) {
    if (!(item.picture in this.pack.files)) return;
    const [, , width, height] = this.pack.files[item.picture];
    applyPicture(this.pack, item.picture, element, item,
        { width: width / count, height });
};

function text(item, element) {
    setFont(element, item.font);
    const middle = item.font.format & 4, line = item.font.format & 32;
    if (middle && line) element.style.lineHeight = `${item.size[1]}px`;
    else if (middle) element.style.alignContent = "center";
    element.classList.toggle("line", !!line);
    element.classList.toggle("dots", !!item.dots);
    write(element, item.text ?? "");
}

const KINDS = {
    BackGround: picture,
    Tile: picture,
    /** Drawn as large as its picture is, whatever size the layout gives. */
    Sprite(item, element) {
        const [, , width, height] = this.pack.files[item.picture] ?? [];
        picture.call(this, { ...item, size: [width, height] }, element);
        if (width) Object.assign(element.style, { width: `${width}px`, height: `${height}px` });
    },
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
        item.bar = new SlideBar(item, element, this.pack);
    },
    MakeHgsProject(item, element) {
        if (!(item.picture in this.pack.animations)) return;
        item.animation = new Animation(this.pack, item.picture, element);
    },
    Effect(item, element) {
        if (!(item.picture in this.pack.files)) return;
        item.effect = new ParticleEffect(this.pack, item.picture, element);
    },
    Edit(item, element) {
        setFont(element, item.font);
        element.type = item.password ? "password" : "text";
        element.maxLength = item.limit ?? -1;
        element.spellcheck = false;
        element.autocomplete = "off";
    },
};
