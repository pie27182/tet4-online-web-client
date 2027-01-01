// The report of a player to the operators (CFixAccuseUserDlg, 0x46bb40), with what was said in
// this place: the lobby and each room have a log of their own.

import { write } from "./language.ts";
import { lobbyClick } from "./sound.ts";

const [NOBODY_SPOKE, WHO, WHY] = [10060, 10105, 10252];     // texts
const [USER, CONFIRM] = ["ch_accuseuser_Dlg_", "ch_accuseconfirm_dlg_"];
const CORNER = [320, 240];
const KINDS = [[0, "욕설"], [1, "매매 유도"], [3, "상업성 광고"], [10, "불건전 대화"],
               [2, "운영자사칭"], [11, "폭탄/태그/도배"], [5, ""]];
const OWN_WORDS = KINDS.length - 1, MOST_WORDS = 38, MOST_LINES = 200;

export class Report {
    [key: string]: any;
    /** `message`: how the report is called there, Channel_… or Room_…. */
    constructor(lobby, message) {
        Object.assign(this, { lobby, message, lines: [] });
    }

    heard(member, text) {
        this.lines.push({ member, time: stamp(new Date()), text });
        if (this.lines.length > MOST_LINES) this.lines.shift();
    }

    async open(channel) {
        const { lobby, lines, message } = this, { pack, name: reporter } = lobby;
        const names = [...new Set(lines.map(({ member }) => member))].filter((name) => name !== reporter);
        if (!names.length) return this.confirm(pack.texts[NOBODY_SPOKE]);
        const chat = [...lines], about = await this.ask(names);
        if (!about) return;
        channel.send(message, { game_id: "TET4", reporter, chat, ...about });
        await this.confirm();
    }

    /** Whom, and why. */
    async ask(names) {
        const { screen, dialogs, pack } = this.lobby;
        const list = screen.items[USER + "baduserlist"], edit = screen.get(USER + "accuseedit");
        const radios = KINDS.map((_, at) => `${USER}radio${at + 1}`);
        let reported = "", kind = 0;
        const draw = () => {
            list.window.clear();
            for (const name of names) list.window.add(name, Number(name === reported));
        };
        const choose = (at) => {
            kind = at;
            edit.disabled = at !== OWN_WORDS;
            edit.value = edit.disabled ? pack.texts[WHY] : "";
        };
        list.element.onclick = ({ target }) => {
            reported = names[[...list.window.lines.children].indexOf(target)] ?? "";
            draw();
        };
        this.layOut(radios);
        edit.maxLength = MOST_WORDS;
        screen.text(USER + "accuseuser", this.lobby.name);
        screen.radio(radios, (name) => choose(radios.indexOf(name)));
        screen.check(radios, radios[0]);
        choose(0);
        draw();
        atCorner(screen, "ch_Accuseuser_Dlg_group", USER + "back");
        return dialogs.open("ch_Accuseuser_Dlg_group", {
            [USER + "accusebut"]: () => {
                lobbyClick();
                if (reported) return { reported, _2: KINDS[kind][0], reason: KINDS[kind][1] || edit.value };
                dialogs.messagePopup(pack.texts[WHO], false, CORNER);
            },
            [USER + "cancelbut"]: () => { lobbyClick(); return null; },
        });
    }

    /** The file has all kinds inside the first one; apart, each shows its own mark, and its words. */
    layOut(radios) {
        const { items } = this.lobby.screen, { at, element: group } = items.ch_Accuseuser_Dlg_group;
        if (items[radios.at(-1)].element.parentElement === group) return;
        for (const name of radios) {
            const { at: [x, y], element, text } = items[name];
            const words = document.createElement("span");
            words.className = "report-kind";
            write(words, text);
            element.append(words);
            Object.assign(element.style, { left: `${x - at[0]}px`, top: `${y - at[1]}px` });
            group.append(element);
        }
    }

    /** That it was sent, or why not. */
    confirm(text = "") {
        const { screen, dialogs } = this.lobby;
        screen.show(CONFIRM + "success_back", !text);
        screen.text(CONFIRM + "notaccuse_title", text);
        atCorner(screen, "ch_Accuseconfirm_Dlg_group", "ch_accuseconfirm_Dlg_back");
        return dialogs.open("ch_Accuseconfirm_Dlg_group",
                            { [CONFIRM + "okbut"]: () => { lobbyClick(); return true; } });
    }
}

/** Moves a window to where the client opens it: its picture's corner there. */
function atCorner(screen, group, back) {
    const { at, element } = screen.items[group], picture = screen.items[back].at;
    element.style.left = `${CORNER[0] - picture[0] + at[0]}px`;
    element.style.top = `${CORNER[1] - picture[1] + at[1]}px`;
}

function stamp(now) {
    const two = (number) => String(number).padStart(2, "0");
    return `${now.getFullYear()}/${two(now.getMonth() + 1)}/${two(now.getDate())} `
        + [now.getHours(), now.getMinutes(), now.getSeconds()].map(two).join(":");
}
