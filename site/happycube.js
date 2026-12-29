// The Happy Cube dialog: how many cubes and hammers are left, and the prize from the hammer.

import { Screen } from "./screen.js";
import { HAMMER_GROUP, cubeView, prizeName, itemIcon } from "./shop-logic.js";

const PANELS = ["happycube_panel_info", "happycube_panel_open", "happycube_panel_result"];
const ANIMATIONS = ["happycube_ani_cube", "happycube_ani_open", "happycube_ani_light"];
const OPEN_PARTS = ["happycube_openmsg", "happycube_click_rect", "happycube_panel_icon",
                    "happycube_infomsg"];

export class HappyCubeDialog {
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
        this.setup();
    }

    setup() {
        const { screen } = this;
        screen.get("back_ground").hidden = true;
        for (const name of PANELS) screen.show(name, false);
        for (const name of ANIMATIONS) if (name in screen.items) screen.show(name, false);
        for (const name of OPEN_PARTS) if (name in screen.items) screen.show(name, false);
        const root = screen.get("happycube_panel_root");
        root.style.left = `${this.panelLeft}px`;
        root.style.top = `${this.panelTop}px`;
        const close = screen.get("happycube_btn_close");
        close.style.left = `${this.panelLeft + 373}px`;
        close.style.top = `${this.panelTop + 5}px`;
        close.onclick = () => this.close();
        screen.click("happycube_btn_open", () => this.requestOpen());
        screen.click("happycube_btn_buyhammer", () => {
            this.close();
            this.lobby.openShop("shop", { group: HAMMER_GROUP, buy: true });
        });
        screen.click("happycube_result_btn_openagain", () => {
            if (this.status.canOpen) this.requestOpen();
            else { this.phase = "info"; this.showPanel("happycube_panel_info"); this.refresh(); }
        });
        screen.click("happycube_result_btn_close", () => this.close());
        this.overlay.style.zIndex = 4500;
    }

    get cubes() {
        return Number(this.lobby.cubes) || 0;
    }

    get inventory() {
        return this.lobby.inventoryData ?? {};
    }

    get status() {
        return cubeView(this.cubes, this.inventory);
    }

    showPanel(name) {
        for (const panel of PANELS) this.screen.show(panel, panel === name);
    }

    open() {
        this.phase = "info";
        this.waiting = false;
        this.prize = null;
        this.overlay.hidden = false;
        this.showPanel("happycube_panel_info");
        this.refresh();
        this.lobby.channel.send("Shop_GetInventoryInfoToS", {});
    }

    close() {
        this.overlay.hidden = true;
        this.phase = null;
        this.waiting = false;
    }

    refresh() {
        if (this.overlay.hidden) return;
        const { screen, status } = this;
        screen.text("happycube_txt_cubecount", `${status.cubes}개`);
        screen.text("happycube_txt_hammercount", `${status.hammers}개`);
        screen.enable("happycube_btn_open", !this.waiting && status.canOpen);
        if (this.phase === "result" && this.prize) {
            const code = this.prize.code ?? "";
            const name = prizeName(code, this.prize.name, this.meta);
            screen.text("happycube_result_txt_itemname", name);
            this.drawIcon(screen.get("happycube_result_panel_icon"), this.prizeIcon(code));
            screen.enable("happycube_result_btn_openagain", !this.waiting && status.canOpen);
        }
    }

    prizeIcon(code) {
        const parsed = code.slice(0, 10);
        return this.meta.groups?.[parsed]?.icon || itemIcon("T" + code.slice(5, 10), this.meta) || "";
    }

    drawIcon(holder, path) {
        holder.replaceChildren();
        if (!path || !(path in this.pack.files)) return;
        const [, , width, height] = this.pack.files[path];
        const icon = document.createElement("div");
        Object.assign(icon.style, { left: 0, top: 0, width: `${width}px`, height: `${height}px`,
                                    backgroundImage: `url(${this.pack.address(path)})` });
        holder.append(icon);
    }

    requestOpen() {
        if (this.waiting || !this.status.canOpen) return;
        this.waiting = true;
        this.phase = "waiting";
        this.refresh();
        this.lobby.channel.send("Shop_RequestUseHappyCubeHammerToS", {});
    }

    onHammer(info) {
        if (this.overlay.hidden) return;
        this.waiting = false;
        if (Number(info.result) === 0) {
            this.prize = info;
            this.phase = "result";
            this.showPanel("happycube_panel_result");
            this.refresh();
            if (this.phase === "result") {
                // The server sends the cube count and the inventory right after this message.
                setTimeout(() => this.refresh(), 0);
            }
        } else {
            this.phase = "info";
            this.showPanel("happycube_panel_info");
            this.refresh();
            const box = this.lobby.screen.get("ch_MessageBox_Dlg_group");
            this.lobby.dialogs.say(info.error || "해머가 부족합니다.");
            box.style.zIndex = 7000;
        }
    }
}
