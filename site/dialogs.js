// The dialogs over the lobby. Each is a group of its screen's objects, and a promise of what the
// player chose in it.

import { encode } from "./codec.js";

export class Dialogs {
    constructor(screen) {
        this.screen = screen;
        this.depth = 1;
    }

    /** Shows a group until one of its buttons gives an answer other than undefined. */
    open(group, buttons) {
        const { screen } = this, element = screen.get(group);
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
        });
    }

    /** A sentence, and OK; or a question, and the choice between OK and Cancel. */
    say(text, question = false) {
        const { screen } = this, content = screen.items.ch_MessageBox_content.window;
        content.clear();
        content.add(text);
        screen.show("ch_MessageBox_Cancelbut", question);
        screen.get("ch_MessageBox_Okbut").style.left = question ? "" : "113px";
        return this.open("ch_MessageBox_Dlg_group", {
            ch_MessageBox_Okbut: () => true, ch_MessageBox_Cancelbut: () => false,
        });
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
        const titles = screen.pack.texts[RANDOM_TITLES].split("|").filter(Boolean);
        const kind = day.super ? 2 : day.plus ? 1 : 0;
        title.value = titles[Math.floor(Math.random() * titles.length)];
        password.value = "";
        password.disabled = true;
        screen.enable(secret);
        for (const name of [secret, friends]) screen.checked(name, false);
        screen.checks([secret, friends], (name, on) => {
            if (name === secret && !kind) {             // only for hosts with an item
                screen.checked(secret, false);
                this.open("ch_password_dlg", { ch_password_btn: () => true });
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
        screen.text("ch_RoomCreate_freecount",
                    `${day.rooms_allowed - day.rooms}개/${day.rooms_allowed}개`);
        screen.text("text_roomitem_name", ["", "플러스방장", "슈퍼방장"][kind]);
        screen.text("text_roomitem_roomtype", ["", "플러스", "슈퍼"][kind]);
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

    /** The player's first nickname: checked, taken, and then returned; or null. */
    async nickname(channel) {
        const { screen } = this, edit = screen.get("edit_nickname1");
        let free = null;
        const tell = (one, other = "") => {
            screen.text("text_low3", one);
            screen.text("text_low4", other);
        };
        const refused = () => tell("해당 닉네임은 사용하실 수 없습니다.", "다른 닉네임을 입력해 주세요.");
        for (const name of ["group_nick_create", "btn_nameok1", "text_low3", "text_low4",
                            "button_gamestart1", "button_name_X1"]) screen.show(name);
        edit.value = "";
        tell("");
        screen.click("btn_nameok1", async () => {
            const name = edit.value, { length } = encode(name);
            if (length < 4 || length > 12) return tell("한글2~6자, 영문4~12자로 입력해야 합니다.");
            const { result } = await channel.ask("Channel_CheckUserIdToS", { member: name },
                                                 "Channel_CheckUserIdToC");
            if (result) return refused();
            free = name;
            tell("해당 닉네임은 사용하실 수 있습니다.");
        });
        const answer = this.open("ch_nickname", {
            button_gamestart1: async () => {
                if (edit.value !== free) return tell("사용가능확인을 해 주세요.");
                const { result } = await channel.ask("Channel_MakeUserIdToS", { member: free },
                                                     "Channel_MakeUserIdToC");
                return result ? refused() : free;
            },
            button_name_X1: () => null,
        });
        edit.focus();
        return answer;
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

const RANDOM_TITLES = 170;                  // the text with their list
const SIZE = "ch_RoomCreate_Radio_Player";
const MODES = { ch_RoomCreate_Radio_Item: "Y", ch_RoomCreate_Radio_NoItem: "N",
                ch_RoomCreate_Radio_Race: "R", ch_RoomCreate_Radio_Survival: "S",
                ch_RoomCreate_Radio_Shadow: "H" };

/** The modes that this client can play so far; it stays out of the rooms of the others. */
export const PLAYABLE = "N";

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
