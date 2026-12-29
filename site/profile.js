// A player's profile window: basic information, missions, emblems and titles, with the buttons
// that wear and throw away emblems and titles.

import { NO_MISSION, GRADE_EMBLEM,
         missionRows, missionCounts, missionPage, decorationsPage,
         canWearDecoration, wearFields, canDeleteDecoration, cleanDecorationName,
         formatPrice, formatNumber } from "./shop-logic.js";
import { t } from "./language.js";

const TABS = ["radio_basic", "radio_mission", "radio_emblem", "radio_called"];
const PANELS = ["group_basicinfo", "group_mission", "group_emblem", "group_called"];

function mergeShelf(oldShelf, inventoryShelf, shown, meta) {
    if (!inventoryShelf) return oldShelf;
    const known = new Map((oldShelf?.items ?? []).map((item) => [item.code, item]));
    const items = (inventoryShelf.items ?? []).map((item) => {
        const before = known.get(item.code) ?? {};
        return {
            ...before, ...item,
            name: item.name || before.name || meta?.items?.[item.code]?.name || "",
            mission: item.mission ?? before.mission ?? NO_MISSION,
        };
    });
    return {
        items,
        shown: shown ?? inventoryShelf.shown ?? oldShelf?.shown ?? "",
        slots: inventoryShelf.slots ?? oldShelf?.slots ?? 4,
    };
}

export class Profile {
    constructor(lobby) {
        this.lobby = lobby;
        this.screen = lobby.screen;
        this.dialog = this.screen.get("ch_group_MemberInfo");
        this.visible = false;
        this.tab = 0;
        this.info = null;
        this.selectedEmblem = null;
        this.selectedTitle = null;
        this.missionPage = 0;
        this.emblemPage = 0;
        this.titlePage = 0;
        this.busy = false;
        this.setup();
    }

    setup() {
        const { screen } = this;
        for (const panel of PANELS) screen.show(panel, false);
        for (const name of ["group_emblem_tooltip", "group_called_panel", "group_mission_panel",
                            "group_emblem_msgpopup", "group_called_msgpopup"]) {
            if (name in screen.items) screen.show(name, false);
        }
        screen.show("group_emblem_msgpopup", false);
        screen.show("group_called_msgpopup", false);
        // Templates that the list copies come from.
        for (const name of ["listitem_mission", "listitem_emblem", "listitem_called"]) {
            if (name in screen.items) screen.get(name).hidden = true;
        }
        this.makeViews();
        screen.radio(TABS, (name) => this.showTab(TABS.indexOf(name)));
        screen.check(TABS, TABS[0]);
        screen.click("button_memberinfo_close", () => this.close());
        screen.click("button_mission_close", () => this.close());
        screen.click("button_emblemclose", () => this.close());
        screen.click("button_called_close", () => this.close());
        screen.click("button_mission_buy", () => this.goShop());
        screen.click("button_emblembuy", () => this.goShop());
        screen.click("button_called_buy", () => this.goShop());
        screen.click("button_register", () => this.wearSelected("emblems"));
        screen.click("button_called_register", () => this.wearSelected("titles"));
        screen.click("button_remove", () => this.askDelete("emblems"));
        screen.click("button_called_remove", () => this.askDelete("titles"));
        screen.click("button_msgpopup_ok", () => this.confirmDelete("emblems"));
        screen.click("button_msgpopup_cancel", () => screen.show("group_emblem_msgpopup", false));
        screen.click("button_called_msgpopup_ok", () => this.confirmDelete("titles"));
        screen.click("button_called_msgpopup_cancel", () => screen.show("group_called_msgpopup", false));
        screen.items.scroll_missionlist.bar.changed = (value) => {
            if (this.syncing) return;
            this.missionPage = Math.round(value);
            if (this.visible && this.tab === 1) this.drawMissions();
        };
        screen.items.scroll_emblemlist.bar.changed = (value) => {
            if (this.syncing) return;
            this.emblemPage = Math.round(value);
            if (this.visible && this.tab === 2) this.drawEmblems();
        };
        screen.items.scroll_called.bar.changed = (value) => {
            if (this.syncing) return;
            this.titlePage = Math.round(value);
            if (this.visible && this.tab === 3) this.drawTitles();
        };
    }

    makeViews() {
        const { screen } = this;
        const view = (host, left, top, width, height) => {
            const outer = document.createElement("div");
            Object.assign(outer.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`,
                                         height: `${height}px`, overflow: "hidden" });
            const inner = document.createElement("div");
            Object.assign(inner.style, { left: "0px", top: "0px", width: `${width}px` });
            outer.append(inner);
            screen.get(host).append(outer);
            return inner;
        };
        this.missionList = view("group_mission", 14, 64, 472, 280);
        this.emblemList = view("group_emblem", 19, 123, 468, 208);
        this.titleList = view("group_called", 16, 118, 468, 200);
    }

    async open(tab = "basic", member = null) {
        const names = { basic: 0, mission: 1, missions: 1, emblem: 2, emblems: 2, called: 3,
                        title: 3, titles: 3 };
        this.tab = names[tab] ?? 0;
        const who = member || this.lobby.name;
        try {
            this.info = await this.lobby.fetchProfileInfo(who);
        } catch (error) {
            console.error(error);
            return;
        }
        if (!this.info) return;
        this.selectedEmblem = this.info.emblems?.shown || this.info.profile?.emblem || GRADE_EMBLEM;
        this.selectedTitle = this.info.titles?.shown ?? this.info.profile?.title ?? "";
        this.missionPage = this.emblemPage = this.titlePage = 0;
        this.visible = true;
        this.dialog.hidden = false;
        this.dialog.classList.add("modal");
        this.dialog.style.zIndex = 4200;
        this.showTab(this.tab);
    }

    close() {
        this.visible = false;
        this.dialog.hidden = true;
        this.dialog.classList.remove("modal");
        this.screen.show("group_emblem_msgpopup", false);
        this.screen.show("group_called_msgpopup", false);
    }

    goShop() {
        this.close();
        this.lobby.openShop("shop", { tab: 2 });
    }

    showTab(index) {
        const { screen } = this;
        this.tab = index;
        screen.check(TABS, TABS[index]);
        PANELS.forEach((panel, i) => screen.show(panel, i === index));
        screen.show("group_emblem_msgpopup", false);
        screen.show("group_called_msgpopup", false);
        screen.show("group_emblem_tooltip", false);
        screen.show("group_mission_panel", false);
        screen.show("group_called_panel", false);
        if (!this.info) return;
        if (index === 0) this.drawBasic();
        else if (index === 1) this.drawMissions();
        else if (index === 2) this.drawEmblems();
        else this.drawTitles();
    }

    refresh() {
        if (!this.visible) return;
        this.showTab(this.tab);
    }

    receive(info) {
        if (!info) return;
        if (this.visible && this.info && info.member === this.info.member) {
            this.info = info;
            this.refresh();
        }
    }

    /** Joins the profile's own data with the inventory and display updates of the lobby. */
    sync() {
        if (!this.visible || !this.info || this.info.member !== this.lobby.name) return;
        const member = this.lobby.members.get(this.lobby.name) ?? {};
        const inv = this.lobby.inventoryData;
        const old = this.info;
        const basic = { ...(old.basic ?? {}) };
        if (member.grade_name) basic.grade_name = member.grade_name;
        if (member.grade !== undefined) basic.grade = member.grade;
        if (member.rating !== undefined) basic.rating = member.rating;
        if (member.gender) basic.gender = member.gender;
        this.info = {
            ...old,
            basic,
            profile: { ...(old.profile ?? {}), ...(this.lobby.ownProfile ?? {}) },
            emblems: mergeShelf(old.emblems, inv?.emblems,
                                member.emblem ?? this.lobby.emblemsInfo?.shown ?? old.emblems?.shown,
                                this.lobby.shopMeta),
            titles: mergeShelf(old.titles, inv?.titles,
                               member.title ?? this.lobby.titlesInfo?.shown ?? old.titles?.shown,
                               this.lobby.shopMeta),
            missions: this.lobby.missions?.length ? this.lobby.missions : old.missions,
            mission_states: this.lobby.missionStates?.length ? this.lobby.missionStates
                : old.mission_states,
        };
        // A removed or expired emblem or title is no longer selected.
        const emblems = this.info.emblems?.items ?? [];
        if (!emblems.some((item) => item.code === this.selectedEmblem)) {
            this.selectedEmblem = emblems[0]?.code ?? GRADE_EMBLEM;
        }
        const titles = this.info.titles?.items ?? [];
        if (!titles.some((item) => item.code === this.selectedTitle)) {
            this.selectedTitle = this.info.titles?.shown ?? "";
        }
        this.refresh();
    }

    onOwnInfo(info) {
        if (!this.visible || !info || info.member !== this.lobby.name) return;
        this.info = info;
        this.refresh();
    }

    // ---- Basic information

    drawBasic() {
        const { screen, info } = this;
        const basic = info.basic ?? {}, profile = info.profile ?? {};
        const member = this.lobby.members.get(info.member) ?? {};
        const gender = basic.gender || member.gender || "";
        const grade = Number(basic.grade ?? member.grade) || 0;
        const best = Number(profile.best_grade) || grade;
        const title = profile.title || member.title || "";
        const titleName = cleanDecorationName(this.lobby.titles?.get?.(title) ?? "");
        screen.text("text_mainnickname", info.member);
        screen.text("text_called", title ? `[${titleName || title}]` : "[호칭없음]");
        screen.text("text_nickname", info.member);
        screen.text("text_ageandsex", gender ? `(${t(gender === "F" ? "여" : "남")})` : "");
        screen.text("text_tp", info.member === this.lobby.name ? formatPrice(this.lobby.points || 0) : "");
        screen.text("text_level", basic.grade_name || member.grade_name || "");
        screen.text("text_bestlevel", profile.best_grade_name || "");
        screen.tile("image_level", grade);
        screen.tile("image_bestlevel", best);
        this.drawEmblemSafe(screen.get("group_main_emblem"),
                            profile.emblem || member.emblem || GRADE_EMBLEM, grade, "l");
        const wins = Number(basic.wins ?? member.wins) || 0;
        const losses = Number(basic.losses ?? member.losses) || 0;
        const plays = Number(member.plays ?? (wins + losses)) || 0;
        const rating = Number(basic.rating ?? member.rating) || 0;
        screen.text("text_rating", formatNumber(rating));
        screen.text("text_matchrecord", `${plays}전 ${wins}승 ${losses}패`);
        screen.text("text_percentwin", `${plays ? Math.floor(100 * wins / plays) : 0}%`);
        screen.text("text_averagespeed", (Number(basic.speed || 0) / 1000).toFixed(2));
        screen.text("text_averageattackspeed", (Number(basic.attack_speed || 0) / 1000).toFixed(2));
        screen.text("text_maxcombo", `${Number(basic.max_combo ?? 0)}콤보`);
        screen.text("text_maxwin", `${Number(profile.best_streak ?? 0)}연승`);
        const modes = profile.single_modes ?? [];
        const rank = (i) => {
            const mode = modes[i], value = Number(mode?.rank) || 0;
            return value ? `${value}위` : "--위";
        };
        screen.text("text_rankingsinglemarathon", rank(0));
        screen.text("text_rankingsingle40lines", rank(1));
        screen.text("text_rankingsingleultira", rank(2));
        screen.text("text_guild", basic.guild || profile.guild || "");
        screen.show("group_guild", !!(basic.guild || profile.guild));
        screen.text("text_schoolname", "등록학교가 없습니다");
        screen.text("text_schoolranking", "--위");
        for (const name of ["button_invitegame", "button_addbuddy", "button_banish"]) {
            if (name in screen.items) screen.show(name, false);
        }
        screen.show("button_memberinfo_close", true);
    }

    async drawEmblemSafe(holder, code, grade, size) {
        if (!holder) return;
        try {
            if (!this.lobby.emblems) return;
            const { icons } = await this.lobby.emblems;
            if (icons[code]) await this.lobby.drawEmblem(holder, { emblem: code, grade }, size);
            else holder.replaceChildren();
        } catch (error) {
            console.error(error);
        }
    }

    // ---- Missions

    drawMissions() {
        const { screen, info } = this;
        const rows = missionRows(info.missions, info.mission_states);
        const counts = missionCounts(rows);
        screen.text("text_mission_count_total", String(counts.total));
        screen.text("text_mission_count_success", String(counts.done));
        screen.text("text_mission_count_ing", String(counts.active));
        const page = missionPage(rows, this.missionPage);
        this.missionPage = page.page;
        this.syncing = true;
        screen.items.scroll_missionlist.bar.range(Math.max(page.pages - 1, 0), 1, 1);
        screen.items.scroll_missionlist.bar.move(this.missionPage);
        this.syncing = false;
        this.missionList.replaceChildren();
        for (const [index, mission] of page.rows.entries()) {
            const row = screen.copy(["listitem_mission"]);
            row.element.hidden = false;
            Object.assign(row.element.style, { left: "0px", top: `${index * 52}px`,
                                               width: "472px", height: "52px" });
            row.show("image_mission_over", false);
            row.text("text_mission_title", mission.text);
            const benefits = [];
            const meta = this.lobby.shop?.meta ?? this.lobby.shopMeta;
            const b = mission.benefit ?? {};
            for (const code of [b.emblem, b.title]) {
                if (!code) continue;
                const name = cleanDecorationName(meta?.items?.[code]?.name || "");
                if (name) benefits.push(t(name));
            }
            row.text("text_mission_called", benefits.join(" / ") || mission.hint || "");
            for (let star = 1; star <= 3; star++) {
                const name = `image_mission_difficulty${star}`;
                row.show(name, star <= mission.stars);
                if (star <= mission.stars) row.tile(name, 0);
            }
            row.show("image_mission_success", mission.done);
            row.text("text_mission_currentrecord", mission.done ? "완료" : (mission.progress || ""));
            row.element.onmouseenter = () => {
                row.show("image_mission_over", true);
                if (mission.hint) this.showMissionTip(mission);
            };
            row.element.onmouseleave = () => row.show("image_mission_over", false);
            this.missionList.append(row.element);
            if (mission.benefit?.emblem) {
                this.drawEmblemSafe(row.get("group_mission_emblem"), mission.benefit.emblem,
                                    Number(info.basic?.grade) || 0, "s");
            }
        }
    }

    showMissionTip(mission) {
        const { screen } = this;
        screen.show("group_mission_panel", true);
        screen.text("mission_tooltip_txt_name", mission.text);
        screen.text("mission_tooltip_txt_info", mission.hint || "");
    }

    // ---- Emblems

    drawEmblems() {
        const { screen, info } = this;
        const decorations = {
            items: info.emblems?.items ?? [],
            shown: info.emblems?.shown || info.profile?.emblem || GRADE_EMBLEM,
            slots: Number(info.emblems?.slots) || 4,
        };
        const used = decorations.items.length ?? 0;
        screen.text("text_count_total", String(decorations.items.length));
        screen.text("text_count_mission", String(Math.max(0, decorations.items.length - 1)));
        screen.text("text_count_deco", String(used));
        const page = decorationsPage(decorations, "emblems", this.emblemPage);
        this.emblemPage = page.page;
        this.syncing = true;
        screen.items.scroll_emblemlist.bar.range(Math.max(page.pages - 1, 0), 1, 1);
        screen.items.scroll_emblemlist.bar.move(this.emblemPage);
        this.syncing = false;
        this.emblemList.replaceChildren();
        const grade = Number(info.basic?.grade ?? info.profile?.grade) || 0;
        for (const [index, item] of page.rows.entries()) {
            const row = screen.copy(["listitem_emblem"]);
            row.element.hidden = false;
            row.element.style.cursor = "pointer";
            const col = index % 4, line = Math.floor(index / 4);
            Object.assign(row.element.style, { left: `${col * 118}px`, top: `${line * 103}px`,
                                               width: "110px", height: "101px" });
            row.show("image_empty", false);
            row.show("image_select_check", this.selectedEmblem === item.code);
            row.text("text_emblem", cleanDecorationName(item.name) || item.code);
            this.drawEmblemSafe(row.get("group_memberinfo_emblem"), item.code, grade, "l");
            row.element.onclick = () => {
                this.selectedEmblem = item.code;
                this.drawEmblems();
            };
            row.element.onmouseenter = () => {
                screen.show("group_emblem_tooltip", true);
                const mission = item.mission !== undefined && item.mission !== NO_MISSION
                    ? missionRows(info.missions, info.mission_states)
                        .find((each) => each.mission === Number(item.mission)) : null;
                screen.text("text_emblemtitle", cleanDecorationName(item.name) || item.code);
                screen.text("text_tooltip_mission", mission?.hint || cleanDecorationName(item.name) || "");
            };
            row.element.onmouseleave = () => screen.show("group_emblem_tooltip", false);
            this.emblemList.append(row.element);
        }
        const chosen = decorations.items.find((item) => item.code === this.selectedEmblem);
        if (chosen) {
            screen.text("text_emblemtitle", cleanDecorationName(chosen.name) || chosen.code);
            screen.text("text_emblemtype", chosen.code === GRADE_EMBLEM ? "등급 엠블럼" : "엠블럼");
            this.drawEmblemSafe(screen.get("group_mainemblem"), chosen.code, grade, "xl");
        } else {
            this.drawEmblemSafe(screen.get("group_mainemblem"), decorations.shown, grade, "xl");
        }
        screen.show("button_register", true);
        screen.show("button_remove", true);
    }

    // ---- Titles

    drawTitles() {
        const { screen, info } = this;
        const items = [...(info.titles?.items ?? [])];
        if (!items.some((item) => item.code === "")) {
            items.unshift({ code: "", name: "호칭없음", mission: NO_MISSION });
        }
        const decorations = {
            items,
            shown: info.titles?.shown ?? info.profile?.title ?? "",
            slots: Number(info.titles?.slots) || 4,
        };
        screen.text("text_called_count_total", String(decorations.items.length));
        screen.text("text_called_count_mission", String(Math.max(0, decorations.items.length - 1)));
        screen.text("text_called_count_deco", String(decorations.items.length));
        const page = decorationsPage(decorations, "titles", this.titlePage);
        this.titlePage = page.page;
        this.syncing = true;
        screen.items.scroll_called.bar.range(Math.max(page.pages - 1, 0), 1, 1);
        screen.items.scroll_called.bar.move(this.titlePage);
        this.syncing = false;
        this.titleList.replaceChildren();
        for (const [index, item] of page.rows.entries()) {
            const row = screen.copy(["listitem_called"]);
            row.element.hidden = false;
            row.element.style.cursor = "pointer";
            Object.assign(row.element.style, { left: "0px", top: `${index * 28}px`,
                                               width: "468px", height: "28px" });
            row.show("image_called_empty", false);
            row.show("image_called_select_check", this.selectedTitle === item.code);
            row.text("text_listitem_called", cleanDecorationName(item.name) || "호칭없음");
            const mission = item.mission !== undefined && item.mission !== NO_MISSION
                ? missionRows(info.missions, info.mission_states)
                    .find((each) => each.mission === Number(item.mission)) : null;
            row.text("text_listitem_mission", mission?.text || "");
            for (let star = 1; star <= 3; star++) {
                row.show(`image_listitem_difficulty${star}`, !!mission && star <= mission.stars);
                if (mission && star <= mission.stars) row.tile(`image_listitem_difficulty${star}`, 0);
            }
            row.element.onclick = () => {
                this.selectedTitle = item.code;
                this.drawTitles();
            };
            row.element.onmouseenter = () => {
                screen.show("group_called_panel", true);
                screen.text("called_tooltip_txt_name", cleanDecorationName(item.name) || "호칭없음");
                screen.text("called_tooltip_txt_info", mission?.hint || "");
            };
            row.element.onmouseleave = () => screen.show("group_called_panel", false);
            this.titleList.append(row.element);
        }
        const chosen = decorations.items.find((item) => item.code === this.selectedTitle);
        screen.text("text_called_main", chosen ? (cleanDecorationName(chosen.name) || "호칭없음") : "호칭없음");
    }

    // ---- Wearing and deleting

    wearSelected(kind) {
        const { lobby, info } = this;
        const decorations = kind === "emblems" ? info.emblems : info.titles;
        const code = kind === "emblems" ? this.selectedEmblem : this.selectedTitle;
        if (!canWearDecoration(kind, code, decorations)) return;
        const current = {
            emblem: info.emblems?.shown || info.profile?.emblem || GRADE_EMBLEM,
            title: info.titles?.shown ?? info.profile?.title ?? "",
        };
        const fields = wearFields(kind, code, current);
        lobby.channel.send("Channel_OrderTypeChangeDisplayMemberInfoToS", fields);
        // The server broadcasts the change; keep the window in step meanwhile.
        if (kind === "emblems") info.emblems = { ...info.emblems, shown: fields.emblem };
        else info.titles = { ...info.titles, shown: fields.title };
        if (info.profile) info.profile = { ...info.profile, ...fields };
        this.refresh();
    }

    askDelete(kind) {
        const code = kind === "emblems" ? this.selectedEmblem : this.selectedTitle;
        if (!code) return;
        if (!canDeleteDecoration(kind, code)) return;
        this.screen.show(kind === "emblems" ? "group_emblem_msgpopup" : "group_called_msgpopup", true);
    }

    async confirmDelete(kind) {
        const { lobby, info } = this;
        const code = kind === "emblems" ? this.selectedEmblem : this.selectedTitle;
        this.screen.show(kind === "emblems" ? "group_emblem_msgpopup" : "group_called_msgpopup", false);
        if (!code || this.busy) return;
        this.busy = true;
        try {
            const [to, answer] = kind === "emblems"
                ? ["Channel_RequestDeleteEmblemToS", "Channel_ResponseDeleteEmblemToC"]
                : ["Channel_RequestDeleteAliasToS", "Channel_ResponseDeleteAliasToC"];
            const reply = await lobby.channel.ask(to, { code }, answer);
            if (reply.done) {
                if (kind === "emblems") {
                    info.emblems = { ...info.emblems, items: (info.emblems.items ?? [])
                        .filter((item) => item.code !== code) };
                    if (this.selectedEmblem === code) {
                        this.selectedEmblem = GRADE_EMBLEM;
                        if (info.emblems.shown === code) {
                            info.emblems.shown = GRADE_EMBLEM;
                            lobby.channel.send("Channel_OrderTypeChangeDisplayMemberInfoToS", {
                                emblem: GRADE_EMBLEM, title: info.titles?.shown ?? "",
                            });
                        }
                    }
                } else {
                    info.titles = { ...info.titles, items: (info.titles.items ?? [])
                        .filter((item) => item.code !== code) };
                    if (this.selectedTitle === code) {
                        this.selectedTitle = "";
                        if (info.titles.shown === code) {
                            info.titles.shown = "";
                            lobby.channel.send("Channel_OrderTypeChangeDisplayMemberInfoToS", {
                                emblem: info.emblems?.shown || GRADE_EMBLEM, title: "",
                            });
                        }
                    }
                }
                this.refresh();
            }
        } catch (error) {
            console.error(error);
        } finally {
            this.busy = false;
        }
    }
}
