// The dialog that changes a nickname with the item T10020: check that it is free, then ask twice.

export class NicknameDialog {
    constructor(lobby) {
        this.lobby = lobby;
        this.screen = lobby.screen;
        this.group = this.screen.get("ch_nickname");
        this.panel = this.screen.get("group_nick_change");
        this.edit = this.screen.get("edit_nickname_input");
        this.checking = false;
        this.checkedName = null;
        this.checkedOk = false;
        this.busy = false;
        this.setup();
    }

    setup() {
        const { screen } = this;
        for (const name of ["text_nameok", "text_nameok1", "text_nick_check"]) {
            screen.show(name, name === "text_nick_check");
        }
        screen.enable("nickname_btn_nameok1", false);
        screen.click("nickname_btn_x", () => this.close());
        screen.click("btn_confirm", () => this.check());
        screen.click("nickname_btn_nameok1", () => this.submit());
        this.edit.oninput = () => {
            this.checkedName = null;
            this.checkedOk = false;
            screen.enable("nickname_btn_nameok1", false);
            screen.show("text_nameok", false);
            screen.show("text_nameok1", false);
            screen.show("text_nick_check", true);
        };
        this.edit.onkeydown = ({ key, isComposing }) => {
            if (key !== "Enter" || isComposing) return;
            if (this.checkedOk && this.edit.value.trim() === this.checkedName) this.submit();
            else this.check();
        };
    }

    open() {
        const { screen } = this;
        this.edit.value = "";
        this.edit.oninput();
        this.group.hidden = false;
        this.panel.hidden = false;
        this.group.classList.add("modal");
        this.group.style.zIndex = 6000;
        this.edit.focus();
    }

    close() {
        this.group.hidden = true;
        this.group.classList.remove("modal");
        this.busy = false;
        this.checking = false;
    }

    message(text) {
        const box = this.screen.get("ch_MessageBox_Dlg_group");
        const answer = this.lobby.dialogs.say(text);
        box.style.zIndex = 7000;
        return answer;
    }

    async check() {
        const { lobby, screen } = this;
        if (this.checking || this.busy) return;
        const member = this.edit.value.trim();
        this.checkedName = null;
        this.checkedOk = false;
        screen.enable("nickname_btn_nameok1", false);
        screen.show("text_nick_check", false);
        screen.show("text_nameok", false);
        screen.show("text_nameok1", false);
        if (!member) {
            screen.get("text_nick_check").hidden = false;
            return;
        }
        this.checking = true;
        try {
            const reply = await lobby.channel.ask("Channel_CheckUserIdToS", { member },
                                                   "Channel_CheckUserIdToC");
            if (this.group.hidden || this.edit.value.trim() !== member) return;
            const ok = Number(reply.result) === 0;
            this.checkedName = member;
            this.checkedOk = ok;
            screen.show("text_nameok", ok);
            screen.show("text_nameok1", !ok);
            screen.enable("nickname_btn_nameok1", ok);
            screen.show("text_nick_check", false);
        } catch (error) {
            console.error(error);
        } finally {
            this.checking = false;
        }
    }

    async submit() {
        const { lobby, screen } = this;
        if (this.busy || !this.checkedOk) return;
        const member = this.edit.value.trim();
        if (member !== this.checkedName) return;
        this.busy = true;
        try {
            const pending = lobby.channel.hear("Channel_OrderTypeChangeUserIdTetrisToC");
            lobby.channel.send("Channel_OrderTypeChangeUserIdTetrisToS", { member });
            lobby.channel.send("Channel_OrderTypeChangeUserIdTetrisToS", { member });
            const reply = await pending;
            if (Number(reply.result) === 0) {
                this.close();
            } else {
                this.message(reply.message || "위 닉네임은 사용하실 수 없습니다.");
            }
        } catch (error) {
            console.error(error);
        } finally {
            this.busy = false;
        }
    }
}
