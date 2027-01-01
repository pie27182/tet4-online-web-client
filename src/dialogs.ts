// The dialogs over the lobby. Each is a group of its screen's objects, and a promise of what the
// player chose in it.

import { t } from "./language.ts";
import { options } from "./options.ts";
import { Screen } from "./screen.ts";
import { parseMarkup } from "./shop-logic.ts";

const IMAGES = "tet4/tet4channel/images/";
const POPUP_FONT = { size: 12, bold: true, color: "#636363", mode: "Normal", format: 0 };

export class Dialogs {
    [key: string]: any;
    constructor(screen) {
        this.screen = screen;
        this.depth = 1;
    }

    /** Shows a group until one of its buttons gives an answer other than undefined. */
    open(group, buttons, screen = this.screen) {
        const element = screen.get(group);
        element.classList.add("modal");
        element.style.zIndex = ++this.depth;
        element.hidden = false;
        return new Promise((resolve) => {
            const names = Object.keys(buttons);
            for (const name of names) {
                screen.click(name, async () => {
                    const answer = await buttons[name]();
                    if (answer === undefined) return;
                    element.hidden = true;
                    element.onkeydown = null;
                    resolve(answer);
                });
            }
            const [enter, escape = enter] = names;
            element.onkeydown = ({ key }) => {
                if (key === "Enter" || key === "Escape") {
                    screen.get(key === "Enter" ? enter : escape).click();
                }
            };
            element.tabIndex = -1;
            element.style.outline = "none";
            element.focus?.({ preventScroll: true });
        });
    }

    /** A sentence, and OK; or a question, and the choice between OK and Cancel. */
    say(text, question = false) {
        const { screen } = this, content = screen.items.ch_MessageBox_content.window;
        content.clear();
        content.add(text);
        screen.show("ch_MessageBox_Cancelbut", question);
        const ok = screen.get("ch_MessageBox_Okbut"), back = screen.get("ch_MessageBox_back");
        if (ok.dataset.pairLeft === undefined) {
            ok.dataset.pairLeft = ok.style.left || "182px";
            const left = parseFloat(back.style.left) || 0, width = parseFloat(back.style.width) || 300;
            const button = parseFloat(ok.style.width) || 73;
            ok.dataset.soloLeft = `${Math.round(left + (width - button) / 2)}px`;
        }
        ok.style.left = question ? ok.dataset.pairLeft : ok.dataset.soloLeft!;
        return this.open("ch_MessageBox_Dlg_group", {
            ch_MessageBox_Okbut: () => true, ch_MessageBox_Cancelbut: () => false,
        });
    }

    /** The window of the shop's messages, which no XML describes (CMessageDlg, 0x55a590). It is over any
     *  screen; `place` is its corner. The text may have marks of colour, and a line that is too long goes on. */
    messagePopup(text, question = false, [left, top] = [362, 294]) {
        const button = (name, picture, x) => ({
            name, type: "Button", at: [left + x, top + 130], size: [73, 28], picture: IMAGES + picture,
        });
        const popup = new Screen(this.screen.pack, [{
            name: "popup", type: "Group", at: [left, top], inside: [
                { name: "back", type: "Tile", at: [left, top], size: [300, 180],
                  picture: IMAGES + "dlg/memberinfo/popupalertbg.png" },
                { name: "text", type: "List", at: [left + 20, top + 33], size: [260, 96], fonts: [POPUP_FONT] },
                ...question ? [button("ok", "button/btnconfirm.png", 66),
                               button("cancel", "button/btncancel.png", 160)]
                    : [button("ok", "button/btnconfirm.png", 113)],
            ],
        }]);
        const { element, window } = popup.items.text;
        element.classList.add("message");
        for (const line of parseMarkup(t(text))) window.addLine(line);
        popup.element.style.zIndex = "10000";
        document.querySelector("#game").append(popup.element);
        const answer = this.open("popup", {
            ok: () => true, ...question && { cancel: () => false },
        }, popup);
        answer.then(() => popup.element.remove());
        return answer;
    }

    /** What the player types into a group's field, or null. */
    type(group, field, ok, cancel) {
        const edit = this.screen.get(field);
        edit.value = "";
        const answer = this.open(group, { [ok]: () => edit.value, [cancel]: () => null });
        edit.focus();
        return answer;
    }

    async password() {
        this.screen.text("ch_roompassword_dlg_title", "");
        return await this.type("ch_roompassword_dlg_group", "ch_roompassword_dlg_edit",
                               "ch_roompassword_dlg_Okbut", "ch_roompassword_dlg_Cancelbut") || null;
    }

    /** The options of a new room, as the server takes them. `day` is what the player may do. */
    async newRoom(day) {
        const { screen } = this;
        const title = screen.get("ch_RoomCreate_Dlg_Title");
        const password = screen.get("ch_RoomCreate_Dlg_Password");
        const secret = "ch_RoomCreate_Dlg_PassCheckBut", friends = "ch_RoomCreate_Dlg_InviteFriendBut";
        const titles = options.english ? TITLES : screen.pack.texts[RANDOM_TITLES].split("|").filter(Boolean);
        let presets = document.getElementById("room-title-presets");
        if (!presets) {
            presets = document.createElement("datalist");
            presets.id = "room-title-presets";
            document.body.append(presets);
        }
        presets.replaceChildren(...titles.map((value) => {
            const option = document.createElement("option");
            option.value = value;
            return option;
        }));
        title.setAttribute("list", "room-title-presets");
        const kind = day.super ? 2 : day.plus ? 1 : 0;
        // 0x491f50 / 0x591a60: PC-room day state (3) allows a password even without plus/super.
        const canPassword = !!kind || !!day.passwordItem || !!day.pcRoom;
        title.value = titles[Math.floor(Math.random() * titles.length)];
        password.value = "";
        password.disabled = true;
        screen.enable(secret);
        for (const name of [secret, friends]) screen.checked(name, false);
        screen.checks([secret, friends], (name, on) => {
            if (name === secret && !canPassword) {      // password item, room item or selected kind
                screen.checked(secret, false);
                this.open("ch_password_dlg", { ch_password_btn: () => day.buyPassword?.() ?? true });
            } else if (name === friends) {
                screen.enable(secret, !on);
                if (on) screen.checked(secret, false);
            }
            password.disabled = !screen.checked(secret);
            if (password.disabled) password.value = "";
        });
        const modes = Object.keys(MODES), sizes = [2, 3, 4, 5, 6].map((size) => SIZE + size);
        screen.radio(modes);
        screen.check(modes, modes.find((name) => PLAYABLE.includes(MODES[name])));
        for (const name of modes) screen.enable(name, PLAYABLE.includes(MODES[name]));
        screen.radio(sizes);
        screen.check(sizes, SIZE + 6);
        screen.tile("image_roomcreate_textbox", kind && 2);
        screen.show("group_text_freecount", !kind);
        screen.show("group_text_roomitem", !!kind);
        screen.text("ch_RoomCreate_freecount", `${day.rooms}개/${day.rooms_allowed}개`);
        screen.text("text_roomitem_name", ["", "플러스방장", "슈퍼방장"][kind]);
        screen.text("text_roomitem_roomtype", ["", "플러스", "슈퍼"][kind]);
        screen.show("group_RoomItem", false);
        screen.show("group_RoomCreate");
        const made = this.open("ch_RoomCreate_Dlg_group", {
            ch_RoomCreate_Dlg_OkBut: () => true, ch_RoomCreate_Dlg_CancelBut: () => false,
        });
        title.focus();
        title.select();
        return await made && {
            title: title.value.trim(), password: password.value,
            options: MODES[modes.find((name) => screen.checked(name))] + "000M" + "NPS"[kind]
                + (screen.checked(friends) ? "F" : "N"),
            limit: Number(sizes.find((name) => screen.checked(name)).at(-1)), k200e: "G",
        };
    }

    /** The room-host purchase panel (group_RoomItem), after the day's rooms are used. */
    async roomItem() {
        const { screen } = this;
        screen.show("group_RoomCreate", false);
        screen.show("group_RoomItem", true);
        screen.show("ch_RoomCreate_Dlg_group");
        const choice = await this.open("ch_RoomCreate_Dlg_group", {
            button_roomitem_close: () => "close",
            button_roomitem_goshop: () => "shop",
            button_roomitem_S1: () => "PU0HT10003",
            button_roomitem_S2: () => "PM0HT10002",
            button_roomitem_TP1: () => "PU0TT10014",
            button_roomitem_TP2: () => "PU0TT10014",
        });
        screen.show("group_RoomItem", false);
        return choice;
    }

    /** Which rooms quick join may choose; the browser keeps them. */
    async quickJoinOptions() {
        const { screen } = this, chosen = quickJoin();
        const show = () => {
            for (const [mode, { name, all, checks }] of Object.entries(QUICK_JOIN)) {
                screen.show(`button_${name}_enable`, chosen[mode].on);
                screen.show(`button_${name}_disable`, !chosen[mode].on);
                screen.checked(all, chosen[mode].on);
                for (const [check, what] of Object.entries(checks)) {
                    screen.checked(check, chosen[mode][what]);
                    screen.enable(check, chosen[mode].on);
                }
            }
        };
        for (const [mode, { name, all, checks }] of Object.entries(QUICK_JOIN)) {
            const turn = () => {
                chosen[mode].on = !chosen[mode].on;
                if (!Object.values(chosen).some(({ on }) => on)) chosen[mode].on = true;
                show();
            };
            for (const each of [all, `button_${name}_enable`, `button_${name}_disable`]) {
                screen.click(each, turn);
            }
            for (const [check, what] of Object.entries(checks)) {
                screen.click(check, () => {             // one of each two stays checked
                    chosen[mode][what] = !chosen[mode][what];
                    if (!chosen[mode][what]) chosen[mode][OTHER[what]] = true;
                    show();
                });
            }
        }
        show();
        const kept = await this.open("ch_popoption",
                                     { button_Confirm: () => true, button_Cancel: () => false });
        if (kept) localStorage.quickJoin = JSON.stringify(chosen);
    }
}

const TITLES = ["Let's play!", "Everyone is welcome", "One more game", "Good luck, have fun"];
const RANDOM_TITLES = 170;                  // the text with their list
const SIZE = "ch_RoomCreate_Radio_Player";
const MODES = { ch_RoomCreate_Radio_Item: "Y", ch_RoomCreate_Radio_NoItem: "N",
                ch_RoomCreate_Radio_Race: "R", ch_RoomCreate_Radio_Survival: "S",
                ch_RoomCreate_Radio_Shadow: "H" };

/** The modes that this client can play so far; it stays out of the rooms of the others. */
export const PLAYABLE = "NYRSH";

const OTHER = { single: "team", team: "single", plain: "map", map: "plain" };
const QUICK_JOIN = {
    N: { name: "notem", all: "checkbtn_noitem", checks: {
        checkbutton_0: "single", checkbutton_1: "team", checkbutton_2: "plain", checkbutton_3: "map" } },
    Y: { name: "item", all: "checkbtn_item", checks: {
        checkbutton_4: "single", checkbutton_5: "team", checkbutton_6: "plain", checkbutton_7: "map" } },
    R: { name: "race", all: "checkbtn_race", checks: { checkbutton_8: "single", checkbutton_9: "team" } },
    S: { name: "survival", all: "checkbtn_survival", checks: {} },
    H: { name: "shadow", all: "checkbtn_shadow", checks: {} },
};

/** By mode: is it on, and which of its rooms. */
export function quickJoin() {
    return JSON.parse(localStorage.quickJoin ?? "null") ?? Object.fromEntries(
        Object.keys(QUICK_JOIN).map((mode) => [
            mode, { on: true, single: true, team: true, plain: true, map: true }]));
}
