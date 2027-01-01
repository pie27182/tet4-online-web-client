// The lobby's social side: friends and their requests, whispers, the profile window (내정보),
// invitations and their 15 seconds, the nickname change and the menus on a player's name.
// The screen, the messages and the account port are all wired here; the rules without a screen
// are in social-logic.js.

import { pack, unpack } from "./codec.ts";
import { GRADES } from "./grades.ts";
import { relabel, t, write } from "./language.ts";
import { Screen } from "./screen.ts";
import { ask } from "./net.ts";
import { cleanDecorationName, itemName } from "./shop-logic.ts";
import { gameroomChange, lobbyClick, play as sound, waitingClick } from "./sound.ts";
import {
    CHAT_HELP, INVITE_TICK, WHISPER_ALL, WHISPER_FRIENDS, WHISPER_NONE,
    WHISPER_USAGE, FriendsState, decorationMission, decorationView, filterDecorations,
    formatFriendCancel, formatFriendReject, formatFriendRemove, formatFriendRequest,
    formatFriendRequestTitle, formatInviteTitle, formatMoveToFriend, friendPlace, gradeForRating,
    inviteAnswer, inviteCandidates, inviteRoomDetails, inviteState, missionView, parseServerLine,
    profileView, sortInviteRows, splitLines, titleText,
} from "./social-logic.ts";

const MODALS = [
    "ch_group_MemberInfo", "ch_nickname", "ch_group_buddy_dlg", "group_buddy_popup",
    "group_context_menu", "ch_inviateuserlist_dlg_group", "ch_inviatewait_dlg_group",
    "ch_inviateresponse_dlg_group", "ch_MessageBox_Dlg_group", "ch_roomexitpopup",
];
const INVITE_BANNERS = ["ch_Minichannel_notice_ex", "ch_Minichannel_notice_free",
    "ch_Minichannel_notice_beginner", "ch_Minichannel_notice_ama",
    "ch_Minichannel_notice_pro", "ch_Minichannel_notice_top"];
const STADIUM_ROWS = [
    ["ch_MiniChannel_stadium_ama_But1", "ch_MiniChannel_stadium_Text1"],
    ["ch_MiniChannel_stadium_ama_But2", "ch_MiniChannel_stadium_Text2"],
    ["ch_MiniChannel_stadium_ama_But3", "ch_MiniChannel_stadium_Text3"],
    ["ch_MiniChannel_stadium_ama_But4", "ch_MiniChannel_stadium_Text4"],
    ["ch_MiniChannel_stadium_ama_But5", "ch_MiniChannel_stadium_Text5"],
    ["ch_MiniChannel_stadium_pro_But1", "ch_MiniChannel_stadium_Text6"],
    ["ch_MiniChannel_stadium_pro_But2", "ch_MiniChannel_stadium_Text7"],
    ["ch_MiniChannel_stadium_pro_But3", "ch_MiniChannel_stadium_Text8"],
    ["ch_MiniChannel_stadium_top_But1", "ch_MiniChannel_stadium_Text9"],
    ["ch_MiniChannel_stadium_top_But2", "ch_MiniChannel_stadium_Text10"],
    ["ch_MiniChannel_stadium_top_But3", "ch_MiniChannel_stadium_Text11"],
    ["ch_MiniChannel_stadium_top_But4", "ch_MiniChannel_stadium_Text12"],
    ["ch_MiniChannel_stadium_free_But1", "ch_MiniChannel_stadium_Text13"],
    ["ch_MiniChannel_stadium_free_But2", "ch_MiniChannel_stadium_Text14"],
    ["ch_MiniChannel_stadium_free_But3", "ch_MiniChannel_stadium_Text15"],
];
// The fan build's tet4hgc.hsp has only this one arena entry, and the client's own arena loop
// is limited to the first row.  Its notice is still chosen by the row's index (0 = beginner).
const ARENA_GROUPS = [
    { code: "0015A", min: 0, max: 0, name: "자유서버1" },
];
const ARENA_VISIBLE_STADIUMS = 11;
const ARENA_VISIBLE_CHANNELS = 7;
const CONTEXT = ["ch_buddy_context_menu0", "ch_buddy_context_menu1", "ch_buddy_context_menu2",
                 "ch_buddy_context_menu3", "ch_buddy_context_menu4", "ch_buddy_context_menu5",
                 "ch_buddy_context_menu6"];
const PROFILE_TABS = { radio_basic: "basic", radio_mission: "mission",
                       radio_emblem: "emblem", radio_called: "called" };
const PROFILE_GROUPS = { basic: "group_basicinfo", mission: "group_mission",
                         emblem: "group_emblem", called: "group_called" };
const PROFILE_RADIOS = Object.keys(PROFILE_TABS);
const BUDDY_TABS = ["ch_channel_buddy_online", "ch_channel_buddy_offline", "ch_channel_buddy_black"];
const BUDDY_ROW = ["ch_buddy_listitem", "ch_buddy_icon", "ch_buddy_id", "ch_buddy_location",
                   "ch_buddy_sex", "ch_buddy_rating"];
const BUDDY_COLUMNS = { btn_buddy_nickname: "nickname", btn_buddy_roomno: "roomno",
                        btn_buddy_gender: "gender", btn_buddy_rating: "rating" };
const INVITE_SORTS = { btn_inviteuserlist_id: "id", btn_inviteuserlist_gender: "gender",
                       btn_inviteuserlist_level: "level", btn_inviteuserlist_rating: "rating",
                       btn_inviteuserlist_matchcount: "matchcount" };
const STORAGE_KEY = "tet4.social";
const FRIENDS_PORT = 10455;
const DIRECTORY_PORT = 15000;
const RECONNECT = 5000;
const NOTICE_TICK = 16;                     // the operator's notice moves a pixel a frame

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

export class Social {
    [key: string]: any;
    constructor(lobby) {
        this.lobby = lobby;
        this.screen = lobby.screen;
        this.pack = lobby.pack;
        this.depth = 100;
        this.profiles = new Map();
        this.profile = null;                // { member, tab, selectedEmblem, selectedTitle }
        this.contextTarget = null;
        this.selectedFriend = null;
        this.requestDialog = null;
        this.requestQueue = [];
        this.waitingInvite = null;
        this.inviteTargets = [];
        this.inviteSort = { column: "id", backwards: false };
        this.inviteSelected = null;
        this.pendingInvites = [];
        this.inviteResponse = null;
        this.inviteListOwner = null;
        this.nicknameState = null;
        this.waitTimer = null;
        this.responseTimer = null;
        this.noticeTimer = null;
        this.authFailed = false;
        const saved = loadSocialState();
        this.state = new FriendsState({ self: lobby.name, ...saved });
        this.socket = null;
        this.connected = false;
        this.closed = false;
        this.queue = [];
        this.lineBuffer = "";
        this.initOverlay();
        this.initFriends();
        this.initFriendsPopups();
        this.initContextMenu();
        this.initProfile();
        this.initNickname();
        this.initInvites();
        this.initOwnButtons();
        this.initMemberMenus();
        this.initArena();
    }

    // ---- Moving the windows over both the lobby and a room

    initOverlay() {
        const game = document.querySelector("#game");
        for (const name of MODALS) {
            const item = this.screen.items[name];
            if (!item) continue;
            // The pack's places are absolute on the screen; once outside its old group a window
            // has to keep the same place.
            item.element.style.left = `${item.at[0]}px`;
            item.element.style.top = `${item.at[1]}px`;
            game.append(item.element);
            item.element.hidden = true;
            item.element.classList.remove("modal");
        }
    }

    openModal(name) {
        const element = this.screen.get(name);
        element.hidden = false;
        element.classList.add("modal");
        element.style.zIndex = ++this.depth;
        relabel(element);
        syncDialogsDepth(this.lobby, this.depth);
    }

    closeModal(name) {
        const element = this.screen.get(name);
        element.hidden = true;
        element.classList.remove("modal");
    }

    relabel() {
        for (const name of MODALS) {
            const item = this.screen.items[name];
            if (item) relabel(item.element);
        }
    }

    // ---- Friends connection on the account port

    connect() {
        this.state.setSelf(this.lobby.name);
        if (!this.lobby.account || !this.lobby.ticket) return;
        this.openSocket();
    }

    openSocket() {
        if (this.closed || this.authFailed) return;
        const protocol = location.protocol === "https:" ? "wss:" : "ws:";
        let socket;
        try {
            socket = this.socket = new WebSocket(`${protocol}//${location.host}/${FRIENDS_PORT}`);
            socket.binaryType = "arraybuffer";
        } catch {
            this.scheduleReconnect();
            return;
        }
        this.lineBuffer = "";
        socket.onopen = () => {
            this.connected = true;
            // The account port tells every friend again on each connection.
            this.state.friends.clear();
            this.state.requests.clear();
            this.state.asked.clear();
            this.requestQueue = [];
            if (this.requestDialog) {
                this.screen.get("ch_group_buddy_dlg").hidden = true;
                this.screen.show("gr_buddy_pop", false);
                this.requestDialog = null;
            }
            socket.send(JSON.stringify({ op: "friends", name: this.lobby.account,
                                         ticket: this.lobby.ticket }) + "\n");
            for (const line of this.queue.splice(0)) socket.send(line);
            this.drawFriends();
        };
        socket.onmessage = ({ data }) => {
            const text = typeof data === "string" ? data : new TextDecoder().decode(data);
            const split = splitLines(this.lineBuffer, text);
            this.lineBuffer = split.rest;
            for (const line of split.lines) {
                const event = parseServerLine(line);
                if (!event) continue;
                if (event.ok === false) {
                    this.authFailed = true;
                    this.notice(event.error ?? "");
                    socket.close();
                    return;
                }
                if ("event" in event) this.receiveFriendEvent(event);
            }
        };
        socket.onerror = () => {};
        socket.onclose = () => {
            if (this.socket !== socket) return;
            this.connected = false;
            this.socket = null;
            this.drawFriends();
            if (!this.authFailed) this.scheduleReconnect();
        };
    }

    scheduleReconnect() {
        if (this.closed || this.authFailed) return;
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = setTimeout(() => this.openSocket(), RECONNECT);
    }

    disconnect() {
        this.closed = true;
        clearTimeout(this.reconnectTimer);
        clearInterval(this.inviteTimer);
        clearInterval(this.waitTimer);
        clearInterval(this.responseTimer);
        clearInterval(this.noticeTimer);
        if (this.socket) {
            this.socket.onclose = null;
            this.socket.close();
            this.socket = null;
        }
        this.connected = false;
        if (this.onPointerDown) document.removeEventListener("pointerdown", this.onPointerDown, true);
        if (this.onKeyDown) document.removeEventListener("keydown", this.onKeyDown);
        if (this.onPopupPointerDown)
            document.removeEventListener("pointerdown", this.onPopupPointerDown, true);
        for (const name of MODALS) {
            if (name !== "ch_MessageBox_Dlg_group") this.screen.items[name]?.element.remove();
        }
    }

    send(object) {
        const line = JSON.stringify(object) + "\n";
        if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(line);
        else {
            this.queue.push(line);
            if (!this.socket) this.openSocket();
        }
    }

    receiveFriendEvent(event) {
        const result = this.state.applyEvent(event);
        if (!result) return;
        if (result.kind === "whisper") this.showLine(result.line, "whisper");
        else if (result.kind === "error") this.showLine(result.line, "notice");
        if (result.kind === "request") {
            if (!this.requestQueue.includes(result.name)) this.requestQueue.push(result.name);
            const dialogOpen = !this.screen.get("ch_group_buddy_dlg").hidden;
            if (!this.requestDialog && !dialogOpen && !this.noticeRequest) {
                this.showRequestNotice(this.requestQueue[0]);
            }
        }
        if (result.kind === "friend") {
            this.requestQueue = this.requestQueue.filter((name) => name !== result.name);
            if (this.requestDialog === result.name) this.closeRequestDialog();
        }
        if (result.kind === "noRequest") {
            this.requestQueue = this.requestQueue.filter((name) => name !== result.name);
            if (this.requestDialog === result.name) this.closeRequestDialog();
        }
        if (["friend", "noFriend", "request", "noRequest", "asked"].includes(result.kind)) {
            this.drawFriends();
        }
    }

    // ---- Lines in the chat

    showLine(line, kind = "chat") {
        const lobbyFont = kind === "notice" ? 1 : kind === "whisper" ? 3 : 0;
        this.lobby.hear("all", line, lobbyFont);
        if (this.lobby.room) {
            try {
                this.lobby.room.window("chat_textwnd").add(line, kind === "notice" ? 1 : 2);
            } catch { /* the room has gone, or Single Mode has no chat */ }
        }
    }

    notice(text) {
        if (!text) return;
        this.showLine(text, "notice");
    }

    /** A line typed into the lobby's chat; true if a command took it. */
    chatCommand(message, edit) {
        const action = this.state.chatInput(message);
        if (!action) return false;
        if (action.type === "chat") return false;
        edit.value = "";
        if (action.type === "whisper") {
            this.send(action.request);
            this.showLine(action.line, "whisper");
            this.lastWhisper = action.name;
        } else if (action.type === "notice") this.notice(action.text);
        else if (action.type === "mode") { this.notice(action.notice); this.drawWhisperPopup(); }
        else if (action.type === "help") for (const line of action.lines) this.notice(line);
        return true;
    }

    /** A line typed into a room's chat; true if a command took it. */
    chatCommandInRoom(room, message, edit) {
        const action = this.state.chatInput(message);
        if (!action) return false;
        if (action.type === "chat") return false;
        edit.value = "";
        if (action.type === "whisper") {
            this.send(action.request);
            this.showLine(action.line, "whisper");
        } else if (action.type === "notice") this.notice(action.text);
        else if (action.type === "mode") this.notice(action.notice);
        else if (action.type === "help") for (const line of action.lines) this.notice(line);
        return true;
    }

    focusChat() {
        const { screen } = this;
        if (screen.checked("ch_channel_guildtab_but")) screen.get("ch_channel_allTab_but").click();
        if (this.lobby.chatHidden) this.lobby.hideChat(false);
        const edit = screen.get("ch_channel_chat_all_edit");
        edit.focus();
        return edit;
    }

    startWhisper(name) {
        if (!name || name === this.lobby.name) return;
        const roomEdit = this.lobby.room?.screen?.items?.chat_edit;
        let edit;
        if (roomEdit) {
            edit = roomEdit.element;
            if (roomEdit.element.value) edit.value = "";
        } else {
            edit = this.focusChat();
        }
        edit.value = `/w ${name} `;
        edit.focus();
        edit.setSelectionRange(edit.value.length, edit.value.length);
    }

    // ---- The friends' tab

    initFriends() {
        const { screen } = this;
        for (const name of BUDDY_ROW) {
            const item = screen.items[name];
            if (item) item.element.hidden = true;
        }
        const group = screen.items.ch_group_buddylist;
        const [gx, gy] = group.at;
        const [left, top] = screen.items.ch_buddy_listitem.at;
        const descriptors = BUDDY_ROW.map((name) => screen.items[name]);
        this.friendRows = Array.from({ length: 16 }, (_, index) => {
            const row = new Screen(this.pack, descriptors, left, top);
            row.element.style.position = "absolute";
            row.element.style.left = `${left - gx}px`;
            row.element.style.top = `${top - gy + 20 * index}px`;
            row.element.style.width = "220px";
            row.element.style.height = "20px";
            row.element.style.cursor = "pointer";
            row.get("ch_buddy_id").style.left = "24px";
            row.get("ch_buddy_id").style.width = "80px";
            row.get("ch_buddy_location").style.left = "124px";
            row.get("ch_buddy_location").style.top = "5px";
            row.get("ch_buddy_sex").style.left = "145px";
            row.get("ch_buddy_sex").style.width = "27px";
            row.get("ch_buddy_sex").style.textAlign = "center";
            row.get("ch_buddy_rating").style.left = "176px";
            row.get("ch_buddy_rating").style.width = "44px";
            row.get("ch_buddy_rating").style.textAlign = "center";
            for (const name of ["ch_buddy_id", "ch_buddy_sex", "ch_buddy_rating"])
                row.get(name).style.whiteSpace = "nowrap";
            const place = document.createElement("span");
            place.className = "Text buddy-place";
            row.element.append(place);
            row.place = place;
            row.element.classList.add("buddy-row");
            row.element.onclick = (event) => {
                event.preventDefault();
                if (!row.name) return;
                if (this.state.isFriend(row.name) || this.state.requests.has(row.name))
                    this.showFriendInfo(row.name);
                else this.openContextMenu(row.name, event, { buddy: true });
            };
            row.element.ondblclick = (event) => {
                event.preventDefault();
                if (row.name) this.openProfile(row.name);
            };
            row.element.oncontextmenu = (event) => {
                event.preventDefault();
                if (row.name) this.openContextMenu(row.name, event, { buddy: true });
            };
            group.element.append(row.element);
            return row;
        });
        for (const [button, key] of Object.entries(BUDDY_COLUMNS)) {
            screen.click(button, () => {
                this.friendSort = this.friendSort?.column === key
                    ? { column: key, backwards: !this.friendSort.backwards }
                    : { column: key, backwards: false };
                this.drawFriends();
            });
        }
        screen.radio(BUDDY_TABS, () => {
            lobbyClick();
            this.selectedFriend = null;
            this.drawFriends();
        });
        screen.check(BUDDY_TABS, BUDDY_TABS[0]);
        const [small, large] = ["ch_buddylist_small_scroll", "ch_buddylist_large_scroll"].map(
            (name) => screen.items[name].bar);
        for (const bar of [small, large]) bar.changed = () => this.drawFriends();
        for (const row of this.friendRows) {
            for (const bar of [small, large]) bar.wheel(row.element);
        }
        screen.click("ch_buddy_add", () => this.openAddFriend());
        screen.click("ch_buddy_whisper", () => this.toggleWhisperPopup(true));
        screen.click("ch_buddy_help", () => {
            this.focusChat();
            for (const line of CHAT_HELP) this.notice(line);
        });
        this.friendSort = { column: "nickname", backwards: false };
    }

    /** The players' rows of the lobby: a click opens the menu, two open the profile. */
    initMemberMenus() {
        for (const row of this.lobby.memberRows ?? []) {
            const element = row.element;
            element.style.cursor = "pointer";
            element.onclick = (event) => {
                event.preventDefault();
                if (!element.dataset.member) return;
                this.openContextMenu(element.dataset.member, event);
            };
            element.ondblclick = (event) => {
                event.preventDefault();
                if (element.dataset.member) this.openProfile(element.dataset.member);
            };
            element.oncontextmenu = (event) => {
                event.preventDefault();
                if (element.dataset.member)
                    this.openContextMenu(element.dataset.member, event);
            };
        }
    }

    friendsTab() {
        const { screen } = this;
        if (!screen.checked("ch_channel_buddytab_but")) return null;
        if (!screen.get("ch_RoomInfo").hidden) return null;
        if (screen.checked(BUDDY_TABS[2])) return "black";
        if (screen.checked(BUDDY_TABS[1])) return "offline";
        return "online";
    }

    drawFriends() {
        const { screen } = this, tab = this.friendsTab();
        const tabShown = tab !== null;
        screen.show("group_buddy_command", tabShown);
        screen.show("ch_group_buddylist", tabShown);
        if (tabShown) screen.show("group_show_chat", true);
        const online = this.state.counts();
        screen.text("text_buddy_online_cnt", String(online.online));
        screen.text("text_buddy_offline_cnt", String(online.offline));
        const rows = tab ? this.state.visible(tab, this.friendSort) : [];
        const small = screen.items.ch_buddylist_small_scroll.bar;
        const large = screen.items.ch_buddylist_large_scroll.bar;
        const visibleCount = this.lobby.chatHidden ? 15 : 9;
        const [bar, other] = this.lobby.chatHidden ? [large, small] : [small, large];
        screen.show(bar.element.dataset.name, rows.length > visibleCount);
        screen.show(other.element.dataset.name, false);
        bar.range(Math.max(rows.length - visibleCount, 0));
        const first = Math.floor(bar.value);
        screen.showOnly(["ch_buddy_online_back", "ch_buddy_offline_back", "ch_buddy_black_back"],
            tab === "offline" ? "ch_buddy_offline_back"
                : tab === "black" ? "ch_buddy_black_back" : "ch_buddy_online_back");
        const empty = tab === "online" && this.connected && rows.length === 0;
        screen.show("buddy_nofriend", empty);
        screen.show("buddy_sorry", tab === "online" && !this.connected);
        for (const [index, row] of this.friendRows.entries()) {
            const friend = tabShown && index < visibleCount ? rows[first + index] : null;
            row.element.hidden = !friend;
            row.name = friend?.name ?? null;
            if (!friend) { row.element.dataset.buddy = ""; continue; }
            const blank = !!friend.blocked;
            row.element.dataset.buddy = friend.name;
            row.element.classList.toggle("selected", friend.name === this.selectedFriend);
            row.tile("ch_buddy_icon", blank ? 0 : gradeForRating(friend.rating));
            row.text("ch_buddy_id", friend.name);
            row.text("ch_buddy_sex", blank ? "" : friend.gender === "F" ? "여" : "남");
            row.text("ch_buddy_rating", blank ? "" : (GRADES[gradeForRating(friend.rating)]?.[0] ?? ""));
            const place = blank ? "" : friendPlace(friend).text;
            write(row.place, place);
            row.show("ch_buddy_location", false);
        }
        // the three headers are siblings above the list
        for (const name of ["ch_buddy_icon", ...BUDDY_ROW]) {
            const item = screen.items[name];
            if (item) item.element.hidden = true;
        }
    }

    // ---- Context menu on a name

    initContextMenu() {
        const { screen } = this;
        this.contextElement = screen.get("group_context_menu");
        this.contextElement.classList.add("social-context");
        const actions = [
            (name) => this.startWhisper(name),
            (name) => this.playTogether(name),
            (name) => this.addFriend(name),
            (name) => this.removeFriend(name),
            (name) => this.toggleBlocked(name, true),
            (name) => this.toggleBlocked(name, false),
            (name) => this.openProfile(name),
        ];
        for (const [index, button] of CONTEXT.entries()) {
            const item = screen.items[button];
            item.element.style.width = "111px";
            const text = item.inside?.find((child) => child.name.startsWith("text_context_menu"));
            if (text) {
                screen.get(text.name).style.width = "101px";
            }
            item.element.onclick = (event) => {
                event.stopPropagation();
                const name = this.contextTarget?.name;
                this.closeContextMenu();
                if (name) actions[index](name);
            };
        }
        this.onPointerDown = (event) => {
            if (!this.contextTarget) return;
            if (this.contextElement.contains(event.target)) return;
            this.closeContextMenu();
        };
        this.onKeyDown = (event) => {
            if (event.key === "Escape") this.closeContextMenu();
        };
        document.addEventListener("pointerdown", this.onPointerDown, true);
        document.addEventListener("keydown", this.onKeyDown);
    }

    openContextMenu(name, event, { buddy = false, room = null } = {}) {
        if (!name) return;
        const state = this.state;
        const friend = state.friends.get(name) || state.requests.get(name);
        const member = this.lobby.members.get(name);
        const self = name === this.lobby.name;
        const inRoom = !!room;
        this.contextTarget = {
            name, buddy, inRoom,
            room: room?.number ?? friend?.room ?? member?.room ?? null,
            online: friend ? friend.online : !!member,
            channel: friend?.channel ?? null,
        };
        if (buddy) this.selectedFriend = name;
        const isFriend = state.isFriend(name), isRequest = state.requests.has(name);
        const isAsked = state.isAsked(name), blocked = state.isBlocked(name);
        const show = {
            [CONTEXT[0]]: !self,                            // whisper
            [CONTEXT[1]]: !self && !inRoom,                 // play together / follow
            [CONTEXT[2]]: !self && !isFriend && !isAsked,   // add friend
            [CONTEXT[3]]: isFriend || isRequest || isAsked, // remove friend / request
            [CONTEXT[4]]: !self && !blocked,                // block whispers
            [CONTEXT[5]]: !self && blocked,                 // unblock whispers
            [CONTEXT[6]]: true,                             // profile
        };
        let offset = 0;
        for (const button of CONTEXT) {
            const visible = show[button];
            const item = this.screen.items[button];
            item.element.hidden = !visible;
            if (visible) {
                item.element.style.top = `${offset * 16}px`;
                offset++;
            }
        }
        const element = this.contextElement;
        element.hidden = false;
        element.style.position = "absolute";
        element.style.zIndex = ++this.depth;
        element.style.width = "111px";
        element.style.height = `${Math.max(offset, 1) * 16}px`;
        relabel(element);
        const point = gamePoint(event);
        const x = clamp(point.x, 0, 1024 - 112);
        const y = clamp(point.y, 0, 768 - offset * 16 - 4);
        element.style.left = `${x}px`;
        element.style.top = `${y}px`;
    }

    closeContextMenu() {
        if (!this.contextTarget) return;
        this.contextTarget = null;
        this.contextElement.hidden = true;
    }

    // ---- Friends actions

    addFriend(name) {
        const result = this.state.buildAdd(name);
        if (!result.ok) { this.notice(result.error); return false; }
        this.send(result.request);
        return true;
    }

    async removeFriend(name) {
        const state = this.state;
        const isFriend = state.isFriend(name), isRequest = state.requests.has(name);
        const isAsked = state.isAsked(name);
        if (!isFriend && !isRequest && !isAsked) return;
        const question = isFriend ? formatFriendRemove(name)
            : isRequest ? formatFriendReject(name) : formatFriendCancel(name);
        if (!await this.ask(question, true)) return;
        const result = state.buildRemove(name);
        if (result.ok) {
            this.send(result.request);
            if (isAsked) state.asked.delete(name);
        }
        this.requestQueue = this.requestQueue.filter((each) => each !== name);
        if (this.requestDialog === name) this.closeRequestDialog();
        this.drawFriends();
    }

    toggleBlocked(name, blocked) {
        if (blocked) {
            if (this.state.block(name))
                this.notice(`[${name}]님이 귓말거부상대에 추가되었습니다.`);
        } else if (this.state.unblock(name)) {
            this.notice("귓말거부목록에서 삭제되었습니다.");
        }
        this.saveState();
        this.drawFriends();
    }

    saveState() {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state.saved())); } catch { /* no store */ }
    }

    /** The channel of the directory for a friend's channel number. */
    async channelFor(number) {
        const channels = await this.fetchChannels();
        return channels.find((channel) => channel.number === Number(number)) ?? null;
    }

    async playTogether(name) {
        if (name === this.lobby.name) return;
        const friend = this.state.friends.get(name) || this.state.requests.get(name);
        const member = this.lobby.members.get(name);
        const online = friend ? friend.online : !!member;
        if (!online) { this.notice("해당 유저는 현재 오프라인이거나 다른 채널에 있습니다."); return; }
        if (friend && friend.room === 0) {
            this.notice("해당 유저는 싱글게임 중입니다.");
            return;
        }
        const room = friend ? friend.room : (member?.room || null);
        const channelNumber = friend?.channel ?? this.lobby.channelNumber;
        const elsewhere = channelNumber != null && channelNumber !== this.lobby.channelNumber;
        if (room === null || room === undefined) {
            if (elsewhere) await this.visitChannel(channelNumber, null, name);
            else this.notice("해당 유저는 대기실에 있습니다.");
            return;
        }
        if (!elsewhere) {
            this.notice(formatMoveToFriend(name));
            await this.joinRoomWhenReady(room);
            return;
        }
        // Visiting: ask the directory once more, change arena, then join the room there.
        await this.visitChannel(channelNumber, room, name);
    }

    async visitChannel(channelNumber, room, name = "") {
        const channel = await this.channelFor(channelNumber);
        if (!channel) { this.notice("접속중이지만 친구경기장에는 없습니다."); return; }
        if (channel.port === this.lobby.port) {
            if (room) {
                this.notice(formatMoveToFriend(name));
                await this.joinRoomWhenReady(room);
            }
            return;
        }
        if (!this.lobby.switchChannel) {
            this.notice("접속중이지만 친구경기장에는 없습니다.");
            return;
        }
        if (room) this.notice(formatMoveToFriend(name));
        await this.lobby.switchChannel(channel, room
            ? (next) => next.social?.joinRoomWhenReady(room) : null);
    }

    async joinRoomWhenReady(room) {
        if (this.lobby.roomsReady) {
            await Promise.race([this.lobby.roomsReady,
                new Promise((resolve) => setTimeout(resolve, 2500))]);
        }
        const found = this.lobby.rooms.get(room);
        if (!found || !found.state) { this.notice("방에 입장할 수 없습니다."); return; }
        if (found.options?.[6] === "F") {
            this.notice("친구끼리 방이라 방에 입장할 수 없습니다.");
            return;
        }
        await this.lobby.join(room);
    }

    // ---- Small green windows of the friends' tab

    initFriendsPopups() {
        const { screen } = this;
        for (const name of ["gr_buddy_noticepop", "gr_buddy_inforpop", "gr_buddy_whisperpop",
                            "gr_buddy_pop"]) screen.show(name, false);
        const nextRequest = () => {
            this.closeBuddyPopup();
            if (!this.requestDialog) this.showNextRequest();
        };
        screen.click("ch_buddy_dbtnX", nextRequest);
        screen.click("ch_buddy_dok", nextRequest);
        screen.click("ch_buddy_inforbtnX", () => this.closeBuddyPopup());
        screen.click("ch_buddy_inforbtn", () => this.sendMyLocation());
        screen.click("ch_buddy_inforbtnX1", () => this.closeWhisperPopup());
        screen.click("ch_buddy_dok1", () => this.closeWhisperPopup());
        const whisperRadios = [["ra_buddy_whisper01", WHISPER_ALL],
            ["ra_buddy_whisper02", WHISPER_FRIENDS], ["ra_buddy_whisper03", WHISPER_NONE]];
        for (const [name, mode] of whisperRadios) {
            const element = screen.get(name);
            element.style.cursor = "pointer";
            element.onclick = (event) => {
                event.stopPropagation();
                const notice = this.state.setWhisperMode(mode);
                this.saveState();
                this.drawWhisperPopup();
                this.notice(notice);
            };
        }
        this.drawWhisperPopup();
        this.onPopupPointerDown = (event) => {
            const popup = screen.get("group_buddy_popup");
            if (popup.hidden || popup.contains(event.target)) return;
            this.closeBuddyPopup();
        };
        document.addEventListener("pointerdown", this.onPopupPointerDown, true);
        screen.click("ch_buddy_pop_btnX", () => this.closeBuddyDialog());
        screen.click("ch_buddy_pop_btn_submit", () => this.submitAddFriend());
        screen.click("ch_buddy_pop_btn_add", () => this.answerRequest(true));
        screen.click("ch_buddy_pop_btn_reject", () => this.answerRequest(false));
        screen.click("ch_buddy_pop_btn_ok", () => this.closeBuddyDialog());
        screen.click("ch_buddy_pop_btn_okm", () => this.closeBuddyDialog());
        screen.click("ch_buddy_pop_btn_cancel", () => this.closeBuddyDialog());
        const edit = screen.get("ch_buddy_edit_id");
        edit.onkeydown = ({ key, isComposing }) => {
            if (key === "Enter" && !isComposing) this.submitAddFriend();
        };
    }

    closeBuddyPopup() {
        this.infoFriend = null;
        this.noticeRequest = null;
        this.screen.show("group_buddy_popup", false);
    }

    closeWhisperPopup() {
        this.closeBuddyPopup();
    }

    toggleWhisperPopup(show = true) {
        const { screen } = this;
        if (!show) return this.closeWhisperPopup();
        screen.show("group_buddy_popup", true);
        screen.show("gr_buddy_noticepop", false);
        screen.show("gr_buddy_inforpop", false);
        screen.show("gr_buddy_whisperpop", true);
        this.drawWhisperPopup();
        screen.get("group_buddy_popup").style.zIndex = ++this.depth;
        screen.get("group_buddy_popup").style.position = "absolute";
        relabel(screen.get("group_buddy_popup"));
    }

    drawWhisperPopup() {
        const modes = { [WHISPER_ALL]: "ra_buddy_whisper01", [WHISPER_FRIENDS]: "ra_buddy_whisper02",
                        [WHISPER_NONE]: "ra_buddy_whisper03" };
        this.screen.check(["ra_buddy_whisper01", "ra_buddy_whisper02", "ra_buddy_whisper03"],
            modes[this.state.whisperMode]);
    }

    showFriendInfo(name) {
        const friend = this.state.friends.get(name) || this.state.requests.get(name);
        if (!friend) return;
        const { screen } = this;
        this.infoFriend = name;
        screen.show("group_buddy_popup", true);
        screen.show("gr_buddy_noticepop", false);
        screen.show("gr_buddy_whisperpop", false);
        screen.show("gr_buddy_inforpop", true);
        screen.text("ch_buddy_inforid", `${name} 님`);
        screen.text("ch_buddy_infor1", friend.online ? (this.lobby.arena ?? "") : "");
        screen.text("ch_buddy_infor2",
            friend.online && friend.channel != null ? String(friend.channel) : "");
        screen.text("ch_buddy_infor3", friend.online ? friendPlace(friend).text : "");
        screen.enable("ch_buddy_inforbtn", !!friend.online);
        screen.get("group_buddy_popup").style.zIndex = ++this.depth;
        screen.get("group_buddy_popup").style.position = "absolute";
        relabel(screen.get("group_buddy_popup"));
    }

    sendMyLocation() {
        const name = this.infoFriend;
        this.closeBuddyPopup();
        if (!name) return;
        const where = this.lobby.room?.number
            ? `${this.lobby.arena} ${this.lobby.channelNumber} ${this.lobby.room.number}`
            : `${this.lobby.arena} ${this.lobby.channelNumber} ${t("대기실")}`;
        const result = this.state.buildWhisper(name, `[${t("내 위치")}] ${where}`);
        if (!result.ok) { this.notice(result.error); return; }
        this.send(result.request);
        this.showLine(result.line, "whisper");
    }

    showRequestNotice(name) {
        const { screen } = this;
        this.noticeRequest = name ?? "";
        screen.show("group_buddy_popup", true);
        screen.show("gr_buddy_whisperpop", false);
        screen.show("gr_buddy_inforpop", false);
        screen.show("gr_buddy_noticepop", true);
        screen.get("group_buddy_popup").style.zIndex = ++this.depth;
        screen.show("ch_buddy_dok", true);
        relabel(screen.get("group_buddy_popup"));
    }

    // ---- The add-friend and request windows

    openAddFriend() {
        const { screen } = this;
        this.requestDialog = null;
        this.openBuddyDialog("add");
        screen.text("ch_buddy_poptitle", "친구추가하기");
        screen.show("ch_buddy_pop_btnX", true);
        screen.show("ch_buddy_pop_btn_submit", true);
        screen.show("ch_buddy_pop_btn_add", false);
        screen.show("ch_buddy_pop_btn_reject", false);
        screen.show("ch_buddy_pop_btn_ok", false);
        screen.show("ch_buddy_pop_btn_okm", false);
        screen.show("ch_buddy_pop_btn_cancel", false);
        screen.show("ch_buddy_text_large", false);
        screen.show("ch_buddy_text_small", false);
        screen.show("ch_buddy_poptitle", true);
        screen.show("ch_buddy_pop_idbox", true);
        screen.show("ch_buddy_edit_id", true);
        screen.show("ch_buddy_pop_idadd", false);
        screen.show("ch_buddy_pop_text_notice", true);
        const edit = screen.get("ch_buddy_edit_id");
        edit.value = "";
        edit.focus();
    }

    openBuddyDialog(mode) {
        this.buddyDialogMode = mode;
        this.openModal("ch_group_buddy_dlg");
        this.screen.show("gr_buddy_pop", true);
    }

    closeBuddyDialog() {
        const closedRequest = this.requestDialog;
        this.closeModal("ch_group_buddy_dlg");
        this.screen.show("gr_buddy_pop", false);
        this.requestDialog = null;
        if (closedRequest)
            this.requestQueue = this.requestQueue.filter((name) => name !== closedRequest);
        if (this.requestQueue.length) this.showNextRequest();
    }

    submitAddFriend() {
        const { screen } = this;
        const name = screen.get("ch_buddy_edit_id").value.trim();
        const result = this.state.buildAdd(name);
        if (!result.ok) {
            screen.text("ch_buddy_pop_idadd", result.error);
            screen.show("ch_buddy_pop_idadd", true);
            screen.show("ch_buddy_edit_id", true);
            return;
        }
        this.send(result.request);
        this.closeBuddyDialog();
    }

    showNextRequest() {
        const name = this.requestQueue[0];
        if (!name) { this.requestDialog = null; return; }
        const row = this.state.requests.get(name);
        if (!row) { this.requestQueue.shift(); return this.showNextRequest(); }
        const { screen } = this;
        this.requestDialog = name;
        this.openBuddyDialog("request");
        relabel(screen.get("ch_group_buddy_dlg"));
        screen.text("ch_buddy_poptitle", formatFriendRequestTitle(this.state.requests.size));
        screen.text("ch_buddy_text_large", formatFriendRequest(name));
        screen.show("ch_buddy_text_large", true);
        screen.show("ch_buddy_text_small", false);
        screen.show("ch_buddy_poptitle", true);
        screen.show("ch_buddy_pop_idbox", false);
        screen.show("ch_buddy_edit_id", false);
        screen.show("ch_buddy_pop_idadd", false);
        screen.show("ch_buddy_pop_text_notice", false);
        screen.show("ch_buddy_pop_btnX", true);
        screen.show("ch_buddy_pop_btn_submit", false);
        screen.show("ch_buddy_pop_btn_add", true);
        screen.show("ch_buddy_pop_btn_reject", true);
        screen.show("ch_buddy_pop_btn_ok", false);
        screen.show("ch_buddy_pop_btn_okm", false);
        screen.show("ch_buddy_pop_btn_cancel", false);
    }

    closeRequestDialog() {
        if (this.screen.get("ch_group_buddy_dlg").hidden) return;
        this.closeBuddyDialog();
    }

    answerRequest(accept) {
        const name = this.requestDialog;
        if (!name) return;
        if (accept) {
            const result = this.state.buildAdd(name);
            if (result.ok) this.send(result.request);
        } else {
            const result = this.state.buildRemove(name);
            if (result.ok) this.send(result.request);
            this.state.requests.delete(name);
        }
        this.requestQueue = this.requestQueue.filter((each) => each !== name);
        this.requestDialog = null;
        this.closeModal("ch_group_buddy_dlg");
        this.screen.show("gr_buddy_pop", false);
        if (this.requestQueue.length) this.showNextRequest();
        this.drawFriends();
    }

    // ---- The profile window (내정보)

    initProfile() {
        const { screen } = this;
        screen.radio(PROFILE_RADIOS, (radio) => {
            lobbyClick();
            if (!this.profile) return;
            this.profile.tab = PROFILE_TABS[radio];
            this.pendingDelete = null;
            screen.show("group_emblem_msgpopup", false);
            screen.show("group_called_msgpopup", false);
            this.renderProfile();
        });
        screen.click("button_memberinfo_close", () => { lobbyClick(); this.closeProfile(); });
        screen.click("button_addbuddy", () => {
            lobbyClick();
            if (!this.profile) return;
            if (this.addFriend(this.profile.member)) this.renderProfile();
        });
        screen.click("button_invitegame", () => { lobbyClick(); if (this.profile) this.inviteFromProfile(); });
        screen.click("button_banish", () => { lobbyClick(); if (this.profile) this.banishFromProfile(); });
        const filter = (name, handler) => {
            const item = screen.items[name];
            item.element.style.width = `${item.size?.[0] ?? 30}px`;
            item.element.style.height = `${item.size?.[1] ?? 30}px`;
            item.element.style.cursor = "pointer";
            item.element.onclick = () => handler();
        };
        screen.click("button_mission_close", () => { lobbyClick(); this.closeProfile(); });
        screen.click("button_emblemclose", () => { lobbyClick(); this.closeProfile(); });
        screen.click("button_called_close", () => { lobbyClick(); this.closeProfile(); });
        const goShop = () => {
            this.closeProfile();
            this.lobby.openShop?.("shop", { tab: 2 });
        };
        // The buy handlers play their own click and then call the close handler, which clicks again.
        screen.click("button_mission_buy", () => { lobbyClick(); lobbyClick(); goShop(); });
        screen.click("button_emblembuy", () => { lobbyClick(); lobbyClick(); goShop(); });
        screen.click("button_called_buy", () => { lobbyClick(); lobbyClick(); goShop(); });
        filter("group_mission_sub_total", () => { this.missionFilter = "all"; this.renderProfile(); });
        filter("group_mission_sub_success", () => { this.missionFilter = "success"; this.renderProfile(); });
        filter("group_mission_sub_ing", () => { this.missionFilter = "ing"; this.renderProfile(); });
        filter("group_emblem_sub_total", () => { this.emblemFilter = "all"; this.renderProfile(); });
        filter("group_emblem_sub_mission", () => { this.emblemFilter = "mission"; this.renderProfile(); });
        filter("group_emblem_sub_deco", () => { this.emblemFilter = "deco"; this.renderProfile(); });
        filter("group_called_sub_total", () => { this.titleFilter = "all"; this.renderProfile(); });
        filter("group_called_sub_mission", () => { this.titleFilter = "mission"; this.renderProfile(); });
        filter("group_called_sub_deco", () => { this.titleFilter = "deco"; this.renderProfile(); });
        screen.click("button_register", () => { lobbyClick(); this.registerDecoration("emblem"); });
        screen.click("button_remove", () => { lobbyClick(); this.askDeleteDecoration("emblem"); });
        screen.click("button_called_register", () => this.registerDecoration("title"));
        screen.click("button_called_remove", () => this.askDeleteDecoration("title"));
        screen.click("button_msgpopup_ok", () => this.confirmDeleteDecoration("emblem"));
        screen.click("button_msgpopup_cancel", () => screen.show("group_emblem_msgpopup", false));
        screen.click("button_called_msgpopup_ok", () => this.confirmDeleteDecoration("title"));
        screen.click("button_called_msgpopup_cancel", () => screen.show("group_called_msgpopup", false));
        for (const [name, then] of Object.entries({
            button_mission_goshop: () => this.lobby.openShop(),
            button_mission_golist: () => this.openProfile(this.lobby.name, "mission"),
            button_mission_close1: () => {},
        })) screen.click(name, () => { this.closeModal("ch_roomexitpopup"); then(); });
        // The list templates stay in the pack for clones; hide the sample.
        for (const name of ["listitem_mission", "listitem_emblem", "listitem_called"]) {
            screen.get(name).hidden = true;
            screen.get(name).classList.remove("modal");
        }
        this.missionList = makeList(screen, "group_mission", [14, 64], [472, 277]);
        this.emblemList = makeList(screen, "group_emblem", [19, 123], [459, 225]);
        this.calledList = makeList(screen, "group_called", [16, 118], [468, 225]);
        for (const name of ["group_emblem_msgpopup", "group_called_msgpopup", "group_mission_panel",
                            "group_emblem_tooltip", "group_called_panel"]) screen.show(name, false);
        for (const name of ["group_emblem_tooltip", "group_called_panel", "group_mission_panel"])
            screen.get(name).style.zIndex = 5;
        this.missionFilter = "all";
        this.emblemFilter = "all";
        this.titleFilter = "all";
    }

    openProfile(member, tab = "basic") {
        if (!member) return;
        this.closeContextMenu();
        this.profile = { member, tab, selectedEmblem: null, selectedTitle: null };
        this.pendingDelete = null;
        const { screen } = this;
        for (const name of ["group_emblem_msgpopup", "group_called_msgpopup", "group_mission_panel",
                            "group_emblem_tooltip", "group_called_panel"])
            screen.show(name, false);
        this.openModal("ch_group_MemberInfo");
        screen.check(PROFILE_RADIOS,
            Object.keys(PROFILE_TABS).find((key) => PROFILE_TABS[key] === tab) ?? "radio_basic");
        const cached = this.profiles.get(member);
        if (cached) this.renderProfile();
        else {
            screen.show("group_basicinfo", true);
            screen.show("group_mission", false);
            screen.show("group_emblem", false);
            screen.show("group_called", false);
            screen.text("text_mainnickname", member);
            screen.text("text_nickname", member);
        }
        this.requestProfile(member);
    }

    async requestProfile(member) {
        try {
            const kind = member === this.lobby.name ? 4 : 0;
            this.lobby.channel.send("Channel_OrderTypeGetDisplayMemberInfoTetrisToS",
                { member, kind });
        } catch { /* the connection has gone */ }
    }

    receiveProfile(reply) {
        if (!reply?.member) return;
        this.profiles.set(reply.member, reply);
        // Remember the names of any emblems and titles seen, for titles of players in rooms.
        for (const item of reply.titles?.items ?? []) {
            if (item?.code && item?.name && !this.lobby.titles.has(item.code))
                this.lobby.titles.set(item.code, item.name);
        }
        if (reply.member === this.lobby.name) this.lobby.ownDisplay = reply;
        if (this.profile?.member === reply.member) this.renderProfile();
    }

    /** Another player's shown emblem or title changed. */
    receiveDecoration({ member, emblem, title }: any = {}) {
        if (!member) return;
        const reply = this.profiles.get(member);
        if (reply) {
            reply.profile = reply.profile ?? {};
            reply.profile.emblem = emblem;
            reply.profile.title = title;
            if (reply.emblems) reply.emblems.shown = emblem;
            if (reply.titles) reply.titles.shown = title;
        }
        if (this.profile?.member === member) this.renderProfile();
    }

    updateProfilePoints() {
        if (this.profile?.member === this.lobby.name) this.renderProfile();
    }

    renderProfile() {
        const { screen } = this;
        if (!this.profile) return;
        const reply = this.profiles.get(this.profile.member);
        if (!reply) return;
        const view: any = profileView(reply, { points: this.profile.member === this.lobby.name
            ? this.lobby.points ?? null : null });
        const tab = this.profile.tab;
        for (const [name, group] of Object.entries(PROFILE_GROUPS)) screen.show(group, name === tab);
        screen.check(PROFILE_RADIOS,
            Object.keys(PROFILE_TABS).find((key) => PROFILE_TABS[key] === tab));
        for (const name of ["group_mission_panel", "group_emblem_tooltip", "group_called_panel"])
            screen.show(name, false);
        this.drawFilters(tab);
        screen.text("text_mainnickname", view.member);
        // basic: list_basicinfo combines title, nickname and age/sex in three desktop fonts
        for (const name of ["text_called", "text_nickname", "text_ageandsex"]) screen.show(name, false);
        if ("list_basicinfo" in screen.items) {
            const info = screen.items.list_basicinfo.window;
            info.clear();
            info.addLine({
                text: `${view.title} ${view.member} ${view.ageSex}`,
                parts: [
                    { text: view.title, color: "#f26522", bold: true },
                    { text: ` ${view.member}`, color: "#555555", bold: true },
                    { text: ` ${view.ageSex}`, color: "#555555", bold: false },
                ],
            }, 0);
        }
        screen.text("text_tp", view.tp);
        screen.tile("image_level", view.grade);
        screen.text("text_level", view.gradeName);
        screen.tile("image_bestlevel", view.bestGrade);
        screen.text("text_bestlevel", view.bestGradeName);
        screen.text("text_rating", `${view.rating}(${view.gradeName})`);
        screen.text("text_matchrecord", view.matchRecord);
        screen.text("text_percentwin", view.percentWin);
        screen.text("text_averagespeed", view.averageSpeed);
        screen.text("text_averageattackspeed", view.averageAttackSpeed);
        screen.text("text_maxcombo", view.maxCombo);
        screen.text("text_maxwin", view.maxWin);
        screen.text("text_rankingsinglemarathon", view.rankings.marathon);
        screen.text("text_rankingsingle40lines", view.rankings.forty);
        screen.text("text_rankingsingleultira", view.rankings.ultra);
        screen.text("text_schoolname", view.schoolName);
        screen.text("text_schoolranking", view.schoolRanking);
        screen.text("text_guild", view.guild);
        this.drawEmblem(screen.get("group_main_emblem"), view.emblem, view.grade, "xl");
        const self = view.member === this.lobby.name;
        screen.show("button_addbuddy",
            !self && !this.state.isFriend(view.member) && !this.state.isAsked(view.member));
        screen.show("button_invitegame", !self);
        const room = this.lobby.room;
        const canBanish = !self && !!room?.isHost
            && room.members?.some((member) => member?.member === view.member);
        screen.show("button_banish", canBanish);
        screen.show("text_tp1", self && !!view.tp);
        // missions
        const missions = missionView(reply, this.missionFilter);
        screen.text("text_mission_count_total", String(missions.counts.total));
        screen.text("text_mission_count_success", String(missions.counts.success));
        screen.text("text_mission_count_ing", String(missions.counts.ing));
        this.renderMissions(reply, missions.missions);
        // emblems
        const emblems = decorationView(reply, "emblem");
        screen.text("text_count_total", String(emblems.counts.total));
        screen.text("text_count_mission", String(emblems.counts.mission));
        screen.text("text_count_deco", String(emblems.counts.deco));
        this.renderDecorations(reply, emblems, "emblem");
        // titles
        const titles = decorationView(reply, "title");
        screen.text("text_called_count_total", String(titles.counts.total));
        screen.text("text_called_count_mission", String(titles.counts.mission));
        screen.text("text_called_count_deco", String(titles.counts.deco));
        this.renderDecorations(reply, titles, "title");
    }

    drawFilters(tab) {
        const active = {
            mission: { all: "group_mission_sub_total", success: "group_mission_sub_success",
                       ing: "group_mission_sub_ing" },
            emblem: { all: "group_emblem_sub_total", mission: "group_emblem_sub_mission",
                      deco: "group_emblem_sub_deco" },
            called: { all: "group_called_sub_total", mission: "group_called_sub_mission",
                      deco: "group_called_sub_deco" },
        };
        const chosen = { mission: this.missionFilter, emblem: this.emblemFilter,
                         called: this.titleFilter };
        const current = active[tab]?.[chosen[tab]];
        for (const groups of Object.values(active)) {
            for (const name of Object.values(groups))
                this.screen.get(name).classList.toggle("active", name === current);
        }
    }

    renderMissions(reply, missionList) {
        const { screen } = this;
        const container = this.missionList;
        const rowHeight = 56, visible = 5;
        container.rows = [];
        container.content.replaceChildren();
        const bar = screen.items.scroll_missionlist.bar;
        setBarRange(bar, Math.max(missionList.length - visible, 0), () => this.renderProfile());
        const first = Math.floor(bar.value);
        for (let index = 0; index < Math.min(visible, missionList.length - first); index++) {
            const mission = missionList[first + index];
            const row = this.missionRow("", mission, resolveDecorationName(reply, "title", mission.benefit?.title));
            row.element.style.top = `${index * rowHeight}px`;
            row.show("image_mission_over", false);
            row.show("image_mission_success", !!mission.done);
            row.show("text_mission_currentrecord", !!mission.underway);
            if (mission.underway) row.text("text_mission_currentrecord", mission.progress ?? "");
            row.element.onmouseenter = () => {
                row.show("image_mission_over", true);
                this.showMissionTooltip(mission);
            };
            row.element.onmouseleave = () => {
                row.show("image_mission_over", false);
                screen.show("group_mission_panel", false);
            };
            row.element.onclick = () => this.showMissionTooltip(mission);
            container.content.append(row.element);
            container.rows.push({ row, mission });
        }
        container.content.scrollTop = 0;
    }

    /** A row of a list of missions; the names in the window after a room end in "1". */
    missionRow(end, mission, title) {
        const template = this.screen.items[`listitem_mission${end}`];
        const row = new Screen(this.pack, [template], ...template.at);
        row.element.hidden = false;
        row.element.style.left = "0px";
        row.element.classList.add("social-row");
        row.text(`text_mission_title${end}`, mission.text ?? "");
        row.text(`text_mission_called${end}`, title);
        const stars = Number(mission.stars) || 0;
        if (end) for (const at of [1, 2, 3]) row.show(`image_rx_mission_difficulty${at}`, at <= stars);
        else drawStars(row, "image_mission_difficulty", stars);
        if (mission.benefit?.emblem) this.drawEmblem(row.get(`group_mission_emblem${end}`), mission.benefit.emblem, 0, "s");
        return row;
    }

    /** What the player has achieved in the room, once back in the lobby (CRoomExitMission, 0x48b6a0). */
    showAchieved(numbers) {
        const { screen } = this, { missions, shopMeta } = this.lobby, shown = 2, rowHeight = 56;
        const achieved = numbers.map((number) => missions.find(({ mission }) => mission === number)).filter(Boolean);
        if (!achieved.length) return;
        this.achieved ??= makeList(screen, "popup_group_mission", [48, 111], [472, 112]);
        const { bar } = screen.items.scroll_mission1;
        const draw = () => this.achieved.content.replaceChildren(
            ...achieved.slice(Math.floor(bar.value)).slice(0, shown).map((mission, index) => {
                const row = this.missionRow("1", mission, itemName(mission.benefit?.title, shopMeta));
                row.element.style.top = `${index * rowHeight}px`;
                row.text("text_mission_currentrecord1", "");
                return row.element;
            }));
        setBarRange(bar, Math.max(achieved.length - shown, 0), draw);
        screen.show("listitem_mission1", false);
        screen.show("popup_group_mission", true);
        screen.text("text_mission_count", String(achieved.length));
        draw();
        this.openModal("ch_roomexitpopup");
    }

    showMissionTooltip(mission) {
        const { screen } = this;
        screen.show("group_mission_panel", true);
        screen.text("mission_tooltip_txt_name", mission.text ?? "");
        const benefit = [];
        if (mission.benefit?.title) benefit.push("호칭");
        if (mission.benefit?.emblem) benefit.push("엠블럼");
        screen.text("mission_tooltip_txt_info",
            mission.hint || (benefit.length ? `${benefit.join(" / ")} 획득` : ""));
    }

    renderDecorations(reply, view, kind) {
        const { screen } = this;
        const isTitle = kind === "title";
        const container = isTitle ? this.calledList : this.emblemList;
        const filter = isTitle ? this.titleFilter : this.emblemFilter;
        const selectedKey = isTitle ? "selectedTitle" : "selectedEmblem";
        const shown = isTitle
            ? (reply.titles?.shown || reply.profile?.title || "")
            : (reply.emblems?.shown || reply.profile?.emblem || "T20000");
        const list = filterDecorations(view, filter);
        if (!list.some((item) => item.code === this.profile[selectedKey])) {
            this.profile[selectedKey] = list.some((item) => item.code === shown) ? shown
                : list[0]?.code ?? null;
        }
        const selected = list.find((item) => item.code === this.profile[selectedKey]) ?? null;
        const grade = Number(reply.basic?.grade ?? reply.profile?.grade) || 0;
        const tooltip = isTitle ? screen.items.group_called_panel : screen.items.group_emblem_tooltip;
        const tooltipName = isTitle ? "called_tooltip_txt_name" : "text_tooltip_called";
        const tooltipInfo = isTitle ? "called_tooltip_txt_info" : "text_tooltip_mission";
        const showTooltip = (item) => {
            const mission = decorationMission(reply.missions, item);
            const words = tooltipForDecoration(item, mission);
            screen.text(tooltipName, words[0]);
            screen.text(tooltipInfo, words[1]);
            screen.show(tooltip.name, true);
        };
        const hideTooltip = () => screen.show(tooltip.name, false);
        container.content.replaceChildren();
        container.rows = [];
        if (isTitle) {
            const visible = 7, rowHeight = 32;
            const bar = screen.items.scroll_called.bar;
            setBarRange(bar, Math.max(list.length - visible, 0), () => this.renderProfile());
            const first = Math.floor(bar.value);
            for (let index = 0; index < Math.min(visible, list.length - first); index++) {
                const item = list[first + index];
                const template = screen.items.listitem_called;
                const row = new Screen(this.pack, [template], ...template.at);
                row.element.style.left = "0px";
                row.element.style.top = `${index * rowHeight}px`;
                row.element.classList.add("social-row");
                row.text("text_listitem_called", cleanDecorationName(item.name) || item.code);
                const mission = decorationMission(reply.missions, item);
                row.text("text_listitem_mission", mission?.text ?? "");
                drawStars(row, "image_listitem_difficulty", Number(mission?.stars) || 0);
                row.show("image_called_empty", false);
                row.show("image_called_select_check", item.code === this.profile[selectedKey]);
                row.element.onmouseenter = () => showTooltip(item);
                row.element.onmouseleave = hideTooltip;
                row.element.onclick = () => {
                    this.profile[selectedKey] = item.code;
                    hideTooltip();
                    this.renderProfile();
                };
                container.content.append(row.element);
                container.rows.push({ row, item });
            }
            screen.text("text_called_main",
                selected ? (cleanDecorationName(selected.name) || selected.code) : "[대표호칭없음]");
            const mission = decorationMission(reply.missions, selected);
            drawStars(screen, "image_called_difficulty", Number(mission?.stars) || 0);
            const words = selected ? tooltipForDecoration(selected, mission) : ["", ""];
            screen.text("called_tooltip_txt_name", words[0]);
            screen.text("called_tooltip_txt_info", words[1]);
            screen.enable("button_called_register", !!selected && selected.code !== shown);
            screen.enable("button_called_remove", !!selected);
        } else {
            const visibleRows = 2, columns = 4, width = 118, height = 110;
            const rowsOfGrid = Math.ceil(list.length / columns);
            const bar = screen.items.scroll_emblemlist.bar;
            setBarRange(bar, Math.max(rowsOfGrid - visibleRows, 0), () => this.renderProfile());
            const first = Math.floor(bar.value) * columns;
            for (let index = 0; index < Math.min(columns * visibleRows, list.length - first); index++) {
                const item = list[first + index];
                const template = screen.items.listitem_emblem;
                const row = new Screen(this.pack, [template], ...template.at);
                row.element.style.left = `${(index % columns) * width}px`;
                row.element.style.top = `${Math.floor(index / columns) * height}px`;
                row.element.classList.add("social-row");
                row.show("image_empty", false);
                row.text("text_emblem", cleanDecorationName(item.name) || item.code);
                row.show("image_select_check", item.code === this.profile[selectedKey]);
                this.drawEmblem(row.get("group_memberinfo_emblem"), item.code, grade, "s");
                row.element.onmouseenter = () => showTooltip(item);
                row.element.onmouseleave = hideTooltip;
                row.element.onclick = () => {
                    this.profile[selectedKey] = item.code;
                    hideTooltip();
                    this.renderProfile();
                };
                container.content.append(row.element);
                container.rows.push({ row, item });
            }
            screen.text("text_emblemtitle",
                selected ? (cleanDecorationName(selected.name) || selected.code) : "");
            screen.text("text_emblemtype",
                selected ? (selected.code === "T20000" ? "게임등급" : "엠블럼") : "");
            const mission = decorationMission(reply.missions, selected);
            drawStars(screen, "image_difficultystart", Number(mission?.stars) || 0);
            if (selected) this.drawEmblem(screen.get("group_mainemblem"), selected.code, grade, "s");
            else screen.get("group_mainemblem").replaceChildren();
            const words = selected ? tooltipForDecoration(selected, mission) : ["", ""];
            screen.text("text_tooltip_called", words[0]);
            screen.text("text_tooltip_mission", words[1]);
            screen.enable("button_register", !!selected && selected.code !== shown);
            screen.enable("button_remove", !!selected && selected.code !== "T20000");
        }
    }

    registerDecoration(kind) {
        const { lobby } = this;
        const reply = this.profiles.get(this.profile?.member);
        if (!reply) return;
        const isTitle = kind === "title";
        const selected = this.profile[isTitle ? "selectedTitle" : "selectedEmblem"];
        if (!selected) return;
        const emblem = isTitle
            ? (reply.emblems?.shown || reply.profile?.emblem || "T20000")
            : selected;
        const title = isTitle
            ? selected
            : (reply.titles?.shown || reply.profile?.title || "");
        lobby.channel.send("Channel_OrderTypeChangeDisplayMemberInfoToS", { emblem, title });
        reply.profile = reply.profile ?? {};
        if (isTitle) {
            if (!reply.titles) reply.titles = { items: [], shown: title, slots: 0 };
            reply.titles.shown = title;
            reply.profile.title = title;
        } else {
            if (!reply.emblems) reply.emblems = { items: [], shown: emblem, slots: 0 };
            reply.emblems.shown = emblem;
            reply.profile.emblem = emblem;
        }
        this.renderProfile();
    }

    askDeleteDecoration(kind) {
        const isTitle = kind === "title";
        const selected = this.profile?.[isTitle ? "selectedTitle" : "selectedEmblem"];
        if (!selected || (!isTitle && selected === "T20000")) return;
        this.pendingDelete = { kind, code: selected };
        const popup = this.screen.get(isTitle ? "group_called_msgpopup" : "group_emblem_msgpopup");
        const reply = this.profiles.get(this.profile?.member) ?? {};
        const decorated = isTitle
            ? (reply.titles?.shown || reply.profile?.title || "")
            : (reply.emblems?.shown || reply.profile?.emblem || "T20000");
        const representative = selected === decorated;
        const prompt = isTitle
            ? representative
                ? "대표로 등록된 호칭입니다.       삭제 후에는 복구할 수 없습니다. 삭제하시겠습니까?"
                : "선택하신 호칭을 삭제합니다.     삭제 후에는 복구할 수 없습니다. 삭제하시겠습니까?"
            : representative
                ? "대표로 등록된 엠블럼입니다.   삭제 후에는 복구할 수 없습니다.삭제하시겠습니까?"
                : "선택하신 엠블럼을 삭제합니다.  삭제 후에는 복구할 수 없습니다.삭제하시겠습니까?";
        this.screen.text(isTitle ? "text_called_msgpopup_msg" : "text_msgpopup_msg", prompt);
        popup.hidden = false;
        popup.style.zIndex = ++this.depth;
        relabel(popup);
    }

    confirmDeleteDecoration(kind) {
        const pending = this.pendingDelete;
        this.screen.show(kind === "title" ? "group_called_msgpopup" : "group_emblem_msgpopup", false);
        this.pendingDelete = null;
        if (!pending) return;
        this.lobby.channel.send(
            kind === "title" ? "Channel_RequestDeleteAliasToS" : "Channel_RequestDeleteEmblemToS",
            { code: pending.code });
    }

    receiveDelete(kind, { code, done }) {
        if (!done) return;
        const checked = new Set();
        for (const each of this.profiles.values()) {
            if (checked.has(each)) continue;
            checked.add(each);
            if (kind === "title") {
                each.titles = each.titles ?? { items: [], shown: "", slots: 0 };
                each.titles.items = (each.titles.items ?? []).filter((item) => item.code !== code);
                if (each.titles.shown === code || each.profile?.title === code) {
                    each.titles.shown = "";
                    if (each.profile) each.profile.title = "";
                }
            } else {
                each.emblems = each.emblems ?? { items: [], shown: "T20000", slots: 0 };
                each.emblems.items = (each.emblems.items ?? []).filter((item) => item.code !== code);
                if (each.profile?.emblem === code || each.emblems.shown === code) {
                    if (each.profile) each.profile.emblem = "T20000";
                    each.emblems.shown = "T20000";
                }
            }
        }
        if (this.profile) this.renderProfile();
    }

    async inviteFromProfile() {
        const member = this.profile?.member;
        if (!member || member === this.lobby.name) return;
        if (!this.lobby.room) { this.notice("초대할 방이 없습니다."); return; }
        this.sendInviteTo(member);
    }

    async banishFromProfile() {
        const member = this.profile?.member, room = this.lobby.room;
        if (!member || !room?.isHost) return;
        if (!await this.ask(`${member}님을 추방하시겠습니까?`, true)) return;
        room.channel.send("Room_ReqBanishMemberToS", { member });
        this.closeProfile();
    }

    closeProfile() {
        this.closeModal("ch_group_MemberInfo");
        for (const name of ["group_emblem_msgpopup", "group_called_msgpopup", "group_mission_panel",
                            "group_emblem_tooltip", "group_called_panel"])
            this.screen.show(name, false);
        this.profile = null;
        this.pendingDelete = null;
    }

    async drawEmblem(holder, code, grade = 0, size = "s") {
        if (!holder) return;
        const emblem = code || "T20000";
        const key = `${emblem}|${Number(grade) || 0}|${size}`;
        holder.dataset.emblem = key;
        try {
            const { icons, files, address } = await this.lobby.emblems;
            if (holder.dataset.emblem !== key) return;
            const icon = icons[emblem] ?? icons.T20000;
            if (!icon) { holder.replaceChildren(); return; }
            const name = `tet4/tet4channel/images/icon/emblem/${icon}_${size}.png`;
            const file = files[name];
            if (!file) { holder.replaceChildren(); return; }
            const across = emblem === "T20000" ? 26 : 1;
            const [, , rawWidth, height] = file as number[];
            const width = Number(rawWidth);
            const safeGrade = clamp(Number(grade) || 0, 0, GRADES.length - 1);
            const picture = document.createElement("div");
            Object.assign(picture.style, {
                width: `${width / across}px`, height: `${height}px`, left: "0px", top: "0px",
                backgroundImage: `url(${address(name)})`,
                backgroundPosition: `${-width / across * safeGrade * (across > 1 ? 1 : 0)}px 0px`,
            });
            holder.replaceChildren(picture);
        } catch {
            if (holder.dataset.emblem === key) holder.replaceChildren();
        }
    }

    // ---- Changing the nickname, with item T10020

    initNickname() {
        const { screen } = this;
        screen.click("nickname_btn_x", () => this.closeNickname());
        screen.click("btn_no", () => this.closeNickname());
        screen.click("btn_yes", () => this.nicknameStep(1));
        screen.click("btn_confirm", () => this.checkNickname());
        screen.click("nickname_btn_nameok1", () => this.submitNickname());
        screen.click("btn_cancel", () => this.closeNickname());
        screen.get("edit_nickname_input").oninput = () => {
            const state = this.nicknameState;
            if (!state || state.step !== 1 || state.submitting) return;
            if (state.checked !== null || state.candidate) {
                state.checked = null;
                state.candidate = null;
                this.nicknameStep(1);
            }
        };
        screen.get("edit_nickname_input").onkeydown = ({ key, isComposing }) => {
            if (key === "Enter" && !isComposing && this.nicknameState?.checked) this.submitNickname();
        };
    }

    openNickname() {
        const { screen } = this;
        this.nicknameState = { step: 0, checked: null, candidate: null, submitting: false };
        this.openModal("ch_nickname");
        screen.show("group_nick_create", false);
        screen.show("group_nick_change", true);
        screen.get("edit_nickname_input").value = "";
        this.nicknameStep(0);
    }

    closeNickname() {
        this.closeModal("ch_nickname");
        this.nicknameState = null;
    }

    nicknameStep(step) {
        const { screen } = this;
        const state = this.nicknameState;
        if (!state) return;
        state.step = step;
        screen.tile("nickname_Messge", step);
        const edit = screen.get("edit_nickname_input");
        const show = {
            edit_nickname_input: step === 1 && !state.submitting,
            btn_confirm: step === 1 && !state.submitting && state.checked === null,
            btn_yes: step === 0, btn_no: step === 0,
            nickname_btn_nameok1: step === 1 && state.checked === true && !state.submitting,
            text_nick_check: step === 1 && state.checked === null,
            text_nameok: step === 1 && state.checked === true,
            text_nameok1: step === 1 && state.checked === false,
            text_nickname_result: step === 3,
        };
        for (const [name, shown] of Object.entries(show)) screen.show(name, shown);
        if (step === 1) {
            screen.enable("btn_confirm", !state.submitting);
            edit.focus();
        }
        if (step === 3 && state.result) screen.text("text_nickname_result", state.result);
    }

    async checkNickname() {
        const { screen } = this;
        const state = this.nicknameState;
        if (!state || state.checking || state.submitting) return;
        const name = screen.get("edit_nickname_input").value.trim();
        if (!name) {
            state.checked = false;
            screen.text("text_nameok1", "* 위 닉네임은 사용하실 수 없습니다.");
            this.nicknameStep(1);
            return;
        }
        state.checking = true;
        state.checked = null;
        state.candidate = null;
        this.nicknameStep(1);
        try {
            let last;
            for (let turn = 0; turn < 2; turn++) {
                last = await this.lobby.channel.ask("Channel_CheckUserIdToS", { member: name },
                    "Channel_CheckUserIdToC");
            }
            if (this.nicknameState !== state) return;
            const free = last.result === 0 && last.member === name && name !== this.lobby.name;
            state.checked = free;
            state.candidate = free ? name : null;
            state.checking = false;
            if (!free) screen.text("text_nameok1", "* 위 닉네임은 사용하실 수 없습니다.");
            this.nicknameStep(1);
        } catch {
            if (this.nicknameState !== state) return;
            state.checking = false;
            state.checked = false;
            state.candidate = null;
            screen.text("text_nameok1", "* 위 닉네임은 사용하실 수 없습니다.");
            this.nicknameStep(1);
        }
    }

    async submitNickname() {
        const { screen } = this;
        const state = this.nicknameState;
        if (!state?.checked || state.submitting) return;
        const name = state.candidate ?? screen.get("edit_nickname_input").value.trim();
        state.submitting = true;
        state.checked = null;
        state.candidate = null;
        this.nicknameStep(1);
        try {
            const reply = this.lobby.channel.hear("Channel_OrderTypeChangeUserIdTetrisToC");
            for (let turn = 0; turn < 2; turn++) {
                this.lobby.channel.send("Channel_OrderTypeChangeUserIdTetrisToS", { member: name });
            }
            const answer = await Promise.race([
                reply,
                new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 8000)),
            ]);
            if (this.nicknameState !== state) return;
            state.submitting = false;
            state.checking = false;
            if (answer.result) {
                state.checked = false;
                state.candidate = null;
                const message = answer.message || "위 닉네임은 사용하실 수 없습니다.";
                screen.text("text_nameok1", message.startsWith("*") ? message : `* ${message}`);
                this.nicknameStep(1);
                screen.text("text_nameok1", message.startsWith("*") ? message : `* ${message}`);
                screen.show("text_nameok1", true);
                return;
            }
            const changed = answer.member ?? name;
            state.result = changed;
            this.renameSelf(changed);
            this.nicknameStep(3);
            this.lobby.drawOwn?.();
        } catch {
            if (this.nicknameState === state) {
                state.submitting = false;
                state.checked = false;
                this.nicknameStep(1);
            }
        }
    }

    renameSelf(name) {
        const old = this.lobby.name;
        this.lobby.name = name;
        this.state.setSelf(name);
        if (old && old !== name) {
            this.lobby.members.delete(old);
            if (this.profiles.has(old)) {
                const reply = this.profiles.get(old);
                reply.member = name;
                if (reply.profile) reply.profile.member = name;
                this.profiles.set(name, reply);
                this.profiles.delete(old);
            }
        }
    }

    receiveRename(answer) {
        if (Number(answer?.result ?? 0) === 0 && answer?.member &&
            this.lobby.name !== answer.member) {
            this.renameSelf(answer.member);
        }
    }

    // ---- Invitations: from a room to a player in the lobby, and the 15 seconds

    initInvites() {
        const { screen } = this;
        screen.click("ch_inviateuserlist_dlg_invitebut", () => { waitingClick(); this.sendSelectedInvite(); });
        screen.click("ch_inviateuserlist_dlg_cancelbut", () => { waitingClick(); this.closeInviteList(); });
        screen.click("ch_inviteuserlist_dlg_refresh", () => { waitingClick(); this.drawInviteList(); });
        for (const [button, column] of Object.entries(INVITE_SORTS)) {
            screen.click(button, () => {
                this.inviteSort = this.inviteSort.column === column
                    ? { column, backwards: !this.inviteSort.backwards }
                    : { column, backwards: false };
                this.drawInviteList();
            });
        }
        screen.click("ch_inviatewait_dlg_cancelbut", () => { waitingClick(); this.cancelWaitingInvite(); });
        screen.click("ch_inviateresponse_dlg_acceptbut", () => { waitingClick(); this.answerInvite("accept"); });
        screen.click("ch_inviateresponse_dlg_rejectbut", () => { waitingClick(); this.answerInvite("reject"); });
        this.inviteTimer = null;
        this.waitTimer = null;
        this.responseTimer = null;
    }

    openInviteList(room) {
        if (!room || room.number === 0) return;
        this.inviteListOwner = room;
        this.inviteSelected = null;
        this.openModal("ch_inviateuserlist_dlg_group");
        this.drawInviteList();
    }

    closeInviteList() {
        this.closeModal("ch_inviateuserlist_dlg_group");
        this.inviteListOwner = null;
    }

    drawInviteList() {
        const { screen } = this;
        const candidates = inviteCandidates(this.lobby.members.values(), this.lobby.name,
            this.state.blocked);
        const rows = sortInviteRows(candidates, this.inviteSort.column, this.inviteSort.backwards);
        this.inviteTargets = rows;
        if (this.inviteSelected && !rows.some((row) => row.member === this.inviteSelected))
            this.inviteSelected = null;
        const list = screen.items.ch_inviateuserlist_dlg_list.window;
        list.clear();
        list.bar?.move(0);
        for (const member of rows) {
            const line = `${member.member}  |  ${member.gender === "F" ? "여" : "남"}  |  ${
                member.grade_name ?? ""}  |  ${member.rating ?? 0}  |  ${member.plays ?? 0}전`;
            list.add(line, 0);
            const element = list.lines.lastChild;
            if (!element) continue;
            element.classList.add("social-invite-line");
            element.classList.toggle("selected", member.member === this.inviteSelected);
            element.onclick = () => {
                this.inviteSelected = member.member;
                this.drawInviteList();
            };
        }
        if (!rows.length) list.add("초대할 수 있는 대기실 플레이어가 없습니다.", 1);
        list.toEnd();
        list.bar?.move(0);
        screen.enable("ch_inviateuserlist_dlg_invitebut", !!this.inviteSelected);
    }

    sendSelectedInvite() {
        const name = this.inviteSelected;
        if (!name || !this.inviteListOwner) return;
        this.sendInviteTo(name);
    }

    sendInviteTo(name) {
        const room = this.lobby.room;
        if (!room || !room.number) {
            this.notice("초대할 방이 없습니다.");
            return;
        }
        if (!name || name === this.lobby.name) return;
        if (this.state.isBlocked(name)) {
            this.notice(`${name}님은 귓말거부 상대에 등록되어 있습니다.`);
            return;
        }
        this.closeInviteList();
        try {
            this.lobby.channel.send("Channel_InviteGameToMemberToS", {
                member: this.lobby.name, room: room.number,
                message: "Would you play with me?", target: name, _4: 0,
            });
        } catch { /* the connection has gone */ return; }
        this.showWaitingInvite(name);
    }

    showWaitingInvite(target) {
        const { screen } = this;
        this.waitingInvite = { target, startedAt: performance.now() };
        this.openModal("ch_inviatewait_dlg_group");
        screen.show("ch_inviatewait_dlg_title", false);
        screen.text("ch_inviatewait_dlg_time", "15");
        setProgress(screen.get("ch_inviatewait_dlg_progress"), 1);
        clearInterval(this.waitTimer);
        this.waitTimer = setInterval(() => {
            if (!this.waitingInvite) return clearInterval(this.waitTimer);
            const state = inviteState(this.waitingInvite.startedAt, performance.now());
            screen.text("ch_inviatewait_dlg_time", String(state.seconds));
            setProgress(screen.get("ch_inviatewait_dlg_progress"), state.progress);
            if (state.expired) this.cancelWaitingInvite();
        }, INVITE_TICK);
    }

    cancelWaitingInvite() {
        clearInterval(this.waitTimer);
        this.waitTimer = null;
        this.waitingInvite = null;
        this.closeModal("ch_inviatewait_dlg_group");
    }

    receiveInviteResponse({ member = "", inviter = "", answer = 0 } = {}) {
        if (this.waitingInvite && member === this.waitingInvite.target) {
            this.cancelWaitingInvite();
            return;
        }
        if (answer) this.notice("초대거부");
    }

    receiveInvite(invite) {
        if (!invite) return;
        const inviter = invite.member ?? "";
        if (!inviter || inviter === this.lobby.name) return;
        if (invite.result || invite.error) {
            if (invite.error || invite.result) this.notice(invite.error || invite.result);
            return;
        }
        if (this.state.isBlocked(inviter)) {
            try {
                this.lobby.channel.send("Channel_ResponseInviteGameToS",
                    { member: this.lobby.name, inviter, answer: inviteAnswer("reject") });
            } catch { /* gone */ }
            return;
        }
        this.pendingInvites.push(invite);
        if (!this.inviteResponse) this.showNextInvite();
    }

    showNextInvite() {
        if (this.inviteResponse || !this.pendingInvites.length) return;
        const invite = this.pendingInvites.shift();
        const { screen } = this;
        const inviter = invite.member ?? "";
        const inviterData = this.lobby.members.get(inviter) ?? {};
        const room = this.lobby.rooms.get(invite.room);
        const details = inviteRoomDetails(invite.room, room?.options ?? "");
        this.inviteResponse = {
            invite, inviter, startedAt: performance.now(),
            member: invite.member, room: invite.room, password: invite.password ?? "",
        };
        sound("invite_notify");             // CFixInviteResponseDlg::OnCreate, slot 0x6b
        this.openModal("ch_inviateresponse_dlg_group");
        screen.show("ch_inviateresponse_dlg_title", false);
        screen.text("ch_inviateresponse_dlg_title2", formatInviteTitle(inviter));
        screen.text("ch_inviateresponse_dlg_text1", invite.message ?? "");
        screen.text("ch_inviateresponse_dlg_text7", details.mode);
        screen.text("ch_inviateresponse_dlg_text8", details.kind);
        screen.text("ch_inviateresponse_dlg_text9", details.level);
        screen.text("ch_inviateresponse_dlg_text3", inviterData.grade_name ?? "");
        screen.text("ch_inviateresponse_dlg_text4", String(inviterData.rating ?? ""));
        screen.text("ch_inviateresponse_dlg_text5",
            inviterData.plays !== undefined
                ? `${inviterData.plays}전 ${inviterData.wins ?? 0}승 ${inviterData.losses ?? 0}패` : "");
        screen.text("ch_inviateresponse_dlg_text6",
            inviterData.plays ? `${Math.floor(100 * (inviterData.wins ?? 0) / inviterData.plays)}%` : "");
        screen.text("ch_inviateresponse_dlg_time", "15");
        setProgress(screen.get("ch_inviateresponse_dlg_progress"), 1);
        this.drawEmblem(screen.get("group_ch_inviateresponse_dlg_icon"),
            inviterData.emblem, inviterData.grade ?? 0, "l");
        clearInterval(this.responseTimer);
        this.responseTimer = setInterval(() => {
            if (!this.inviteResponse) return clearInterval(this.responseTimer);
            const state = inviteState(this.inviteResponse.startedAt, performance.now());
            screen.text("ch_inviateresponse_dlg_time", String(state.seconds));
            setProgress(screen.get("ch_inviateresponse_dlg_progress"), state.progress);
            if (state.expired) this.answerInvite("timeout");
        }, INVITE_TICK);
    }

    answerInvite(choice) {
        const current = this.inviteResponse;
        if (!current) return;
        clearInterval(this.responseTimer);
        this.responseTimer = null;
        this.inviteResponse = null;
        this.closeModal("ch_inviateresponse_dlg_group");
        try {
            this.lobby.channel.send("Channel_ResponseInviteGameToS", {
                member: this.lobby.name, inviter: current.inviter,
                answer: inviteAnswer(choice),
            });
        } catch { /* the connection has gone */ }
        if (choice === "accept") this.lobby.joinInvited?.(current.room, current.password);
        if (this.pendingInvites.length) setTimeout(() => this.showNextInvite(), 100);
    }

    // ---- Own panel buttons

    initOwnButtons() {
        const { screen } = this;
        const open = (tab) => () => this.openProfile(this.lobby.name, tab);
        screen.click("button_myinfo_more", open("basic"));
        screen.click("button_myinfo_alias", open("called"));
        screen.click("button_myinfo_emblem", open("emblem"));
        screen.click("button_myinfo_mission", open("mission"));
        for (const name of ["ch_CMyInfo_Name", "group_myinfo_emblem"]) {
            const item = screen.items[name];
            if (!item) continue;
            item.element.style.cursor = "pointer";
            item.element.ondblclick = () => this.openProfile(this.lobby.name, "basic");
            for (const child of item.element.querySelectorAll("*"))
                child.style.cursor = "pointer";
        }
    }

    // ---- Changing the arena: the list of channels from the directory

    initArena() {
        const { screen, lobby } = this;
        this.arenaOpen = false;
        this.channels = [];
        this.arenaScroll = 0;
        this.channelScroll = 0;
        this.selectedGroup = null;
        this.channelRowScreens = [];
        const button = screen.items.ch_ChannelChangeBut;
        button.element.onclick = async () => {
            gameroomChange();
            this.arenaOpen = !this.arenaOpen;
            screen.checked("ch_ChannelChangeBut", !this.arenaOpen);
            this.drawArena();
            if (this.arenaOpen) await this.loadChannels();
        };
        screen.click("ch_RefreshBtn1", async () => { lobbyClick(); if (this.arenaOpen) await this.loadChannels(); });
        const back = screen.get("ch_MiniChannel_Back");
        back.style.width = "231px";
        back.style.height = "394px";
        back.style.overflow = "hidden";
        screen.get("ch_MiniChannel_stadium_Group").style.width = "231px";
        screen.get("ch_MiniChannel_stadium_Group").style.height = "394px";
        this.arenaRows = STADIUM_ROWS.map(([buttonName, textName], index) => {
            const element = screen.get(buttonName);
            const text = screen.get(textName);
            element.hidden = true;
            element.style.left = "3px";
            element.style.width = "225px";
            element.style.height = "31px";
            element.style.cursor = "pointer";
            text.style.left = "16px";
            text.style.top = "9px";
            text.style.width = "179px";
            text.style.height = "20px";
            return { index, name: buttonName, textName, element, text: screen.items[textName], group: null };
        });
        for (const name of ["ch_Minichannel_But", "ch_MiniChannel1_CtrlText", "ch_MiniChannel1_CtrlNum",
                            "ch_MiniChannel_Progressivebar", ...INVITE_BANNERS]) screen.show(name, false);
        const bar = screen.items.ch_MiniChannel_stadium_scrollbar.bar;
        setBarRange(bar, 0, () => { this.arenaScroll = Math.floor(bar.value); this.drawStadiumRows(); });
        bar.wheel(back);
        const channelBar = screen.items.ch_MiniChannel_Ctrlscrollbar.bar;
        channelBar.changed = () => { this.channelScroll = Math.floor(channelBar.value); this.drawChannelRows(); };
        channelBar.wheel(screen.get("ch_MiniChannel_List_Group"));
    }

    async fetchChannels() {
        try {
            const answer = await ask(DIRECTORY_PORT,
                pack("CDS_ReqSelect", { transaction: 1, table: "COMMON" }));
            const [[, { rows }]] = unpack((answer as Uint8Array).subarray(4));
            return rows.map(([, sub, id, , port, name, most, , players]) => ({
                sub, id, port: Number(port), number: Number(String(id).slice(-3)) || 0,
                name, most: Number(most), players: Number(players),
                full: Number(players) / Number(most),
            }));
        } catch {
            return [];
        }
    }

    async loadChannels() {
        this.channels = await this.fetchChannels();
        this.arenaScroll = 0;
        this.channelScroll = 0;
        const bar = this.screen.items.ch_MiniChannel_stadium_scrollbar.bar;
        bar.changed = () => {};
        bar.move(0);
        if (this.selectedGroup === null || !ARENA_GROUPS[this.selectedGroup]) {
            this.selectedGroup = 0;
        }
        this.drawArena();
    }

    currentChannel() {
        const { lobby } = this;
        return this.channels.find((channel) =>
            channel.number === lobby.channelNumber || channel.port === lobby.port) ?? null;
    }


    groupEnabled(group) {
        const member = this.lobby.members?.get?.(this.lobby.name);
        const rating = Number(member?.rating ?? 0);
        if (group.max < 1) return rating >= group.min;
        return rating >= group.min && rating <= group.max;
    }

    drawArena() {
        const { screen } = this;
        screen.get("ch_Channel_RoomList_Group").hidden = this.arenaOpen;
        screen.show("ch_group_MiniChannel", this.arenaOpen);
        if (!this.arenaOpen) return;
        screen.show("ch_MiniChannel_stadium_Group", true);
        screen.show("ch_MiniChannel_List_Group", true);
        for (const name of INVITE_BANNERS) screen.show(name, false);
        this.drawStadiumRows();
        this.drawChannelRows();
    }

    drawStadiumRows() {
        const { screen } = this;
        const maxScroll = Math.max(ARENA_GROUPS.length - ARENA_VISIBLE_STADIUMS, 0);
        this.arenaScroll = clamp(this.arenaScroll, 0, maxScroll);
        const bar = screen.items.ch_MiniChannel_stadium_scrollbar.bar;
        bar.changed = () => {};
        bar.range(maxScroll, 1, 1);
        bar.move(this.arenaScroll);
        bar.changed = () => { this.arenaScroll = Math.floor(bar.value); this.drawStadiumRows(); };
        screen.show("ch_MiniChannel_stadium_scrollbar", maxScroll > 0);
        for (const row of this.arenaRows) {
            const group = ARENA_GROUPS[row.index];
            row.group = group;
            const shown = row.index >= this.arenaScroll && row.index < this.arenaScroll + ARENA_VISIBLE_STADIUMS;
            row.element.hidden = !group || !shown;
            if (!group || !shown) continue;
            row.element.style.top = `${40 + (row.index - this.arenaScroll) * 31}px`;
            write(row.text.element, group.name);
            const enabled = this.groupEnabled(group);
            const checked = row.index === this.selectedGroup;
            row.element.disabled = !enabled;
            screen.checked(row.name, checked);
            row.text.element.style.color = checked ? "#ffffff" :
                enabled ? stadiumColor(row.index, false) : stadiumColor(row.index, true);
            row.element.onclick = () => {
                if (!this.groupEnabled(group)) return;
                this.selectedGroup = row.index;
                this.channelScroll = 0;
                this.drawArena();
            };
        }
        this.drawNotice();
    }

    drawNotice() {
        const { screen } = this;
        const index = this.selectedGroup ?? 0;
        const kind = index === 0 ? "beginner" : index < 5 ? "ama" : index < 8 ? "pro" :
            index < 12 ? "top" : index < 13 ? "free" : index < 14 ? "ex" : "free";
        const chosen = `ch_Minichannel_notice_${kind}`;
        for (const name of INVITE_BANNERS) screen.show(name, name === chosen);
    }

    channelsInGroup() {
        const group = ARENA_GROUPS[this.selectedGroup ?? 0];
        if (!group) return [];
        return this.channels.filter((channel) =>
            channel.sub.startsWith(group.code.slice(0, 4)));
    }

    makeChannelRow(slot) {
        const { screen } = this;
        const raw = (item) => {
            const { element, ...rest } = item;
            return { ...rest, hidden: false };
        };
        const row = new Screen(this.pack, [
            raw(screen.items.ch_Minichannel_But),
            raw(screen.items.ch_MiniChannel1_CtrlText),
            raw(screen.items.ch_MiniChannel1_CtrlNum),
            raw(screen.items.ch_MiniChannel_Progressivebar),
        ], ...screen.items.ch_MiniChannel_List_Group.at);
        row.element.style.left = "0px";
        row.element.style.top = `${slot * 48}px`;
        row.element.style.width = "0px";
        row.element.style.height = "0px";
        row.element.style.pointerEvents = "none";
        for (const item of Object.values(row.items)) item.element.hidden = false;
        const button = row.items.ch_Minichannel_But.element;
        button.style.pointerEvents = "auto";
        button.style.cursor = "pointer";
        for (const name of ["ch_MiniChannel1_CtrlText", "ch_MiniChannel1_CtrlNum",
                            "ch_MiniChannel_Progressivebar"]) {
            row.items[name].element.style.pointerEvents = "none";
        }
        screen.get("ch_MiniChannel_List_Group").append(row.element);
        row.button = button;
        row.text = row.items.ch_MiniChannel1_CtrlText.element;
        row.num = row.items.ch_MiniChannel1_CtrlNum.element;
        row.bar = row.items.ch_MiniChannel_Progressivebar.element;
        return row;
    }

    drawChannelRows() {
        const { screen } = this;
        for (const row of this.channelRowScreens) row.element.remove();
        this.channelRowScreens = [];
        const channels = this.channelsInGroup();
        const maxScroll = Math.max(channels.length - ARENA_VISIBLE_CHANNELS, 0);
        this.channelScroll = clamp(this.channelScroll, 0, maxScroll);
        const bar = screen.items.ch_MiniChannel_Ctrlscrollbar.bar;
        bar.changed = () => {};
        bar.range(maxScroll, 1, ARENA_VISIBLE_CHANNELS);
        bar.move(this.channelScroll);
        bar.changed = () => { this.channelScroll = Math.floor(bar.value); this.drawChannelRows(); };
        screen.show("ch_MiniChannel_Ctrlscrollbar", maxScroll > 0);
        const current = this.currentChannel();
        for (let at = 0; at < ARENA_VISIBLE_CHANNELS; at++) {
            const channel = channels[this.channelScroll + at];
            if (!channel) break;
            const row = this.makeChannelRow(at + 1);
            write(row.text, channel.name);
            write(row.num, `${channel.players}/${channel.most}`);
            setProgress(row.bar, channel.most > 0 ? channel.players / channel.most : 0);
            row.button.onclick = () => this.selectChannel(channel);
            row.element.hidden = false;
            this.channelRowScreens.push(row);
        }
    }

    async selectChannel(channel) {
        if (!channel) return;
        lobbyClick();                       // CFixMiniChannelListWnd::onLUp_4b28c0, slot 0x4d
        this.lobby.pcRoom = false;          // the same handler clears MainFrame +0x420
        if (channel.port === this.lobby.port || channel.number === this.lobby.channelNumber) {
            this.arenaOpen = false;
            this.screen.checked("ch_ChannelChangeBut", true);
            this.drawArena();
            return;
        }
        if (!this.lobby.switchChannel) return;
        this.arenaOpen = false;
        this.screen.checked("ch_ChannelChangeBut", true);
        this.drawArena();
        await this.lobby.switchChannel(channel);
    }

    /** Back in the lobby: windows that belonged to a room are done. */
    leftRoom() {
        if (this.waitingInvite) this.cancelWaitingInvite();
        if (this.inviteListOwner) this.closeInviteList();
    }

    // ---- Operator notices: a line that runs through the field above the rooms

    receiveNotice(text, times = 1) {
        if (!text) return;
        this.lobby.hear("all", text, 1);
        if (this.lobby.room) {
            try { this.lobby.room.window("chat_textwnd").add(text, 1); } catch { /* Single Mode */ }
            return;
        }
        this.startNoticeTicker(text, Math.max(1, Number(times) || 1));
    }

    startNoticeTicker(text, times) {
        const { screen } = this;
        const back = screen.get("ch_channelnoticeback");
        const message = screen.get("ch_channelnoticemessage1");
        const other = screen.get("ch_channelnoticemessage2");
        back.style.overflow = "hidden";
        for (const element of [message, other]) {
            element.style.whiteSpace = "nowrap";
            element.style.width = "auto";
            element.style.overflow = "visible";
        }
        screen.show("ch_channelnoticemessage2", false);
        screen.show("ch_channelnoticemessage1", true);
        write(message, text);
        const fieldWidth = 320;
        const textWidth = Math.max(message.scrollWidth || 0, 0);
        let x = fieldWidth;
        let left = times;
        message.style.left = `${21 + x}px`;
        clearInterval(this.noticeTimer);
        this.noticeTimer = setInterval(() => {
            x -= 1;
            message.style.left = `${21 + x}px`;
            if (textWidth > 0 && x < -textWidth) {
                left -= 1;
                if (left > 0) x = fieldWidth;
                else {
                    clearInterval(this.noticeTimer);
                    this.noticeTimer = null;
                    write(message, "");
                }
            }
        }, NOTICE_TICK);
    }
}

// ---- Helpers that need a screen but not a social state

function syncDialogsDepth(lobby, depth) {
    if (lobby.dialogs) lobby.dialogs.depth = Math.max(lobby.dialogs.depth, depth);
}

function loadSocialState() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") ?? {}; } catch { return {}; }
}

function gamePoint(event) {
    const element = document.querySelector("#game");
    const rect = element?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return { x: event?.clientX ?? 300, y: event?.clientY ?? 300 };
    return {
        x: ((event?.clientX ?? 0) - rect.left) * 1024 / rect.width,
        y: ((event?.clientY ?? 0) - rect.top) * 768 / rect.height,
    };
}

/** A bar whose range is changed without calling its handler in the middle of a redraw. */
function setBarRange(bar, most, handler) {
    bar.changed = () => {};
    bar.range(most);
    bar.changed = handler;
}

/** Three stars, lit for the difficulty in orange and grey for the rest. */
function drawStars(screen, prefix, stars) {
    for (const at of [1, 2, 3]) {
        screen.show(`${prefix}${at}`, true);
        screen.tile(`${prefix}${at}`, at <= stars ? 0 : 1);
    }
}

function stadiumColor(index, disabled) {
    if (index < 5) return disabled ? "#e2964a" : "#ffe7ac";
    if (index < 8) return disabled ? "#cf787d" : "#fecece";
    if (index < 12) return disabled ? "#785ba9" : "#d1c1ff";
    return disabled ? "#918884" : "#e1e1e1";
}

function setProgress(element, fraction) {
    if (!element) return;
    const value = clamp(Number(fraction) || 0, 0, 1);
    element.style.clipPath = `inset(0 ${Math.round((1 - value) * 100)}% 0 0)`;
}

function makeList(screen, groupName, [left, top], [width, height]) {
    const group = screen.items[groupName];
    const content = document.createElement("div");
    content.className = "social-list";
    Object.assign(content.style, {
        left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`,
        overflow: "hidden", position: "absolute",
    });
    group.element.append(content);
    return { content, rows: [] };
}

function resolveDecorationName(reply, kind, code) {
    if (!code) return "";
    const items = kind === "title" ? reply.titles?.items : reply.emblems?.items;
    const found = items?.find?.((item) => item?.code === code)?.name;
    return found || code;
}

function tooltipForDecoration(item, mission) {
    return [
        cleanDecorationName(item?.name) || item?.code || "",
        mission?.text || (item?.kind === "mission" ? "미션을 달성하면 얻을 수 있습니다." : ""),
    ];
}

// Ask the lobby's message box with the social window in front of it.
Social.prototype.ask = async function ask(text, question = false) {
    const dialogs = this.lobby.dialogs;
    dialogs.depth = Math.max(dialogs.depth, this.depth);
    const answer = await dialogs.say(text, question);
    this.depth = Math.max(this.depth, dialogs.depth);
    return answer;
};

// Re-export the few names used by the lobby and by tests through this file.
export { FriendsState, titleText };
