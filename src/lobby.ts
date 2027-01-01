// The lobby of a channel: its rooms and players, the chat, and what the player can do there.

import { encode } from "./codec.ts";
import { Dialogs, PLAYABLE, quickJoin } from "./dialogs.ts";
import { GRADES } from "./grades.ts";
import { levelupPopupView, pcRoomActive, roomCreationAllowed } from "./day-logic.ts";
import { HappyCubeDialog } from "./happycube.ts";
import { relabel } from "./language.ts";
import { RANDOM_NAMES, randomPlaces } from "./maps.ts";
import { choose, options } from "./options.ts";
import {
    ensureSessionBaseline, exitSessionView, newSession, roomRecordLine, sessionBaseline,
} from "./exit-logic.ts";
import { Report } from "./report.ts";
import { Room } from "./room.ts";
import { Shop } from "./shop.ts";
import { Single } from "./single.ts";
import { Screen, loadPack } from "./screen.ts";
import { openSettings } from "./settings-window.ts";
import { Social } from "./social.ts";
import { gooutClick, lobbyClick, playMusic, setVolumes } from "./sound.ts";
import { cleanDecorationName, formatNumber, nicknameChangeAvailable } from "./shop-logic.ts";

const CHANNEL = { game_id: "TET4", sub_id: "0015A" };
const ANY_ROOM = 0xFFFFFFFF;                // the server chooses the number
const [EMPTY, WAITING] = [0, 4];            // states of a room
const FRIENDS = 6;                          // what a friends' room counts as
const ROOM_SIZE = 6;

const TABS = ["ch_channel_allTab_but", "ch_channel_guildtab_but", "ch_channel_buddytab_but"];
const [WARNING, BANISHED, CONNECTION_LOST, ROOM_RECORD] = [10197, 10175, 10044, 10202];         // texts
const GAME_SERVER_LOST = 10021;              // the room/game socket ended abnormally
const MEMBER = "v3e";                       // a role in the lobby
const SPEECH_PAUSE = 500;                   // milliseconds
const NO_ROOM = "바로입장 옵션에 맞는 입장 가능한 방이 없습니다";

/** Room-info truncation of a long nickname (FUN_004aac90): 6/7 chars and "...". */
export function roomNickname(name) {
    const text = String(name ?? "");
    if (text.length <= 10) return text;
    const ascii = (text.match(/[0-9A-Za-z]/g) ?? []).length;
    return `${text.slice(0, ascii % 2 === 0 ? 7 : 6)}...`;
}

export class Lobby {
    [key: string]: any;
    /** In an arena, through a connection that has logged in already. */
    constructor(pack, channel, arena, leave,
                { account = "", ticket = "", switchChannel = null, port = 0, subId = "" } = {}) {
        Object.assign(this, { pack, channel, arena, leave, account, ticket, switchChannel, port, subId });
        this.screen = new Screen(pack, pack.screens.lobby);
        this.dialogs = new Dialogs(this.screen);
        this.rooms = new Map();             // by number
        this.members = new Map();           // by nickname
        this.day = { rooms: 0, rooms_allowed: 30 };
        this.pcRoom = false;                // MainFrame.pc_room: day report pc_room == 4
        this.pcPromo = false;               // MainFrame +0x420: XDR "PCRoom" promotion event
        this.roomPasswords = new Map();     // room number -> password entered/created
        this.hancoin = 0;
        this.shutdown = false;              // GameInfo +0x21c: the shutdown-law countdown is on
        this.banished = new Set();          // rooms that sent the player away
        this.complaint = new Report(this, "Channel_ComplaintSvcKorToS");
        this.items = new Set();             // codes in the inventory
        this.channelId = "";
        this.roomsReady = Promise.resolve();
        this.missions = [];
        this.missionStates = [];
        this.emblemsInfo = null;
        this.titlesInfo = null;
        this.ownProfile = null;
        this.session = newSession();
        this.shopData = null;
        this.inventoryData = null;
        this.points = 0;
        this.cubes = 0;
        this.emblems = loadPack("emblems");
        this.roomPack = loadPack("room");
        this.shopPack = loadPack("shop").then((pack) => {
            this.shopMeta = pack.goods;
            if (this.members.has(this.name)) this.drawOwn();         // with the name of the title
            return pack;
        }).catch((error) => {
            console.error(error);
            return null;
        });
        this.hide();
        this.makeRooms();
        this.makeMembers();
        this.makeChat();
        this.makeButtons();
        this.social = new Social(this);
    }

    /** What the original has hidden at first. */
    hide() {
        for (const name of [
            "ch_group_MiniChannel", "ch_speech_invite", "ch_Channel_GuildListBack",
            "ch_group_buddylist", "ch_channel_chat_guild_group", "group_buddy_popup",
            "group_context_menu", "group_buddy_command", "ch_RoomInfo", "ch_group_tstamp",
            "ch_ChannelPeakTimeBtn", "0224_tpacktopbtn", "ch_ChannelSortGameModeBtn",
            "ch_button_guildhome",
        ]) if (name in this.screen.items) this.screen.show(name, false);
        for (const name of ["ch_Channel_MemberListBack", "ch_channel_memberlist_group",
                            "ch_channel_chat_all_group", "ch_ChannelSortGameModeBtn"]) {
            this.screen.show(name);
        }
        this.screen.show("ch_ChanneSortItemBtn", false);
        this.screen.checked("ch_ChannelChangeBut", true);
        this.screen.text("ch_Channel_Name", this.arena);
        this.screen.show("ch_ChannelChangeBut", true);
    }

    // ---- The connection

    /** What the channel's messages do. */
    get handlers() {
        const { members } = this;
        const profile = ({ member, emblem, title }) => {
            if (members.has(member)) Object.assign(members.get(member), { emblem, title });
        };
        return {
            Channel_GetMemberInfoToC: (member) => {
                const previous = this.name;
                this.name = member.member;
                members.set(member.member, member);
                if (member.member === this.name) {
                    ensureSessionBaseline(this.session, member);
                }
                if (previous && previous !== member.member) {
                    members.delete(previous);
                    this.redraw();
                }
            },
            Channel_OrderTypeChangeUserIdTetrisToC: (answer) => {
                const previous = this.name, old = answer?.old || previous;
                const entry = members.get(old);
                this.social?.receiveRename(answer);
                if (Number(answer?.result ?? 0) !== 0) return;
                const member = answer?.member ?? this.name;
                members.delete(old);
                if (entry) members.set(member, { ...entry, member });
                this.name = member;
                this.redraw();
                if (members.has(this.name)) this.drawOwn();
            },
            Channel_OrderTypeGetMemberInfoTetrisToC: (info) => {
                const { profile: own, titles, emblems, missions, mission_states } = info;
                this.titlesInfo = titles ?? this.titlesInfo;
                this.emblemsInfo = emblems ?? this.emblemsInfo;
                this.ownProfile = own ?? this.ownProfile;
                this.missions = missions ?? [];
                this.missionStates = mission_states ?? [];
                this.records = own?.single_modes ?? [];
                profile(own);
                ensureSessionBaseline(this.session, this.members.get(this.name));
                this.drawOwn();
                this.shop?.refreshHeader();
            },
            Channel_OrderTypeGetDisplayMemberInfoTetrisToC: (info) => {
                if (info?.member === this.name) this.applyOwnInfo(info);
                this.social?.receiveProfile(info);
            },
            Channel_ShutdownTimeToC: () => { this.shutdown = true; },
            Channel_OrderTypeDayCntInfoTetrisToC: (day) => {
                this.applyDay(day);
            },
            Channel_GetMemberListToC: (list) => {
                for (const member of list.members) {
                    members.set(member.member, { ...members.get(member.member), ...member });
                }
                ensureSessionBaseline(this.session, members.get(this.name));
                this.redraw();
            },
            Channel_OrderTypeGetMemberListTetrisToC: ({ profiles }) => profiles.forEach(profile),
            Channel_OrderTypeChangeDisplayMemberInfoToC: (change) => {
                profile(change);
                if (change.member === this.name) {
                    if (this.emblemsInfo) this.emblemsInfo = { ...this.emblemsInfo, shown: change.emblem };
                    if (this.titlesInfo) this.titlesInfo = { ...this.titlesInfo, shown: change.title };
                    if (this.ownProfile) {
                        this.ownProfile = { ...this.ownProfile, emblem: change.emblem, title: change.title };
                    }
                    this.drawOwn();
                    this.shop?.refreshHeader();
                }
                this.social?.receiveDecoration(change);
                this.redraw();
                this.room?.drawPlates?.();
            },
            Channel_ResponseDeleteEmblemToC: ({ code, done }) =>
                this.social?.receiveDelete("emblem", { code, done }),
            Channel_ResponseDeleteAliasToC: ({ code, done }) =>
                this.social?.receiveDelete("title", { code, done }),
            Channel_InviteGameToMemberToC: (invite) => this.social?.receiveInvite(invite),
            Channel_ResponseInviteGameToC: (response) =>
                this.social?.receiveInviteResponse(response),
            Channel_OrderTypeMissionCompleteTetrisToC: ({ text }: any = {}) => {
                if (this.session) this.session.missions += 1;
                this.social?.notice(text);
            },
            Channel_AddMemberToC: (member) => {
                members.set(member.member, member);
                this.redraw();
            },
            Channel_OrderTypeAddMemberTetrisToC: ({ profile: its }) => profile(its),
            Channel_DeleteMemberToC: ({ member }) => {
                members.delete(member);
                this.redraw();
            },
            Channel_OrderTypeRefreshMemberToC: ({ member, ...record }) => {
                if (member === this.name) ensureSessionBaseline(this.session, members.get(member));
                if (members.has(member)) Object.assign(members.get(member), record);
                if (member === this.name) this.drawOwn();
                this.redraw();
            },
            Channel_GetRoomListToC: ({ room_count, rooms }) => {
                for (let room = 1; room <= room_count; room++) {
                    this.rooms.set(room, { room, state: EMPTY, options: "", players: [] });
                }
                for (const room of rooms) this.rooms.set(room.room, room);
                this.order = [...this.rooms.keys()];
                this.screen.items.ch_Channel_RoomScroll.bar.range(
                    (Math.floor((room_count - 10) / 2) + 1) * SCROLL);
                this.redraw();
                this.markRooms?.();
                this.markRooms = null;
            },
            Channel_RoomInfoToC: ({ info }) => {
                this.rooms.set(info.room, info);
                if (info.state === EMPTY) this.banished.delete(info.room);      // the next one is another room
                if (this.room?.number === info.room) this.room.drawHead();
                for (const member of members.values()) {
                    if (member.room === info.room) member.room = 0;
                }
                for (const { member } of info.players) {
                    if (members.has(member)) members.get(member).room = info.room;
                }
                this.redraw();
            },
            Chatting_HanChatStringToC: ({ chat: { member, guild, text } }) => {
                this.complaint.heard(member, text.message);
                this.hear(guild ? "guild" : "all", `${member} : ${text.message}`, CHAT_FONT);
            },
            Notice_NoticeToC: ({ text, times }) => this.social?.receiveNotice(text, times),
            Shop_ChangePointInfoToC: ({ kind, amount }) => {
                this.applyPoint(kind, amount);
            },
            Shop_GetPointInfoToC: ({ kind, amount }) => {
                this.applyPoint(kind, amount);
            },
            Shop_GetShopInfoToC: (info) => {
                this.shopData = info;
                this.shop?.onGoods(info);
            },
            Shop_GetInventoryInfoToC: (info) => {
                this.inventoryData = info;
                this.inventoryTime = performance.now();
                // 0x508a00: every _Point entry is applied by its kind.
                for (const point of info.points ?? []) this.applyPoint(point.kind, point.amount);
                this.items = new Set((info.items?.items ?? []).map(({ code }) => code));
                this.updateNicknameVisibility();
                this.shop?.onInventory(info);
                this.happy?.refresh();
            },
            Shop_ResponseCanPurchaseToC: (info) => this.shop?.onCanPurchase(info),
            Shop_ResBuyProductToC: (info) => this.shop?.onBuyResult(info),
            Shop_ResponseUseGiftToC: (info) => this.shop?.onUseGift(info),
            Shop_ResponseUseHappyCubeHammerToC: (info) => this.happy?.onHammer(info),
            Shop_ResponseReserveSurrenderToC: (info) => this.shop?.onReserveSurrender(info),
            Shop_ResponseChangeLiqidMethodToC: (info) => this.shop?.onChangeLiquid(info),
            Channel_CheckCharacterIdExistToC: (info) => this.shop?.onCheckReceiver(info),
            Channel_LevelUpRewardToC: ({ items = [], tp = 0 } = {}) => {
                const view = levelupPopupView(items, tp,
                    (code) => this.shopMeta?.items?.[code]?.name || code);
                this.dialogs.messagePopup(view.markup);
            },
            Channel_GaeaPrizeDataSvcKorToC: ({ event, name, value, _5 }: any) => {
                // 0x4414f0: 0x78/PCRoom sets only MainFrame +0x420, not MainFrame.pc_room.
                if (event === 0x78 && name === "PCRoom") this.pcPromo = true;
                if (event === 0xf8 && name === "ResponseTP" && Number(value) === 0) {
                    this.drawPoints((Number(this.points) || 0) + (Number(_5) || 0));
                }
                if (event !== HAPPY_CUBES) return;
                this.cubes = value;
                this.room?.drawPoints();
                this.screen.text("text_happycube_count", value);
                this.shop?.refreshHeader();
                this.happy?.refresh();
            },
            Channel_BanishToC: ({ reason }) => this.dialogs.say(reason).then(() => {
                if (this.room) this.room.leave();
                else this.leave();
            }),
            Channel_DetectGhostToC: ({ value }) => {
                this.channel.send("Channel_DetectGhostToS", { value: 59 - value });
            },
        };
    }

    /** Under a nickname. */
    async enter(member) {
        const { channel } = this;
        this.name = member;
        channel.on = this.handlers;
        const reply = await channel.ask("Channel_EnterChannelByUserIdToS",
            { member, ...CHANNEL, version: "7.8" }, "Channel_EnterChannelToC");
        if (reply.result) return false;
        this.channelId = reply.channel_id ?? "";
        this.channelNumber = Number(this.channelId.slice(-3)) || 1;
        this.social.channelNumber = this.channelNumber;
        this.social.state.setSelf(this.name);
        this.roomsReady = new Promise((resolve) => { this.markRooms = resolve; });
        channel.send("Channel_GetMemberListToS", CHANNEL);
        channel.send("Channel_GetRoomListToS", CHANNEL);
        channel.send("Channel_OrderTypeGetDisplayMemberInfoTetrisToS", { member, kind: 4 });
        channel.send("Item_GetItemStateToS", { member });
        channel.send("Shop_GetInventoryInfoToS", { member });
        for (const which of ["all", "guild"]) {
            this.windows[which].clear();
            this.hear(which, this.pack.texts[WARNING].trim(), NOTICE_FONT);
        }
        this.social.connect();
        return true;
    }

    /** A socket closed without the player asking: show the original notice, then sign out. */
    lost(message = CONNECTION_LOST) {
        if (this.leaving) return;
        this.leaving = true;
        this.social?.disconnect();
        this.room?.close();
        this.channel?.close();
        this.dialogs.say(this.pack.texts[message] ?? this.pack.texts[CONNECTION_LOST]).then(this.leave);
    }

    gameLost() {
        this.lost(GAME_SERVER_LOST);
    }

    /** Leaves this lobby for an arena switch; the caller opens the next one. */
    close() {
        this.social?.disconnect();
        this.screen.items.ch_MessageBox_Dlg_group?.element.remove();
        this.room?.close();
        this.channel.close();
    }

    /** A player accepts an invitation and joins its room, password and all. */
    joinInvited(room, password) {
        return this.go("Channel_GameJoinRoomToS",
            { member: this.name, room, password }, "Channel_GameJoinRoomToC");
    }

    /** Draws rooms and members again, once a frame at most. */
    redraw() {
        this.drawing ??= requestAnimationFrame(() => {
            this.drawing = null;
            if (this.order) this.drawRooms();
            this.drawMembers();
            this.drawSelected();
        });
    }

    // ---- Rooms

    makeRooms() {
        const { screen } = this, { items } = screen;
        const own = Object.keys(items).filter((name) => ROOM_ROW.test(name));
        const seats = [0, 1, 2, 3, 4, 5].flatMap((seat) => SEAT.map((name) => {
            const item = items[name], [x, y] = item.at;
            return { ...item, name: name + seat, at: [x + SEAT_WIDTH * seat, y] };
        }));
        const behind = ["ch_Channel_RoomList1_Back", "ch_Channel_RoomList1_NotOper",
                        "ch_Channel_RoomList1_Standby"];
        const parts = [...behind, ...own.filter((name) => ![...behind, ...SEAT].includes(name))];
        const row = [...parts.map((name) => items[name]), ...seats];
        row.push(row.splice(parts.indexOf("ch_Channel_RoomList1_Shadow"), 1)[0]);   // over all
        for (const name of own) screen.get(name).remove();

        const [left, top] = items.ch_Channel_RoomList1_Back.at;
        const view = document.createElement("div");
        Object.assign(view.style, { left: 0, top: 0, width: `${2 * ROW[0]}px`,
                                    height: `${4 * ROW[1]}px`, overflow: "hidden" });
        screen.get("ch_Channel_Room").prepend(view);
        this.roomRows = Array.from({ length: 10 }, () => new Screen(this.pack, row, left, top));
        for (const [index, { element }] of this.roomRows.entries()) {
            element.hidden = true;          // wait for the room list
            element.style.left = `${index % 2 * ROW[0]}px`;
            element.onclick = ({ target }) => {
                lobbyClick();
                const number = this.roomRows[index].room;
                if (target.closest("[data-name]").dataset.name.includes("_join")) this.join(number);
                else this.select(number);
            };
            element.ondblclick = ({ target }) => {
                if (!target.closest("[data-name]").dataset.name.includes("_join")) this.join(this.roomRows[index].room);
            };
            view.append(element);
        }
        const { bar } = items.ch_Channel_RoomScroll;
        bar.changed = () => this.drawRooms();
        bar.wheel(view);
    }

    drawRooms() {
        const scroll = this.screen.items.ch_Channel_RoomScroll.bar.value / SCROLL;
        const first = Math.floor(scroll) * 2;
        for (const [index, row] of this.roomRows.entries()) {
            const room = this.rooms.get(this.order[first + index]);
            row.element.hidden = !room;
            if (!room) continue;
            row.element.style.top = `${((index >> 1) - scroll % 1) * ROW[1]}px`;
            row.room = room.room;
            this.drawRoom(row, room);
        }
    }

    drawRoom(row, room) {
        const { options, playing } = room, state = stateOf(room), locked = !!room.private;
        const [mode, map, team] = options, open = state === WAITING && !playing;
        const shut = state > WAITING;
        const join = state && !playing ? "join" : "joinG";
        for (const digit of [0, 1, 2]) {
            row.tile(`ch_ChannelRoomNumber${digit}`, Math.floor(room.room / 10 ** digit) % 10);
        }
        row.text("ch_Channel_RoomList1_Text1", room.title ?? "");
        row.text("ch_Channel_RoomList1_Text2",
                 state ? `(${room.players.length}/${room.limit})` : "");
        for (let seat = 0; seat < ROOM_SIZE; seat++) {
            const player = this.members.get(room.players[seat]?.member);
            row.show(`ch_Icon_Back${seat}`, seat < room.limit);
            row.show(`ch_Icon_Male${seat}`, !!player && player.gender !== "F");
            row.show(`ch_Icon_Female${seat}`, player?.gender === "F");
        }
        row.showOnly(Object.values(MODE_ICONS), state && MODE_ICONS[mode]);
        row.show("ch_Icon_Map", !!state && !"RS".includes(mode) && map !== "0");
        row.show("ch_Icon_NoMap", !!state && !"RS".includes(mode) && map === "0");
        row.show("ch_Icon_Multi", !!state && mode !== "S" && team === "1");
        row.show("ch_Icon_Single", !!state && mode !== "S" && team !== "1");
        row.show("ch_Icon_Superroom", options[5] === "Y");
        row.show("ch_Icon_point", !!state);
        row.tile("ch_Icon_point", Math.max("NQHDF".indexOf(options[6]), 0));
        row.show("ch_Icon_Waiting", state >= WAITING && !playing);
        row.show("ch_Icon_Gaming", state >= WAITING && !!playing);
        row.show("ch_Channel_RoomList1_Back", !state || open);
        row.show("ch_Channel_RoomList1_Standby", state === WAITING && !!playing);
        row.show("ch_Channel_RoomList1_NotOper", shut);
        row.show("ch_Channel_RoomList1_Shadow", shut);
        row.showOnly(JOIN, !shut && `ch_Channel_RoomList1_${join}But${locked ? "Lock" : ""}`);
        row.show("ch_SelectedRoom", room.room === this.selected);
        row.tile("ch_SelectedRoom", Number(state === FRIENDS));
    }

    /** By number at first; the buttons over the list sort it. */
    sortRooms(key) {
        this.order?.sort((one, other) =>
            key(this.rooms.get(one)) - key(this.rooms.get(other)) || one - other);
        this.redraw();
    }

    select(number) {
        this.selected = this.rooms.get(number)?.state ? number : null;
        this.redraw();
    }

    /** The panel with the players of the room that was clicked. */
    drawSelected() {
        const { screen } = this, room = this.rooms.get(this.selected);
        if (room && !room.state) this.selected = null;
        const shown = !!room?.state;
        screen.show("ch_RoomInfo", shown);
        this.showTab();
        this.social?.drawFriends();
        if (!shown) return;
        screen.text("ch_RoomInfo_Number", room.room);
        screen.text("ch_RoomInfo_Title", room.title);
        for (let seat = 0; seat < ROOM_SIZE; seat++) {
            const player = this.members.get(room.players[seat]?.member);
            const { window } = screen.items[`ch_RoomInfo_Player${seat}`];
            window.clear();
            screen.show(`ch_RoomInfo_Icon${seat}`, !!player);
            screen.text(`ch_RoomInfo_Level${seat}`,
                player ? `${player.grade_name ?? ""}/${player.rating ?? 0}` : "");
            screen.text(`ch_RoomInfo_Record${seat}`, "");
            if (!player) continue;
            const { member, gender, grade, plays, wins, losses } = player;
            window.add(`${roomNickname(member)}(${gender === "F" ? "여" : "남"})`);
            screen.tile(`ch_RoomInfo_Icon${seat}`, grade);
            screen.text(`ch_RoomInfo_Record${seat}`, `${plays}전 ${wins}승 ${losses}패 ${
                plays && Math.floor(100 * wins / plays)}%`);
        }
        const mode = room.options[0], maps = this.pack.maps[mode];
        const place = Number(room.options.slice(7, 10));
        const map = maps?.[place - randomPlaces(mode)];
        const special = RANDOM_NAMES[mode] ?? RANDOM_NAMES.R;
        screen.text("ch_RoomInfo_MapName", map?.name ?? this.pack.texts[special[place]]);
        screen.text("ch_RoomInfo_Speed", Number(room.options.slice(10)) + 1);
        screen.show("ch_RoomInfo_MapIcon", !map);
        screen.tile("ch_RoomInfo_MapIcon", place || !"YN".includes(room.options[0]) ? 1 : 0);
        this.drawMap(map);
    }

    /** The lower 14 rows of a map, block by block. */
    drawMap(map) {
        if (map === this.shownMap) return;
        this.shownMap = map;
        this.blocks?.remove();
        if (!map) return;
        const { items } = this.screen, block = items.ch_RoomInfo_MapBlock, [size] = block.size;
        const blocks = map.cells.slice(60).flatMap((cell, index) => cell ? [{
            ...block, hidden: false, name: `block${index}`, split: [69, 1, cell],
            at: [922 + size * (index % 10), 317 + size * Math.floor(index / 10)],
        }] : []);
        const screen = new Screen(this.pack, blocks, ...items.ch_RoomInfo.at);
        this.blocks = screen.element;
        this.blocks.className = "map-blocks";
        items.ch_RoomInfo.element.append(this.blocks);
    }

    ownedRoomCodes() {
        const codes = new Set<any>(this.items ?? []);
        const inventory = this.inventoryData ?? {};
        for (const shelf of [inventory.items?.items, inventory.emblems?.items,
                             inventory.titles?.items]) {
            for (const item of shelf ?? []) if (item?.code) codes.add(item.code);
        }
        const club = inventory.membership?.club?.code;
        if (club) codes.add(club);
        return codes;
    }

    /** Stores a day report (Channel_OrderTypeDayCntInfo or a game report, FUN_0045ad70). */
    applyDay(day, { fromGame = false, room = null } = {}) {
        if (!day) return;
        this.day = day;
        const previous = !!this.pcRoom;
        const current = pcRoomActive(day);
        this.pcRoom = current;
        if (current !== previous) {
            const text = this.pack.texts[current ? 172 : 171];
            if (text) {
                if (!fromGame) this.hear("all", text.trim(), NOTICE_FONT);
                const where = room ?? this.room;
                if (where && where.modeLetter !== "Z") where.tell(text.trim(), 8);
            }
        }
        if ("0224_tpacktopbtn" in this.screen.items) {
            this.screen.show("0224_tpacktopbtn", current);
        }
        const where = room ?? this.room;
        if (where?.isHost && where.rules?.[5]) {
            const kind = where.rules[5];
            const lost = kind === "P" ? !day.plus
                : kind === "S" ? !day.super : false;
            if (lost && !where.leaving) {
                where.leaving = true;          // GameInfo +0x28: leave after this game
                where.drawButtons?.();
            }
        }
        where?.syncRoomOption?.();
        where?.drawPcRoom?.();
        where?.drawPoints?.();
    }

    /** One lobby-to-room transition at a time, from its first dialog until the room is entered. */
    async transition(action) {
        if (this.going || this.room) return;
        this.going = true;
        try { return await action(); }
        finally { this.going = false; }
    }

    async create(room = ANY_ROOM) {
        return this.transition(async () => {
            if (!roomCreationAllowed({ day: this.day, pcRoom: this.pcRoom,
                                       owned: this.ownedRoomCodes() })) {
                const choice = await this.dialogs.roomItem();
                if (!choice || choice === "close") return;
                if (choice === "shop") return this.openShop("shop");
                return this.openPurchase(choice);
            }
            const passwordItem = this.items?.has?.("T10008") || this.items?.has?.("T10006");
            const wanted = await this.dialogs.newRoom({
                ...this.day, passwordItem, pcRoom: this.pcRoom, buyPassword: () => this.openPurchase("PF0HT10008"),
            });
            if (!wanted) return;
            await this.requestRoom(room === ANY_ROOM ? "Channel_AutoEnterRoomToS" : "Channel_CreateRoomToS",
                { ...wanted, ...CHANNEL, member: this.name, room }, "Channel_CreateRoomToC");
        });
    }

    async join(number) {
        const room = this.rooms.get(number), state = stateOf(room);
        if (!state) return this.create(number);
        return this.transition(async () => {
            if (state === FRIENDS) return;
            if (!PLAYABLE.includes(room.options[0])) return this.dialogs.say(this.pack.texts[NOT_IN]);
            if (this.banished.has(number)) return this.dialogs.say(this.pack.texts[BANISHED]);
            const password = room.private ? await this.dialogs.password() : "";
            if (password === null) return;
            await this.requestRoom("Channel_GameJoinRoomToS",
                { member: this.name, room: number, password }, "Channel_GameJoinRoomToC");
        });
    }

    /** The first room that waits and is of the kinds in the options. */
    quickJoin() {
        if (this.going || this.room) return;
        const chosen = quickJoin();
        const room = [...this.rooms.values()].find((room) => {
            const [mode, map, team] = room.options, which = chosen[mode];
            return PLAYABLE.includes(mode) && stateOf(room) === WAITING && !room.private
                && !this.banished.has(room.room)
                && which.on && !room.playing
                && ("SH".includes(mode) || which[team === "1" ? "team" : "single"])
                && ("SHR".includes(mode) || which[map === "1" ? "map" : "plain"]);
        });
        if (room) this.join(room.room);
        else this.dialogs.say(NO_ROOM);
    }

    async go(name, values, answer) {
        return this.transition(() => this.requestRoom(name, values, answer));
    }

    /** Sends a room request and enters the answered room, or Single Mode. */
    async requestRoom(name, values, answer) {
        const reply = await this.channel.ask(name, values, answer);
        if (reply.result) {
            await this.dialogs.say(reply.error || this.pack.texts[NOT_IN]);
            return;
        }
        if (!reply.room) {
            await this.enterRoom(new Single(await loadPack("single"), this), reply);
            return;
        }
        const { room, title, options, limit } = { ...values, ...reply };
        this.roomPasswords.set(reply.room, values.password ?? "");
        if (title) this.rooms.set(room, { ...this.rooms.get(room), room, title, options, limit });
        const pack = await this.roomPack;
        const layout = { R: "race", S: "survival", H: "painting" }[options?.[0]];
        await this.enterRoom(new Room(pack, this, pack.screens[layout] ?? pack.screens.room,
                                      undefined, options), reply);
    }

    async enterRoom(room, reply) {
        if (this.room && this.room !== room) return;
        this.room = room;
        room.recordBefore = sessionBaseline(this.members.get(this.name));
        if (!await room.enter(reply) || this.room !== room) return;
        this.screen.element.hidden = true;
        this.screen.element.inert = true;
        this.screen.element.after(room.screen.element);
    }

    /** Single Mode is a room of its own, with the number 0. */
    playAlone() {
        return this.transition(async () => {
            const values = { member: this.name, options: SINGLE, ...CHANNEL };
            this.channel.send("Room_OrderTypeAutoEnterSingleModeRoomTetrisToS", values);
            await this.requestRoom("Channel_CreateRoomToS", { ...values, options: "", limit: 1 },
                                   "Channel_CreateRoomToC");
        });
    }

    openPcBang() {
        window.open("http://tetris.hangame.com/event/pcbang.nhn", "_blank", "noopener");
    }

    /** The PC-room status line shown whenever the lobby becomes active (FUN_004f6a80). */
    showPcRoomLobbyNotice() {
        const text = this.pcRoom ? this.pack.texts[173] : "";
        if (text) this.hear("all", text.trim(), 0);
    }

    /** The player has left the room; a stale room's late close must not reveal the lobby. */
    leftRoom(room = null) {
        if (this.room && room !== this.room) return;
        const { achieved = [], recordBefore } = this.room ?? {};
        this.room = null;
        this.screen.element.hidden = false;
        this.screen.element.inert = false;
        this.social?.leftRoom();
        this.social?.showAchieved(achieved);
        this.windows.all.clear();
        const played = recordBefore
            && roomRecordLine(this.pack.texts[ROOM_RECORD].trim(), recordBefore, this.members.get(this.name));
        if (played) for (const which of ["all", "guild"]) this.hear(which, played, RESULT_FONT);
        this.showPcRoomLobbyNotice();
        this.lobbyMusic();
    }

    // ---- Players

    makeMembers() {
        const { screen } = this, { items } = screen;
        const row = MEMBER_ROW.map((name) => items[name]);
        const [left, top] = row[0].at;
        const group = screen.get("ch_channel_memberlist_group");
        this.memberRows = Array.from({ length: 16 }, (_, index) => {
            const one = new Screen(this.pack, row, left, top);
            const [x, y] = items.ch_channel_memberlist_group.at;
            one.element.style.left = `${left - x}px`;
            one.element.style.top = `${top - y + 20 * index}px`;
            group.append(one.element);
            return one;
        });
        for (const name of MEMBER_ROW) screen.get(name).remove();
        const bars = ["ch_memberlist_scroll", "ch_memberlist_large_scroll"];
        for (const name of bars) {
            items[name].bar.changed = () => this.drawMembers();
            for (const { element } of this.memberRows) items[name].bar.wheel(element);
        }
        for (const [button, key] of Object.entries(MEMBER_KEYS)) {
            screen.click(button, () => {
                this.memberKey = key;
                this.backwards = this.lastKey === key && !this.backwards;
                this.lastKey = key;
                this.redraw();
            });
        }
        screen.radio(TABS, () => {
            lobbyClick();
            this.selected = this.memberKey = this.lastKey = null;
            this.redraw();
        });
        screen.check(TABS, TABS[0]);
    }

    showTab() {
        const { screen } = this, info = !!this.selected;
        const tab = TABS.findIndex((name) => screen.checked(name));
        screen.show("ch_Channel_MemberListBack", tab === 0 && !info);
        screen.show("ch_Channel_GuildListBack", tab === 1 && !info);
        screen.show("ch_channel_memberlist_group", tab < 2 && !info);
        screen.show("ch_group_buddylist", tab === 2 && !info);
        screen.show("ch_channel_chat_all_group", tab !== 1 && !info);
        screen.show("ch_channel_chat_guild_group", tab === 1 && !info);
    }

    drawMembers() {
        const { screen, chatHidden } = this;
        const guild = screen.checked(TABS[1]) && this.members.get(this.name)?.guild;
        let shown = [...this.members.values()];
        if (screen.checked(TABS[1])) shown = shown.filter((one) => guild && one.guild === guild);
        if (this.memberKey) {
            const key = this.memberKey, sign = this.backwards ? -1 : 1;
            shown.sort((one: any, other: any) => sign * (key(one) < key(other) ? -1 : key(one) > key(other) ? 1 : 0));
        }
        const rows = chatHidden ? 16 : 10;
        const [bar, other] = chatHidden ? ["ch_memberlist_large_scroll", "ch_memberlist_scroll"]
            : ["ch_memberlist_scroll", "ch_memberlist_large_scroll"];
        screen.show(bar, shown.length > rows);
        screen.show(other, false);
        screen.items[bar].bar.range(shown.length - rows);
        const first = Math.floor(screen.items[bar].bar.value);
        for (const [index, row] of this.memberRows.entries()) {
            const member = index < rows && shown[first + index];
            row.element.hidden = !member;
            if (!member) continue;
            row.element.dataset.member = member.member;
            row.tile("ch_memberlist_icon", member.grade);
            row.text("ch_memberlist_id", member.member);
            row.text("ch_memberlist_sex", member.gender === "F" ? "여" : "남");
            row.text("ch_memberlist_rating", member.grade_name);
            row.text("ch_memberlist_roomnum",
                     !member.room ? "대기실" : member.room > this.rooms.size ? "싱글" : member.room);
        }
        this.social?.drawFriends();
    }

    /** The panel with the player's own record. */
    drawOwn() {
        const { screen } = this, own = this.members.get(this.name);
        if (!own) return;
        ensureSessionBaseline(this.session, own);
        const { grade, rating } = own, last = grade === GRADES.length - 1;
        const [, least] = GRADES[grade], [next, needed] = GRADES[grade + 1] ?? [];
        screen.text("ch_CMyInfo_alias", this.titleOf(own));
        screen.text("ch_CMyInfo_Name", own.member);
        screen.text("ch_CMyinfo_Rating", own.grade_name);
        screen.text("ch_CMyInfo_Level", rating);
        screen.show("ch_CMyinfo_remain_level_God", last);
        for (const part of ["txt", "rating", "level_txt"]) {
            screen.show(`ch_CMyinfo_remain_${part}`, !last);
        }
        screen.tile("ch_CMyInfo_miniemblem", last ? grade : grade + 1);
        if (!last) {
            screen.text("ch_CMyinfo_remain_level_txt", next);
            screen.text("ch_CMyinfo_remain_rating", needed - rating);
        }
        const part = last ? 1 : (rating - least) / (needed - least);
        screen.get("level_gage").style.width = `${Math.trunc(119 * part)}px`;
        this.drawEmblem(screen.get("group_myinfo_emblem"), own, "xl");
    }

    /** A point balance update of any kind (0x508890). */
    applyPoint(kind, amount) {
        const value = Number(amount) || 0;
        if (kind === "HANCOIN") {
            this.hancoin = value;
            if (this.shop?.state?.open) this.shop.refreshAll?.();
            else this.shop?.refreshHeader?.();
            return;
        }
        if (kind && kind !== "TP") return;
        this.drawPoints(value);
        this.shop?.onPoints?.(value);
    }

    drawPoints(amount) {
        this.points = amount;
        this.room?.drawPoints();
        this.screen.text("ch_CMyInfo_TP", `${formatNumber(amount)} TP`);
        this.social?.updateProfilePoints();
        this.shop?.refreshHeader();
    }

    // ---- The shop, My Items, Happy Cubes, profiles and the nickname

    async openShop(mode = "shop", target = {}) {
        const pack = await this.shopPack;
        if (!pack) return;
        this.shop ??= new Shop(pack, this);
        this.shop.open(mode, target);
        return this.shop;
    }

    /** The window where one thing is bought, over the lobby or the room (0x4ee7f0). */
    async openPurchase(group) {
        const pack = await this.shopPack;
        if (!pack) return;
        this.shop ??= new Shop(pack, this);
        return this.shop.buyPopup(group);
    }

    async openHappyCube() {
        // 0x4ee860: k23e 01D0A is the practice arena, where Happy Cubes cannot be used.
        if (this.subId === "01D0A") {
            this.dialogs.say("연습경기장에서는 해피큐브를 사용하실 수 없습니다. 다른 경기장에서 사용해주세요!");
            return;
        }
        const pack = await this.shopPack;
        if (!pack) return;
        this.happy ??= new HappyCubeDialog(pack, this);
        this.happy.open();
        return this.happy;
    }

    openProfile(tab = "basic", member = null) {
        const names = { basic: "basic", mission: "mission", missions: "mission",
                        emblem: "emblem", emblems: "emblem", called: "called",
                        title: "called", titles: "called" };
        this.social?.openProfile(member || this.name, names[tab] ?? tab);
    }

    openNicknameChange() {
        if (!nicknameChangeAvailable(this.inventoryData ?? {}, Date.now())) {
            this.dialogs.say("닉네임 바꾸기 아이템이 없습니다.");
            return;
        }
        this.social?.openNickname();
    }

    /** The player's own profile, emblems, titles and missions from a display message. */
    applyOwnInfo(info) {
        if (!info) return;
        if (info.profile) this.ownProfile = { ...this.ownProfile, ...info.profile };
        if (info.emblems) this.emblemsInfo = info.emblems;
        if (info.titles) this.titlesInfo = info.titles;
        if (info.missions) this.missions = info.missions;
        if (info.mission_states) this.missionStates = info.mission_states;
        ensureSessionBaseline(this.session, this.members.get(this.name));
        this.shop?.refreshHeader();
    }

    updateNicknameVisibility() {
        const available = nicknameChangeAvailable(this.inventoryData ?? {}, Date.now());
        if ("ch_MainFrame_NickChange" in this.screen.items) {
            this.screen.show("ch_MainFrame_NickChange", available);
        }
        this.shop?.refreshHeader();
    }

    /** The help pages of the top bar: TP and Happy Cubes. */
    showHelp(topic) {
        const { screen } = this;
        if (!("ch_popup" in screen.items)) return;
        const popup = screen.get("ch_popup");
        popup.hidden = false;
        popup.classList.add("modal");
        popup.style.zIndex = 2000;
        screen.show("group_season2help", true);
        screen.show("image_TP_back", topic === "TP");
        screen.show("image_happycube_back", topic === "HappyCube");
        screen.show("button_season2help_close", true);
    }

    hideHelp() {
        const { screen } = this;
        if (!("ch_popup" in screen.items)) return;
        const popup = screen.get("ch_popup");
        popup.hidden = true;
        popup.classList.remove("modal");
        screen.show("group_season2help", false);
    }

    /** Only who has no title gets brackets. */
    titleOf(member) {
        return cleanDecorationName(this.shopMeta?.items?.[member?.title]?.name) || "[호칭없음]";
    }

    /** In one of the sizes xl, l, s and xs. */
    async drawEmblem(holder: any, { emblem = "T20000", grade }: any, size: string) {
        const { icons, files, address } = await this.emblems;
        const name = `tet4/tet4channel/images/icon/emblem/${icons[emblem]}_${size}.png`;
        const across = emblem === "T20000" ? 26 : 1, [, , width, height] = files[name] as number[];
        const w = Number(width), g = Number(grade);
        const picture = document.createElement("div");
        Object.assign(picture.style, {
            width: `${w / across}px`, height: `${height}px`, left: 0, top: 0,
            backgroundImage: `url(${address(name)})`,
            backgroundPosition: `${-w / across * g * (across > 1 ? 1 : 0)}px 0`,
        });
        holder.replaceChildren(picture);
    }

    // ---- Chat

    makeChat() {
        const { screen } = this, { items } = screen;
        this.windows = { all: items.ch_channel_chat_all_texwnd.window,
                         guild: items.ch_channel_chat_guild_texwnd.window };
        for (const which of ["all", "guild"]) {
            const edit = screen.get(`ch_channel_chat_${which}_edit`);
            edit.value = "";
            edit.onkeydown = ({ key, isComposing }) => {
                if (key === "Enter" && !isComposing) this.say(which, edit);
            };
        }
        const buttons = { ch_channel_chat_hide: true, ch_channel_guildchat_hide: true,
                          ch_channel_chat_show: false, ch_channel_guildchat_show: false };
        for (const [button, hidden] of Object.entries(buttons)) {
            screen.click(button, () => { lobbyClick(); this.hideChat(hidden); });
        }
        this.hideChat(false);
    }

    hideChat(hidden) {
        const { screen } = this;
        this.chatHidden = hidden;
        for (const [which, back, prefix] of [["all", "back1", "chat"], ["guild", "back2", "guildchat"]]) {
            screen.show(`ch_channel_chat_${back}`, !hidden);
            screen.show(`ch_channel_chat_${which}_texwnd`, !hidden);
            screen.show(`ch_channel_${prefix}_hide`, !hidden);
            screen.show(`ch_channel_${prefix}_show`, hidden);
        }
        this.redraw();
    }

    say(which, edit) {
        const message = edit.value.trim(), now = performance.now();
        if (!message || now - this.spoke < SPEECH_PAUSE) return;
        this.spoke = now;
        if (which === "all" && this.social?.chatCommand(message, edit)) return;
        edit.value = "";
        const guild = which === "guild" ? this.members.get(this.name)?.guild ?? "" : "";
        if (which === "guild" && !guild) return;
        this.channel.send("Chatting_HanChatStringToS", { chat: {
            _0: 1, member: this.name, guild, _4: MEMBER,           // 0x6091cad0 drops a line without the role
            text: { message: cut(message, 60), _1: 9, _2: 1, _4: "굴림" },
        } });
    }

    hear(which, line, font) {
        this.windows[which].add(line, font);
    }

    // ---- The rest

    lobbyMusic() {
        this.screen.show("ch_MainFrame_SoundOnBut", options.lobbyMusic);
        this.screen.show("ch_MainFrame_SoundOffBut", !options.lobbyMusic);
        playMusic(options.lobbyMusic ? "te_bg_title_01_tetris2008_ar" : undefined);
    }

    makeButtons() {
        const { screen, dialogs } = this;
        this.lobbyMusic();
        for (const name of ["ch_MainFrame_SoundOnBut", "ch_MainFrame_SoundOffBut"]) {
            screen.click(name, () => {
                choose({ lobbyMusic: !options.lobbyMusic });
                this.lobbyMusic();
                // ui::onLUp_4f51f0 is silent when turning off; 4f5240 clicks when turning on.
                if (options.lobbyMusic) lobbyClick();
            });
        }
        setLanguage();
        addEventListener("keydown", this.hotkeys = (event) => {
            if (event.key === "F2") { event.preventDefault(); this.openSettings(); }
        });
        let turn = 0;
        screen.click("ch_ChannelSortRoomNumberBtn", () => { lobbyClick(); this.sortRooms(() => 0); });
        screen.click("ch_ChannelSortEmptyRoomBtn", () => { lobbyClick(); this.sortRooms(
            (room) => Number(!(room.state === WAITING && room.players.length < ROOM_SIZE))); });
        screen.click("ch_ChannelSortGameModeBtn", () => {
            lobbyClick();
            const first = turn++ % 4;
            this.sortRooms(({ options }) => !options ? 4 : options[0] === "H" ? 0
                : ("NYRS".indexOf(options[0]) - first + 4) % 4);
        });
        screen.click("ch_ChannelCreateRoomBut", () => { lobbyClick(); this.create(); });
        screen.click("ch_ChannelSingleMode", () => { lobbyClick(); this.playAlone(); });
        screen.click("ch_ChannelDiretConnetBut", () => { lobbyClick(); this.quickJoin(); });
        screen.click("ch_ChannelOption", () => {
            lobbyClick();
            dialogs.quickJoinOptions((text) => this.hear("all", text, CHAT_FONT));
        });
        screen.click("ch_RoomInfo_Exit", () => { lobbyClick(); this.select(null); });
        screen.click("ch_Button_Enter", () => { lobbyClick(); this.join(this.selected); });
        screen.click("ch_Channel_Shop", () => this.openShop("shop"));
        screen.click("ch_channel_myItem_but", () => this.openShop("items"));
        screen.click("button_happycube", () => this.openHappyCube());
        screen.click("ch_MainFrame_HappyCube", () => this.showHelp("HappyCube"));
        screen.click("ch_MainFrame_TP", () => this.showHelp("TP"));
        if ("0224_tpacktopbtn" in screen.items) {
            screen.click("0224_tpacktopbtn", () => { lobbyClick(); this.openPcBang(); });
        }
        screen.click("ch_MainFrame_NickChange", () => this.openNicknameChange());
        screen.click("button_season2help_close", () => this.hideHelp());
        this.updateNicknameVisibility();
        for (const button of ["ch_ChannelExitBut", "ch_MainFrame_ExitBut"]) {
            screen.click(button, () => { gooutClick(); this.exitChannel(); });
        }
        screen.click("ch_MainFrame_FullBut", () => { lobbyClick(); document.documentElement.requestFullscreen(); });
        screen.click("ch_MainFrame_WindowBut", () => { lobbyClick(); document.exitFullscreen(); });
        screen.click("ch_MainFrame_MiniBut", () => lobbyClick());
        screen.click("ch_MainFrame_AccuseBut", () => { lobbyClick(); this.complaint.open(this.channel); });
        document.addEventListener("fullscreenchange", () => {
            const full = !!document.fullscreenElement;
            screen.show("ch_MainFrame_FullBut", !full);
            screen.show("ch_MainFrame_WindowBut", full);
        });
    }

    /** CDlgChannelExit: the session's results over the lobby, or straight out in the practice arena. */
    async exitChannel() {
        const own = this.members.get(this.name);
        if (this.subId === "01D0A" || !own) return this.leave();
        ensureSessionBaseline(this.session, own);
        const view = exitSessionView(this.session, own, GRADES);
        const { screen } = this;
        screen.show("group_goothergame", false);
        screen.show("group_mygameinfo_event", false);
        screen.show("group_mygameinfo", true);
        screen.show("group_mygameinfo_banner", true);
        screen.show("image_mygameinfo_banner", true);
        screen.text("text_mygameinfo_alias", own.member || this.name);
        screen.text("text_mygameinfo_TP", view.tp);
        screen.show("text_mygameinfo_plusrating", view.plusRating);
        screen.show("text_mygameinfo_minusrating", !view.plusRating);
        screen.text(view.plusRating ? "text_mygameinfo_plusrating" : "text_mygameinfo_minusrating",
                    view.ratingText);
        screen.text("text_mygameinfo_record", view.record);
        screen.text("text_mygameinfo_winpercent", view.winPercent);
        screen.text("text_mygameinfo_mission", view.missions);
        screen.text("text_mygameinfo_happycube", view.cubes);
        screen.tile("medal_mylevelinfo", view.medal);
        screen.get("progressive_mylevelinfo").style.width = `${view.gauge}px`;
        for (const name of ["text_mygameinfo_remain_txt", "text_mygameinfo_remain_level",
                            "text_mygameinfo_remain_rating"]) {
            screen.show(name, !view.last);
        }
        screen.show("text_mygameinfo_remain_God", view.last);
        if (!view.last) {
            screen.text("text_mygameinfo_remain_level", view.next);
            screen.text("text_mygameinfo_remain_rating", view.remaining);
        }
        const choice = await this.dialogs.open("ch_exitpopup", {
            button_mygameinfo_moregame: () => "stay",
            button_mygameinfo_close: () => "leave",
        });
        if (choice === "leave") this.leave();
    }

    /** Opens the shared settings window; the original has it on its 옵션 buttons. */
    openSettings(room = null) {
        room?.keys.releaseAll();
        openSettings(() => {
            setVolumes();
            room?.syncOptions();
            room?.drawPiece();
            setLanguage();
            relabel(document.querySelector("#game"));
            this.social?.relabel();
            if (this.shop?.state.open) this.shop.refreshAll();
            if (room?.tips) room.tips.show(room.tips.shown);
        });
    }

    /** What an operator says. */
    announce(text) {
        this.hear("all", text, NOTICE_FONT);
    }
}

// ---- What the drawing goes by


const SINGLE = "N000S";                     // the options of the room of Single Mode
const SCROLL = 5;                           // steps of the bar for a row of rooms
const ROW = [332, 98];                      // the size of a room in the list
const ROOM_ROW = /^ch_(Channel_RoomList1_|Icon_|ChannelRoomNumber|SelectedRoom)/;
const SEAT = ["ch_Icon_Back", "ch_Icon_Male", "ch_Icon_Female"], SEAT_WIDTH = 11;
const JOIN = ["join", "joinG"].flatMap((kind) => ["But", "ButLock"].map(
    (button) => `ch_Channel_RoomList1_${kind}${button}`));
const MODE_ICONS = { Y: "ch_Icon_Item", N: "ch_Icon_NoItem", R: "ch_Icon_Race",
                     S: "ch_Icon_Survival", H: "ch_Icon_Shadow" };
const MEMBER_ROW = ["ch_channel_memberlist", "ch_memberlist_icon", "group_memberlist_id",
                    "group_memberlist_location", "ch_memberlist_roomnum", "ch_memberlist_sex",
                    "ch_memberlist_rating"];
const MEMBER_KEYS = {
    btn_memberlist_nick: ({ member }) => member, btn_guildlist_nick: ({ member }) => member,
    btn_memberlist_roomno: ({ room }) => room, btn_guildlist_roomno: ({ room }) => room,
    btn_memberlist_gender: ({ gender }) => gender, btn_guildlist_gender: ({ gender }) => gender,
    btn_memberlist_rating: ({ rating }) => rating, btn_guildlist_rating: ({ rating }) => rating,
};
const [CHAT_FONT, NOTICE_FONT, RESULT_FONT] = [2, 1, 2];     // of the chat's window (0x4af040)
const HAPPY_CUBES = 0xDA, NOT_IN = 10139;
const stateOf = ({ state, options }) => state && options[6] === "F" ? FRIENDS : state;

const setLanguage = () => {
    const lang = options.english ? "en" : "ko";
    document.querySelector("#game").lang = lang;
    document.documentElement.lang = lang;
    document.title = options.english ? "Tetris" : "테트리스";
};

/** As much of a text as fits into so many bytes. */
function cut(text, bytes) {
    while (encode(text).length > bytes) text = text.slice(0, -1);
    return text;
}
