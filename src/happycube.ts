// The Happy Cube dialog: how many cubes and hammers are left, and the prize from the hammer.

import { Screen } from "./screen.ts";
import { t, write } from "./language.ts";
import { inventoryNow, HAMMER_GROUP, cubeView, prizeName, itemIcon } from "./shop-logic.ts";

const PANELS = ["happycube_panel_info", "happycube_panel_open", "happycube_panel_result"];
const ANIMATIONS = ["happycube_ani_cube", "happycube_ani_open", "happycube_ani_light"];
const OPEN_CONTENT = ["happycube_openmsg", "happycube_click_rect", "happycube_panel_icon",
                      "happycube_infomsg"];
const RESULT_FADE = ["happycube_panel_result"];
const RESULT_BUTTONS = ["happycube_result_btn_openagain", "happycube_result_btn_close"];
const ERR_GENERIC = "일시적 시스템 오류로 작업에 실패했습니다.\n\n이용에 불편을 드린 점 진심으로 사과드리며,\n잠시 후 다시 시도해주세요.";

export class HappyCubeDialog {
    [key: string]: any;
    constructor(pack, lobby) {
        this.pack = pack;
        this.lobby = lobby;
        this.meta = pack.goods ?? { groups: {}, products: {}, items: {} };
        this.screen = new Screen(pack, pack.screens.cube);
        this.overlay = document.createElement("div");
        this.overlay.className = "cube-overlay modal";
        this.overlay.hidden = true;
        this.overlay.append(this.screen.element);
        lobby.screen.element.append(this.overlay);
        this.panelLeft = (1024 - 400) / 2;
        this.panelTop = (768 - 450) / 2;
        this.timers = [];
        this.state = 0;
        this.hasResult = false;
        this.prize = null;
        this.setup();
    }

    setup() {
        const { screen } = this;
        for (const name of PANELS) screen.show(name, false);
        for (const name of ANIMATIONS) screen.show(name, false);
        for (const name of ["happycube_ani_cube", "happycube_ani_open", "happycube_ani_light"]) {
            const item = screen.items[name];
            if (item?.animation) item.animation.stop();
        }
        for (const name of [...OPEN_CONTENT, "happycube_panel_icon",
                            "happycube_result_txt_itemname", "happycube_result_getitemmsg",
                            "happycube_result_checkmyitemmsg", "happycube_result_panel_icon",
                            ...RESULT_BUTTONS]) {
            if (name in screen.items) screen.show(name, false);
        }
        const root = screen.get("happycube_panel_root");
        root.style.left = `${this.panelLeft}px`;
        root.style.top = `${this.panelTop}px`;
        const close = screen.get("happycube_btn_close");
        close.setAttribute("aria-label", t("닫기"));
        close.style.left = `${this.panelLeft + 373}px`;
        close.style.top = `${this.panelTop + 5}px`;
        close.onclick = () => this.requestClose();
        // The original enlarges the invisible click rectangle to 140 x 140 (0x559560).
        const click = screen.get("happycube_click_rect");
        Object.assign(click.style, { width: "140px", height: "140px", cursor: "pointer",
                                     zIndex: "20" });
        const action = document.createElement("button");
        action.type = "button";
        action.className = "cube-action";
        write(action, "해피큐브 열기");
        action.onclick = () => this.clickCube();
        action.onfocus = action.onmouseenter = () => this.setOpenMessage(true);
        action.onblur = action.onmouseleave = () => this.setOpenMessage(false);
        click.append(action);
        screen.click("happycube_btn_open", () => this.requestOpen());
        screen.click("happycube_btn_buyhammer", () => this.buyHammer());
        screen.click("happycube_result_btn_openagain", () => {
            if (this.state === 7) this.setState(1);
        });
        screen.click("happycube_result_btn_close", () => this.requestClose());
        this.overlay.style.zIndex = 4500;
    }

    get cubes() {
        return Number(this.lobby.cubes) || 0;
    }

    get inventory() {
        return this.lobby.inventoryData ?? {};
    }

    get status() {
        return cubeView(this.cubes, this.inventory, inventoryNow(this.inventory));
    }

    setOpenMessage(over) {
        for (const name of ["happycube_openmsg"]) {
            if (name in this.screen.items) this.screen.tile(name, over ? 0 : 1);
        }
    }

    setAlpha(names, alpha) {
        for (const name of names) {
            const item = this.screen.items[name];
            if (item) item.element.style.opacity = String(alpha);
        }
    }

    showOnlyPanels(name) {
        for (const panel of PANELS) this.screen.show(panel, panel === name);
    }

    clearTimers() {
        for (const timer of this.timers) clearTimeout(timer);
        this.timers = [];
        if (this.fadeFrame) cancelAnimationFrame(this.fadeFrame);
        this.fadeFrame = null;
        if (this.openFrame) cancelAnimationFrame(this.openFrame);
        this.openFrame = null;
    }

    later(action, ms) {
        this.timers.push(setTimeout(action, ms));
    }

    /** A fade with the original's 0.033 s frame-time cap. */
    fade(names, from, to, ms, done) {
        if (this.fadeFrame) cancelAnimationFrame(this.fadeFrame);
        const duration = ms / 1000;
        let elapsed = 0, last = performance.now();
        this.setAlpha(names, from);
        const step = (now) => {
            const dt = Math.min((now - last) / 1000, 0.033);
            last = now;
            elapsed += dt;
            const share = Math.min(elapsed / duration, 1);
            this.setAlpha(names, from + (to - from) * share);
            if (share >= 1) {
                this.fadeFrame = null;
                done?.();
            } else this.fadeFrame = requestAnimationFrame(step);
        };
        this.fadeFrame = requestAnimationFrame(step);
    }

    open() {
        this.clearTimers();
        this.prize = null;
        this.hasResult = false;
        this.overlay.hidden = false;
        this.setState(1);
    }

    close() {
        this.clearTimers();
        this.overlay.hidden = true;
        this.state = 0;
        this.hasResult = false;
        for (const name of ANIMATIONS) this.screen.items[name]?.animation?.stop();
    }

    requestClose() {
        if (![1, 3, 7].includes(this.state)) return;
        this.close();
    }

    refresh() {
        if (this.overlay.hidden) return;
        const { screen, status } = this;
        screen.text("happycube_txt_cubecount", `${status.cubes}개`);
        screen.text("happycube_txt_hammercount", `${status.hammers}개`);
        screen.enable("happycube_btn_open", true);
        if (this.prize) this.refreshPrize();
    }

    refreshPrize() {
        if (!this.prize) return;
        const { screen } = this;
        const code = this.prize.code ?? "";
        const name = prizeName(code, this.prize.name, this.meta);
        screen.text("happycube_result_txt_itemname", name);
        this.drawIcon(screen.get("happycube_panel_icon"), this.prizeIcon(code));
        this.drawIcon(screen.get("happycube_result_panel_icon"), this.prizeIcon(code));
    }

    setState(state) {
        this.clearTimers();
        this.state = state;
        const { screen } = this;
        const closeEnabled = [1, 3, 7].includes(state);
        screen.enable("happycube_btn_close", closeEnabled);
        if (state === 1) {
            for (const name of ["happycube_ani_open", "happycube_ani_light"]) {
                screen.items[name]?.animation?.stop();
                screen.show(name, false);
            }
            for (const name of OPEN_CONTENT) screen.show(name, false);
            for (const name of RESULT_BUTTONS) screen.show(name, false);
            screen.show("happycube_panel_result", false);
            this.showOnlyPanels("happycube_panel_info");
            screen.show("happycube_panel_info", true);
            screen.show("happycube_btn_open", true);
            screen.show("happycube_btn_buyhammer", true);
            screen.show("happycube_ani_cube", true);
            const cube = screen.items.happycube_ani_cube?.animation;
            if (cube) cube.play(cube.first, 0);
            screen.show("happycube_openmsg", false);
            screen.show("happycube_click_rect", false);
            screen.show("happycube_panel_icon", false);
            screen.show("happycube_infomsg", false);
            screen.show("happycube_result_panel_icon", false);
            screen.show("happycube_result_txt_itemname", false);
            screen.show("happycube_result_getitemmsg", false);
            screen.show("happycube_result_checkmyitemmsg", false);
            screen.enable("happycube_result_btn_openagain", true);
            screen.enable("happycube_result_btn_close", true);
            this.prize = null;
            this.hasResult = false;
            this.refresh();
            return;
        }
        if (state === 2 || state === 3) {
            screen.items.happycube_ani_cube?.animation?.stop();
            screen.show("happycube_panel_info", false);
            screen.show("happycube_panel_result", false);
            screen.show("happycube_panel_open", true);
            for (const name of ["happycube_openmsg", "happycube_infomsg", "happycube_click_rect"]) {
                screen.show(name, true);
            }
            screen.show("happycube_panel_icon", false);
            screen.show("happycube_ani_light", false);
            this.setOpenMessage(false);
            const open = screen.items.happycube_ani_open;
            if (state === 2) {
                screen.show("happycube_ani_open", true);
                if (open?.animation) open.animation.play(open.animation.parts[0]?.name ?? 0, 0);
                this.setAlpha(["happycube_panel_open", "happycube_ani_open",
                               "happycube_click_rect", "happycube_infomsg"], 0);
                screen.enable("happycube_btn_close", false);
                this.fade(["happycube_panel_open", "happycube_ani_open",
                           "happycube_click_rect", "happycube_infomsg"], 0, 1, 1000,
                          () => { if (this.state === 2) this.setState(3); });
            } else {
                this.setAlpha(["happycube_panel_open", "happycube_ani_open",
                               "happycube_click_rect", "happycube_infomsg"], 1);
                if (open?.animation && !open.animation.running) {
                    open.animation.play(open.animation.parts[0]?.name ?? 0, 0);
                }
                this.hasResult = false;
                screen.enable("happycube_btn_close", true);
                screen.show("happycube_click_rect", true);
            }
            return;
        }
        if (state === 4) {
            this.hasResult = false;
            this.prize = null;
            for (const name of ["happycube_openmsg", "happycube_infomsg", "happycube_click_rect"]) {
                screen.show(name, false);
            }
            screen.show("happycube_panel_icon", false);
            screen.show("happycube_result_panel_icon", false);
            screen.enable("happycube_btn_close", false);
            const open = screen.items.happycube_ani_open?.animation;
            if (open) {
                screen.show("happycube_ani_open", true);
                const part = open.parts[1];
                open.play(part?.name ?? 1, 1);
            }
            const light = screen.items.happycube_ani_light?.animation;
            if (light) {
                screen.show("happycube_ani_light", true);
                light.play(light.first, 1);
            }
            this.runOpening();
            return;
        }
        if (state === 5 || state === 6 || state === 7) {
            screen.items.happycube_ani_open?.animation?.stop();
            screen.items.happycube_ani_light?.animation?.stop();
            screen.show("happycube_panel_open", false);
            screen.show("happycube_panel_info", false);
            screen.show("happycube_panel_result", true);
            screen.show("happycube_result_txt_itemname", true);
            screen.show("happycube_result_getitemmsg", true);
            screen.show("happycube_result_checkmyitemmsg", true);
            screen.show("happycube_result_panel_icon", true);
            this.refreshPrize();
            if (state === 5) {
                for (const name of RESULT_BUTTONS) screen.show(name, false);
                this.fade(RESULT_FADE, 0, 1, 1000, () => { if (this.state === 5) this.setState(6); });
            } else if (state === 6) {
                for (const name of RESULT_BUTTONS) screen.show(name, true);
                this.setAlpha(RESULT_BUTTONS, 0);
                this.fade(RESULT_BUTTONS, 0, 1, 1000, () => { if (this.state === 6) this.setState(7); });
            } else {
                this.setAlpha(RESULT_FADE, 1);
                for (const name of RESULT_BUTTONS) {
                    screen.show(name, true);
                    screen.enable(name, true);
                }
                this.setAlpha(RESULT_BUTTONS, 1);
                screen.enable("happycube_btn_close", true);
            }
            return;
        }
    }

    runOpening() {
        if (this.openFrame) cancelAnimationFrame(this.openFrame);
        const started = performance.now();
        let last = started, elapsed = 0, timeout = 0;
        const STEP = () => {
            if (this.state !== 4) return;
            const now = performance.now();
            const dt = Math.min((now - last) / 1000, 0.033);
            last = now;
            elapsed += dt;
            let ms = Math.round(elapsed * 1000);
            if (ms > 3520 && !this.hasResult) {
                timeout += dt;
                if (timeout > 3) {
                    this.fail();
                    return;
                }
                elapsed = 3.52;
                ms = 3520;
            }
            if (this.hasResult && ms > 3520) {
                const icon = this.screen.items.happycube_panel_icon;
                if (icon) this.screen.show("happycube_panel_icon", true);
            }
            if (ms > 4240) {
                if (!this.prize) {
                    // no response yet: keep waiting for it/timeout, holding at the end
                    elapsed = 4.24;
                } else {
                    this.openFrame = null;
                    this.setState(5);
                    return;
                }
            }
            this.openFrame = requestAnimationFrame(STEP);
        };
        this.openFrame = requestAnimationFrame(STEP);
    }

    fail(message = "") {
        this.openFrame = null;
        this.close();
        this.say(String(message || ERR_GENERIC));
    }

    drawIcon(holder, path) {
        holder.replaceChildren();
        if (!path || !(path in this.pack.files)) return;
        const [, , width, height] = this.pack.files[path];
        const icon = document.createElement("img");
        icon.src = this.pack.address(path);
        icon.alt = "";
        icon.draggable = false;
        Object.assign(icon.style, { display: "block", width: `${width}px`, height: `${height}px` });
        holder.append(icon);
    }

    prizeIcon(code) {
        const parsed = code.slice(0, 10);
        return this.meta.groups?.[parsed]?.icon || itemIcon("T" + code.slice(5, 10), this.meta) || "";
    }

    say(text, question = false) {
        const box = this.lobby.screen.get("ch_MessageBox_Dlg_group");
        const answer = this.lobby.dialogs.say(text, question);
        if (box) box.style.zIndex = 7000;
        return answer;
    }

    async requestOpen() {
        if (this.state !== 1) return;
        const status = this.status;
        if (!status.cubes) {
            await this.say("보유 중인 해피큐브가 없습니다.\n게임에서 해피큐브를 획득해 주세요.");
            return;
        }
        if (!status.hammers) {
            const buy = await this.say(
                "해피큐브를 열기 위해서는 해머가 필요합니다. 구매하시겠습니까?", true);
            if (buy && this.state === 1 && !this.overlay.hidden) this.buyHammer();
            return;
        }
        const sure = await this.say("해머 1개를 사용합니다.", true);
        if (sure && this.state === 1 && !this.overlay.hidden) this.setState(2);
    }

    clickCube() {
        if (this.state !== 3) return;
        this.setState(4);
        if (this.lobby.channel) this.lobby.channel.send("Shop_RequestUseHappyCubeHammerToS", {});
    }

    buyHammer() {
        this.close();
        this.lobby.openShop("shop", { group: HAMMER_GROUP, buy: true });
    }

    onHammer(info) {
        if (this.overlay.hidden || this.state !== 4) return;
        if (Number(info.result) === 0) {
            this.prize = info;
            this.hasResult = true;
            this.refreshPrize();
        } else {
            this.fail(info.error ?? info.message ?? "");
        }
    }
}
