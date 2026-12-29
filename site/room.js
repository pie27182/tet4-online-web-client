// A room: its players and their fields, the chat, and the games that are played there. Each
// player's client plays that player's own game and tells the others what happens in it.

import { canvasOf, drawBlock } from "./blocks.js";
import { Board, GREY } from "./board.js";
import { Keys } from "./keys.js";
import { openKeys } from "./keys-window.js";
import { write } from "./language.js";
import { MapList } from "./maps.js";
import { Connection } from "./net.js";
import { choose, options } from "./options.js";
import { NEXT, Play } from "./play.js";
import { Field, NOTHING, Piece, cellsOf, holdLimit, levelOf, sent, sentByCombo } from "./rules.js";
import { Screen } from "./screen.js";
import { play as sound, playMusic, setVolumes, warn } from "./sound.js";
import { Tips } from "./tips.js";
import { Watch, snapshot } from "./watch.js";

const ticks = new Worker("ticks.js");       // one for all games: none has to wait for it
const SEATS = [0, 1, 2, 3, 4, 5];
const [NO_LIMIT, HOLD_LIMITS] = [0, [0, 5, 6, 7]];          // tiles of the number of holds
const RANDOM_MAPS = [[], [0, 1, 2, 3], [1, 3], [2, 3]];     // the kinds in a random choice
const TEAMS = [0, 1, 2, 3];                 // none, A, B and C
const [WAITING, PLAYING, OUT] = [0, 1, 2];
const COUNTDOWN = 3255;                     // milliseconds from the start until pieces fall
const SHUT_AFTER = 5000;                    // and until the lower next pieces are hidden
const OPEN_NEXT = 2;                        // those that everyone sees
const RESULT_TIME = 10000;
const NEVER = 0xFFFFFFFF;

// The numbers of the texts that the room says by itself
const [ENTERED, LEFT, HOST, STARTED, ENDED, WRONG_TEAMS] = [5400, 5401, 5103, 5111, 5102, 5112];
const [PRACTICE, PRACTICE_OVER, GHOST_ON, GHOST_OFF] = [5601, 5600, 5502, 5503];
const [WILL_LEAVE, WILL_STAY] = [5703, 5225];
const CLEARED = {                           // and those of cleared lines, with their sounds
    0: [4900, "single"], 1: [4901, "double"], 2: [4902, "triple"],
    3: [4903, "tetris"], 4: [4904, "b2btetris"], 5: [5231, "Tsingle"],
    6: [5232, "Tdouble"], 7: [5233, "Ttriple"], 8: [5234, "b2bTsingle"],
    9: [5235, "b2bTdouble"], 10: [5236, "b2bTtriple"], 11: [4906, "Tspin"],
    12: [4906, "Tspin"], 13: [5231, "Tsingle"], 14: [5234, "b2bTsingle"],
};
const [GARBAGE_TEXT, COMBO_TEXT, BY_COMBO] = [5705, 5101, 0x80];

export class Room {
    /** `seats`: how many players' fields the layout has. */
    constructor(pack, lobby, layout = pack.screens.room, seats = SEATS) {
        this.lobby = lobby;
        this.screen = new Screen(pack, layout);
        this.boards = seats.map((at) => new Board(
            this.screen, at ? `group_field_sub${at}` : "group_field_main", !at));
        this.plates = seats.map((at) => plate(
            this.screen, at ? `group_player_sub${at}` : "group_player_main"));
        this.keys = new Keys((action) => this.act(action), options);
        this.watch = new Watch(this);
        this.musicOverride = true;          // set by CTetGameWnd::DoExActive
        this.previews = this.makePreviews();
        this.makeButtons();
        addEventListener("keydown", this.pressed = (event) => this.press(event));
        addEventListener("keyup", this.released = (event) => this.keys.release(event));
        addEventListener("blur", this.gone = () => this.keys.releaseAll());
    }

    // ---- The connection

    async enter({ room, game_port }) {
        Object.assign(this, { number: room, rules: "", map: "", random: 0, mapPlace: 0,
                              inGame: false, practising: false, leaving: false, mapsOpen: false });
        this.members = SEATS.map(() => null);
        this.channel = new Connection(game_port, this.handlers, () => this.close());
        try {
            const { result } = await this.channel.ask("Room_EnterRoomToS",
                { room, member: this.lobby.name, role: PLAYER }, "Room_EnterRoomToC");
            if (result) return this.close();
        } catch {
            return false;                   // the connection has ended, and the room with it
        }
        this.drawHead();
        this.drawPoints();
        this.tips = this.makeTips();
        this.wait();
        playMusic(MUSIC.waiting);
        return true;
    }

    makeTips() {
        return new Tips(this.screen);
    }

    close() {
        warn(false);
        this.channel.close();
        this.watch?.reset();
        this.tips?.stop();
        clearTimeout(this.resultTimer);
        clearTimeout(this.checkTimer);
        for (const item of Object.values(this.screen.items)) item.animation?.stop();
        ticks.postMessage(false);
        removeEventListener("keydown", this.pressed);
        removeEventListener("keyup", this.released);
        removeEventListener("blur", this.gone);
        this.screen.element.remove();
        this.lobby.leftRoom();
    }

    get handlers() {
        const member = (seat) => this.members[seat], others = (handler) => (message) => {
            if (message.seat !== this.seat && member(message.seat)) {
                handler(member(message.seat), message);
            }
        };
        return {
            Room_AddMemberToC: (message) => this.add(message),
            Room_DeleteMemberToC: ({ member: name, host }) => this.remove(name, host),
            Room_GetRoomInfoToC: () => this.drawHead(),
            Room_ReqBanishMemberToC: ({ member: name }) => {
                if (name !== this.lobby.name) return;
                this.lobby.banished.add(this.number);
                this.leave();
            },
            Chatting_ChatStringToC: ({ member: name, k41e: text }) => {
                this.window("chat_textwnd").add(`${name} : ${text}`, Number(name === this.lobby.name));
            },
            Room_OrderTypeMapSetTetrisToC: ({ name, random }) => this.showMap(name, random),
            Room_OrderTypeSetSpeedLevelTetris: (message) => this.watch.receive(message),
            Room_OrderTypeBasicDataTetris: others((who, message) => this.receive(who, message)),
            Room_OrderTypeTeamSetAutoTetris: ({ seat, team }) => {
                if (seat === this.seat && !this.inGame) {
                    this.send("Room_OrderTypeChangeTeamTetris", { team });
                }
            },
            Room_OrderTypeChangeTeamTetris: ({ seat, team }) => this.setTeam(seat, team),
            Room_OrderTypeLetsGameStartOkTetris: (game) => this.start(game),
            Room_OrderTypeStartNewGameTetrisToC: ({ items }) => {
                const own = items.find(({ member: name }) => name === this.lobby.name);
                if (!own) return;
                if (this.play && !this.practising) {
                    this.play.holds.most = holdLimit(this.rules, own.hold);
                    this.shut = own.next ? Infinity : SHUT_AFTER;
                    this.drawHold();
                }
            },
            Room_OrderTypePolyMinoPutTetris: others(({ field, board }, message) => {
                const piece = pieceOf(message);
                field.put(piece);
                board.draw(field);
                board.showLanded(piece, 0);
            }),
            Room_OrderTypePolyMinoPutPieceTetris: others(({ field, board }, message) => {
                field.put(pieceOf(message));
                board.draw(field);
            }),
            Room_OrderTypeCheckCollapseTetris: others((who, { _1: kind }) => {
                const rows = who.field.fullRows();
                who.field.remove(rows);
                who.board.draw(who.field);
                who.board.showLines(rows, kind);
                this.addLines(who, rows.length);
            }),
            Room_OrderTypeComboTetris: ({ seat, _1: count, _2: lines }) => {
                this.say(COMBO_TEXT, seat + 1, count, lines);
                if (seat !== this.seat) member(seat)?.board.showCombo(count);
            },
            Room_OrderTypeGarbageSendTetris: ({ seat, _1: lines, _2: hole, _3: kind }) => {
                if (lines && kind < BY_COMBO) {
                    const { texts } = this.lobby.pack;
                    this.tell(`${seat + 1}P : ${texts[CLEARED[kind][0]]} ${format(texts[4905], lines)}`);
                }
                if (member(seat)) this.attacked(member(seat), lines, hole);
            },
            Room_OrderTypeLineUpTetris: ({ _2: seat, _3: hole, _4: lines }) => {
                if (seat === this.seat || !member(seat)) return;
                const { field, board } = member(seat);
                for (let line = 0; line < lines; line++) field.rise(hole);
                board.draw(field);
            },
            Room_OrderTypeRankOfMeTetris: others((who, { rank }) => {
                if (this.inGame && who.state !== PLAYING) this.rank(who, rank);
            }),
            Room_OrderTypeIWillDieTetris: ({ seat, ...figures }) => {
                if (member(seat)) this.isOut(member(seat), figures);
            },
            Room_OrderTypeMiniGameReportTetrisToC: ({ rating, day }) => {
                this.lobby.day = day;
                this.me.change = signed(rating - this.me.rating);
                this.drawPlates();
                this.drawPoints();
                this.drawPersonal();
            },
            Room_OrderTypeGameReportTetrisToC: ({ reports }) => {
                const own = reports.find(({ member }) => member === this.lobby.name);
                if (own) {
                    this.lobby.day = own;
                    this.drawPoints();
                }
            },
            Room_OrderTypeGameInfoToC: ({ judged, counts }) => this.void = judged && !counts,
            Room_OrderTypeAbnormalEndTetris: () => { if (this.inGame) this.void = true; },
            Room_OrderTypeLetsGameEndTetrisToC: ({ reports }) => this.end(reports),
        };
    }

    send(name, values) {
        this.channel.send(name, { seat: this.seat, ...values });
    }

    /** What happens in the player's game; not when practising. */
    report(name, values) {
        if (!this.practising) this.send(name, values);
    }

    share(target) {
        if (target === this.seat || !this.members[target]) return;
        this.send("Room_OrderTypeBasicDataTetris",
                  snapshot(this.me, target, this.me.state === PLAYING, this.inGame));
    }

    receive(who, { _1: playing, _3: team, to, _7: visible, _8: hidden,
                   _11: rank, _12: lines, _13: combo }) {
        if (to !== this.seat || visible.length !== 200 || hidden.length !== 200) return;
        this.setTeam(who.seat, team);
        if (!this.inGame) return;
        if (playing) {
            Object.assign(who, { state: PLAYING, lines, combo });
            who.field.fill(visible);
            who.field.cells.set(hidden);
            who.board.items.random.element.hidden = true;
            who.board.draw(who.field);
        } else if (rank < SEATS.length) {
            who.state = OUT;
            this.rank(who, rank);
        }
    }

    // ---- The players in their seats. The own one has the large field, the others the small
    //      ones in the order of their seats.

    add(member) {
        const { seat } = member;
        const joined = this.seat !== undefined;
        this.members[seat] = Object.assign(member, {
            state: WAITING, team: 0, lines: 0, field: new Field(),
        });
        if (member.member === this.lobby.name) this.seat = seat;
        this.host = member.host;
        if (this.seat === undefined) return;
        if (seat === this.seat) this.members.forEach((one) => one && this.place(one));
        else this.place(member);
        if (joined) {
            this.share(seat);
            if (this.isHost) {
                // Tet4 sends the current map even to someone joining an active round (0x574050).
                this.sendMap();
                this.send("Room_OrderTypeRoomInfoTetris", { seat, _1: this.inGame ? 2 : 0 });
            }
        }
        this.say(ENTERED, member.member);
        this.drawPlates();
        this.drawButtons();
    }

    place(member) {
        const at = member.seat === this.seat ? 0 : member.seat + (member.seat < this.seat);
        member.board = this.boards[at];
        member.plate = this.plates[at];
        member.board.draw(member.field);
    }

    remove(name, host) {
        if (name === this.lobby.name) {
            return this.close();
        }
        const member = this.members.find((one) => one?.member === name);
        this.host = host;
        if (!member) return;
        this.say(LEFT, name);
        member.state = OUT;
        this.members[member.seat] = null;
        member.board.draw(new Field());
        member.plate.show("rank", false);
        this.drawPlates();
        this.drawButtons();
        this.judge();
    }

    get me() {
        return this.members[this.seat];
    }

    get isHost() {
        return this.host === this.lobby.name;
    }

    get playing() {
        return this.members.filter((member) => member?.state === PLAYING);
    }

    drawPlates() {
        for (const [at, plate] of this.plates.entries()) {
            const member = this.members.find((one) => one?.plate === plate);
            plate.show("player_info", !!member);
            plate.show("host", member?.member === this.host);
            if (!member) continue;
            const { seat, team, grade_name, rating, member: name } = member;
            const known = this.lobby.members.get(name);
            plate.tile("teampad", team);
            plate.tile("number", seat);
            plate.text("grade", grade_name);
            plate.text("rating", at ? `*${rating}` : `*${rating} ( ${member.change ?? 0} )`);
            plate.text("title", this.lobby.titleOf(known));
            plate.text("name", name);
            for (const key of ["name", "title"]) {
                const element = plate.element(key);
                element.style.cursor = "pointer";
                element.onclick = (event) => {
                    event.preventDefault();
                    this.lobby.social?.openContextMenu(name, event, { room: this });
                };
                element.oncontextmenu = (event) => {
                    event.preventDefault();
                    this.lobby.social?.openContextMenu(name, event, { room: this });
                };
                element.ondblclick = () => this.lobby.social?.openProfile(name);
            }
            this.lobby.drawEmblem(plate.element("emblem"), { ...known, ...member }, at ? "s" : "l");
        }
    }

    setTeam(seat, team) {
        if (!this.members[seat]) return;
        this.members[seat].team = team;
        this.drawPlates();
    }

    // ---- What is written and pressed

    window(name) {
        return this.screen.items[name].window;
    }

    tell(text) {
        this.window("system_textwnd").add(text);
    }

    say(number, ...values) {
        this.tell(format(this.lobby.pack.texts[number], ...values));
    }

    drawHead() {
        const { title, options: rules } = this.lobby.rooms.get(this.number);
        if (!rules) return;
        this.rules = rules;
        this.screen.text("room_id", this.lobby.arena);
        this.screen.text("room_title", `${this.number}번 : ${title}`);
        this.screen.tile("room_mode", Math.max("NPS".indexOf(rules[5]), 0));
        this.screen.tile("game_mode", "YNRSH".indexOf(rules[0]));
    }

    /** The panel of tabs, with the options and the keys. */
    makeOptions(tabs, changed = () => {}) {
        const { screen } = this, names = Object.keys(tabs), groups = Object.values(tabs);
        screen.radio(names, (tab) => {
            screen.showOnly(groups, tabs[tab]);
            screen.show("pop_keysetting", tab === "tab_keysetting");
            changed(tab);
        });
        screen.check(names, "tab_tip");
        screen.showOnly(groups, "group_tip");
        const pads = ["radio_keysetting_A", "radio_keysetting_B", "radio_keysetting_C"];
        screen.check(pads, pads[options.numpad]);
        screen.tile("pop_keysetting", options.numpad);
        screen.radio(pads, (name) => {
            this.keys.releaseAll();
            choose({ numpad: pads.indexOf(name) });
            screen.tile("pop_keysetting", options.numpad);
            screen.show("pop_keysetting");
        });
        const own = document.createElement("button");
        own.className = "window-button own-keys";
        write(own, "내 키 설정");
        own.onclick = () => { this.keys.releaseAll(); openKeys(); };
        screen.get("group_keysetting").append(own);
        screen.click("button_keysetting_x", () => screen.show("pop_keysetting", false));
        for (const [name, option] of Object.entries(BOXES)) screen.checked(name, options[option]);
        screen.checks(Object.keys(BOXES), (name, on) => this.choose({ [BOXES[name]]: on }));
        for (const [name, option] of Object.entries(SLIDERS)) {
            const { bar } = screen.items[name];
            bar.move(options[option]);
            bar.changed = (value) => this.choose({ [option]: value });
        }
    }

    makeButtons() {
        const { screen } = this;
        for (const name of HIDDEN) screen.show(name, false);
        screen.show("tab_myrecord", false);
        this.makeOptions(TABS, (tab) => {
            if (tab === "tab_map") {
                this.mapsOpen = this.isHost && !this.inGame && !this.practising;
                this.drawButtons();
            }
        });
        screen.click("button_exit", () => this.leave());
        screen.click("button_invite", () => this.lobby.social?.openInviteList(this));
        screen.click("button_start", () => this.askToStart());
        screen.click("button_speed", () => this.watch.toggle());
        screen.click("button_practice", () => this.practise());
        screen.click("my_result_button_practice", () => this.practise());
        screen.click("button_practice_stop", () => this.finish());
        screen.click("map_wnd_arrow_left", () => this.chooseMap(this.mapPlace - 1));
        screen.click("map_wnd_arrow_right", () => this.chooseMap(this.mapPlace + 1));
        screen.click("button_mapselect", () => screen.get("tab_map").click());
        screen.click("button_map_x", () => {
            this.mapsOpen = false;
            this.drawButtons();
        });
        screen.click("button_exit_reserve", () => this.setLeaving(true));
        screen.click("button_exit_cancel", () => this.setLeaving(false));
        for (const team of TEAMS) screen.click(`button_team${team}`, () => {
            this.send("Room_OrderTypeChangeTeamTetris", { team });
        });
        const edit = screen.get("chat_edit");
        edit.value = "";
        edit.onkeydown = ({ key, isComposing }) => {
            if (key !== "Enter" || isComposing) return;
            const message = edit.value.trim();
            if (message && !this.lobby.social?.chatCommandInRoom(this, message, edit)) {
                this.channel.send("Chatting_ChatStringToS",
                    { role: PLAYER, member: this.lobby.name, k41e: message });
                edit.value = "";
            }
            edit.blur();
        };
    }

    choose(changes) {
        choose(changes);
        setVolumes();
        this.screen.checked("checkbox_ghost", options.ghost);
        if ("ghost" in changes) this.say(options.ghost ? GHOST_ON : GHOST_OFF);
        this.drawPiece();
    }

    drawButtons() {
        const { screen, me, practising, watch } = this;
        const waiting = !practising && !this.inGame, host = waiting && this.isHost;
        const ready = host && this.players.length >= 2, plays = me?.state === PLAYING;
        const reserve = this.inGame && !practising && plays && !!me.team;
        watch.draw();
        screen.enable("button_speed", !!me && !watch.pending && !plays && !this.starting);
        screen.show("button_start", ready);
        screen.enable("button_start", !this.starting && !watch.pending);
        screen.show("button_practice", waiting && !ready && !watch.own);
        screen.show("group_my_result", this.inGame && me?.state === OUT && !practising);
        screen.enable("my_result_button_practice", !watch.own);
        screen.show("button_practice_stop", practising);
        screen.show("button_exit", !practising && !reserve);
        screen.enable("button_exit", !plays);
        screen.show("button_exit_reserve", reserve && !this.leaving);
        screen.show("button_exit_cancel", reserve && this.leaving);
        screen.show("group_map_wnd", host && this.mapsOpen);
        screen.enable("button_mapselect", host);
        if (!screen.get("group_map").hidden) {
            screen.show("map_bossman", !host);
            screen.show("map_back", host);
            if (host) this.mapList ??= new MapList(this);
            if (this.mapList) this.mapList.element.hidden = !host;
            if (host) this.mapList.select();
        }
        for (const team of TEAMS) screen.enable(`button_team${team}`, waiting);
    }

    setLeaving(leaving) {
        this.leaving = leaving;
        this.say(leaving ? WILL_LEAVE : WILL_STAY);
        this.drawButtons();
    }

    leave() {
        this.channel.send("Room_ExitRoomToS", { member: this.lobby.name });
    }

    press(event) {
        const { target, code, ctrlKey } = event;
        if (ctrlKey && code === "KeyS") {
            this.askToStart();
            return event.preventDefault();
        }
        if (target.matches("input")) return;
        if (code === "Enter") return this.screen.get("chat_edit").focus();
        if (code === "Space" && !this.play) this.askToStart();
        if (this.keys.press(event)) event.preventDefault();
        else if (code === "KeyG" && !event.repeat) this.choose({ ghost: !options.ghost });
    }

    // ---- Before a game

    wait() {
        this.drawButtons();
        this.drawNumbers();
        this.drawNext(0);
        this.drawLimit(holdLimit(this.rules, this.lobby.day?.hold));
        this.previews[0](null);
    }

    get maps() {
        return this.lobby.pack.maps[this.rules[0]] ?? [];
    }

    /** Only the host does. A map's number is its place after the kinds of random maps. */
    chooseMap(place) {
        if (!this.isHost || this.inGame || this.starting) return;
        const count = RANDOM_MAPS.length + this.maps.length;
        this.mapPlace = (place + count) % count;
        this.screen.tile("map_wnd_title_noitem", this.mapPlace);
        this.sendMap();
    }

    sendMap() {
        const place = this.mapPlace;
        this.send("Room_OrderTypeMapSetTetrisToS",
                  { place, random: place < RANDOM_MAPS.length ? place : 0, _3: 1 });
    }

    showMap(name, random) {
        this.map = name;
        this.random = random;
        const index = this.maps.findIndex((map) => map.name === name);
        this.mapPlace = random || (index < 0 ? 0 : RANDOM_MAPS.length + index);
        this.screen.tile("map_wnd_title_noitem", this.mapPlace);
        this.mapList?.select();
        if (this.inGame) return;
        for (const member of this.members) {
            if (member && !(member === this.me && this.practising)) this.clear(member);
        }
    }

    /** A field as it is before a game. */
    clear(member) {
        const { board, field } = member, { element, name } = board.items.random;
        field.fill(this.random ? [] : this.cellsOf(this.map));
        board.draw(field);
        element.hidden = !this.random;
        this.screen.tile(name, Math.max(this.random - 1, 0));
    }

    cellsOf(map) {
        return this.maps.find(({ name }) => name === map)?.cells ?? [];
    }

    /** The name of the map to play on: a random one is chosen now. */
    pickMap() {
        const kinds = RANDOM_MAPS[this.random];
        if (!kinds.length) return this.map;
        const maps = this.maps.filter(({ kind }) => kinds.includes(kind));
        return maps[Math.floor(Math.random() * maps.length)].name;
    }

    get players() {
        return this.members.filter((one) => one && !this.watch.watches(one.seat));
    }

    askToStart() {
        if (!this.isHost || this.inGame || this.play || this.starting || this.watch.pending) return;
        if (this.players.length < 2) return;
        const teams = new Set(this.players.map(({ team }) => team));
        if (teams.size > 1 && teams.has(0) || teams.size === 1 && !teams.has(0)) {
            return this.say(WRONG_TEAMS);
        }
        this.starting = true;
        this.drawButtons();
        this.send("Room_OrderTypeLetsGameStartTetris", {
            map: this.pickMap(), place: this.mapPlace, random: this.random,
            players: this.members.map((member) => member?.member ?? ""),
            teams: this.members.map((member) => member?.team ?? 0),
        });
    }

    // ---- A game

    start({ map, players, teams, place, random }) {
        this.hideResult();
        if (this.practising) this.finish();
        Object.assign(this, { inGame: true, starting: false, void: false, mapsOpen: false,
                              mapPlace: place, random, map });
        this.watch.waiting = 0;
        this.screen.show("group_nextclose_ani", false);
        for (const [seat, member] of this.members.entries()) {
            if (!member) continue;
            const plays = players.includes(member.member);
            Object.assign(member, { state: plays ? PLAYING : WAITING, team: teams[seat],
                                    lines: 0, combo: 0, rank: undefined, figures: null, change: 0 });
            member.field.fill(plays ? this.cellsOf(map) : []);
            member.board.draw(member.field);
            member.board.items.random.element.hidden = true;
            member.plate.show("rank", false);
        }
        this.say(STARTED);
        this.drawPlates();
        this.participants = this.playing;
        this.checkTimer = setTimeout(() => {
            if (this.isHost) this.send("Room_OrderTypeGameInfoToS");
        }, 3000);
        if (this.me.state === PLAYING) this.begin();
        this.drawButtons();
    }

    /** A game alone while one waits. Nobody else hears of it. */
    practise() {
        const { me } = this;
        if (this.play || me.state === PLAYING || this.watch.own || this.starting) return;
        this.hideResult();
        this.practising = true;
        const field = new Field();
        field.fill(this.cellsOf(this.pickMap()));
        me.board.draw(field);
        me.board.items.random.element.hidden = true;
        this.say(PRACTICE);
        this.begin(field);
        this.drawButtons();
    }

    /** The countdown and the player's own game. */
    begin(field = this.me.field) {
        const useful = this.lobby.day;
        this.me.board.prepare();
        this.screen.show("group_nextclose_ani", false);
        this.play = new Play(field, this.events, holdLimit(this.rules, useful?.hold));
        this.time = 0;
        this.countdown = COUNTDOWN;
        this.shut = useful?.next ? Infinity : SHUT_AFTER;
        this.last = performance.now();
        ticks.onmessage = () => this.tick(performance.now());
        ticks.postMessage(true);
        this.open = NEXT;
        this.drawHold();
        this.drawNumbers();
        this.screen.items.hsv_start.animation.play(0, 1);
        sound("start");
        this.startMusic();
    }

    /** The first draw of a visit plays the sixth slot; later ones are random (0x4b8e40). */
    startMusic() {
        const slot = this.musicOverride ? 5 : Math.floor(Math.random() * MUSIC.game.length);
        this.musicOverride = false;
        playMusic(MUSIC.game[slot]);
    }

    tick(now) {
        if (!this.play) return;             // a worker tick can arrive after the result
        const time = now - this.last;
        this.last = now;
        if (this.countdown > 0) {
            this.countdown -= time;
            if (this.countdown > 0) return;
            this.report("RoomOrderTypePostGameStartTetris");
            this.play.begin();
            return;
        }
        this.time += time;
        if (this.shut > 0 && (this.shut -= time) <= 0) this.shutNext();
        this.keys.update(time);
        if (this.play?.update(time, this.keys.softDrop())) sound("softdrop");
        this.drawTime();
    }

    act(action) {
        if (!this.play || this.countdown > 0) return;
        const done = this.play.act(action);
        const name = done ? DONE[action] : FAILED[action];
        if (name) sound(name);
        return done;
    }

    /** What happens in the player's own game. */
    get events() {
        const { me } = this;
        return {
            moved: () => this.drawPiece(),
            next: () => this.drawNext(),
            held: () => this.drawHold(),
            landed: (piece, landing) => this.landed(me, piece, landing),
            stuck: (piece) => {
                if (piece) this.report("Room_OrderTypePolyMinoPutPieceTetris", wire(piece));
                this.finish();
            },
        };
    }

    landed({ board }, piece, { rows, lines, spin, combo, kind }) {
        const { field } = this.play;
        this.report("Room_OrderTypePolyMinoPutTetris", wire(piece));
        board.showLanded(piece, rows);
        sound(rows ? "harddrop" : "lockdown");
        field.remove(lines);
        board.draw(field);
        if (kind !== NOTHING) {
            board.showLines(lines, kind, piece.top);
            sound(CLEARED[kind][1]);
            this.report("Room_OrderTypeCheckCollapseTetris", { _1: kind, _2: Number(!!spin) });
        }
        const players = this.playing.length, seconds = this.time / 1000;
        this.attack(sent(kind, players, seconds), kind);
        if (combo > 1) board.showCombo(combo - 1);
        if (combo > 1) sound(`combo_0${Math.min(combo - 1, 8)}`);
        if (combo > 2) {
            const more = sentByCombo(combo, players, seconds);
            this.report("Room_OrderTypeComboTetris", { _1: combo - 1, _2: more });
            this.attack(more, BY_COMBO);
        }
        if (this.practising) this.raiseLevel(this.play.tally.lines);
        else {
            this.me.combo = this.play.tally.combo;
            this.addLines(this.me, lines.length);
        }
        this.warn();
        this.drawNumbers();
    }

    /** The level goes by the player with the most lines. */
    addLines(member, lines) {
        member.lines += lines;
        if (!this.practising) this.raiseLevel(member.lines);
    }

    raiseLevel(lines) {
        const level = levelOf(lines);
        if (!this.play || level <= this.play.level) return;
        this.play.level = level;
        this.me.board.showLevel();
        sound("Levelup");
        this.drawNumbers();
    }

    attack(lines, kind) {
        if (!lines) return;
        this.play.tally.sent += lines;
        this.report("Room_OrderTypeGarbageSendTetris",
                  { _1: lines, _2: Math.floor(Math.random() * 10), _3: kind });
    }

    /** Lines from another player, unless it is one of the same team. */
    attacked(from, lines, hole) {
        const { me, play } = this;
        if (from === me || !lines || me.state !== PLAYING || !play) return;
        if (from.team && from.team === me.team) return;
        this.report("Room_OrderTypeLineUpTetris", { _2: this.seat, _3: hole, _4: lines });
        play.rise(lines, hole);
        me.board.draw(me.field);
        sound("lineattacked");
        this.warn();
    }

    warn() {
        if (!this.play) return;
        const { field } = this.play;
        let column = 0;
        while (column < 10 && !field.at(column, 4)) column++;
        this.me.board.warn(column < 10);
        warn(column < 10);
    }

    /** The player's own game is over; the others hear how it was. */
    finish() {
        if (!this.play) return;
        const { lines, sent: attacks, tetrises, spins, combo } = this.play.tally;
        const minutes = Math.max(this.time, 1) / 60000;
        this.stopPlay();
        this.report("Room_OrderTypeIWillDieTetris", {
            out: 1, lines, tetrises, tspins: spins, max_combo: combo, attack_lines: attacks,
            time: Math.round(this.time), speed: lines / minutes, attack_speed: attacks / minutes,
        });
        if (!this.practising) return;
        this.practising = false;
        this.say(PRACTICE_OVER);
        if (this.inGame) this.me.board.draw(this.me.field);
        else this.clear(this.me);
        this.wait();
        playMusic(MUSIC.waiting);
    }

    stopPlay() {
        this.play = null;
        this.keys.releaseAll();
        ticks.postMessage(false);
        this.screen.items.hsv_start.animation.stop();
        this.drawPiece();
        this.me?.board.warn(false);
        warn(false);
    }

    isOut(member, figures) {
        if (member.state !== PLAYING) return;
        Object.assign(member, { state: OUT, figures });
        const { playing } = this;
        if (figures.out && playing.length) {
            member.field.cells.forEach((cell, at, cells) => cells[at] = cell && GREY);
            member.board.draw(member.field);
            sound("retire");
        }
        if (member === this.me) this.drawPersonal();
        this.drawButtons();
        this.judge();
    }

    rank(member, rank) {
        if (rank >= SEATS.length || member.rank === rank) return;
        member.rank = rank;
        member.plate.tile("rank", rank);
        member.plate.show("rank", true);
        if (member === this.me) this.send("Room_OrderTypeRankOfMeTetris", { rank });
    }

    /** The last one in, or the last team, has won. */
    judge() {
        const { me, playing } = this;
        if (!this.inGame || !this.participants) return;
        const sides = new Set(playing.map((one) => one.team || one));
        for (const one of this.participants) {
            if (one.state !== OUT || one.rank !== undefined || sides.has(one.team)) continue;
            if (this.members[one.seat] === one) this.rank(one, sides.size);
        }
        if (!playing.length && this.isHost && this.participants.every((one) => one.team)) {
            const lines = this.participants.reduce((sum, one) => sum + (one.figures?.lines ?? 0), 0);
            if (lines <= this.participants.length) this.send("Room_OrderTypeAbnormalEndTetris");
        }
        if (me?.state !== PLAYING || !this.play) return;
        if (playing.some((one) => one !== me && !(one.team && one.team === me.team))) return;
        this.finish();
    }

    end(reports) {
        clearTimeout(this.checkTimer);
        if (this.practising) this.finish();
        this.inGame = false;
        this.participants = null;
        this.watch.waiting = 0;
        this.say(ENDED);
        // A server result can arrive before the local player finishes.
        // Tet4 also stops the board alarm in the result handler (0x579ecf).
        this.stopPlay();
        for (const member of this.members) if (member) {
            const report = reports.find(({ member: name }) => name === member.member);
            member.state = WAITING;
            if (!report) continue;
            member.change = signed(report.rating_after - report.rating);
            Object.assign(member, { rating: report.rating_after, grade: report.grade_after,
                                    grade_name: report.grade_name });
        }
        this.drawPlates();
        if (this.void || reports.some((row) => row.void)) {
            this.say(5716);
            this.hideResult();
        } else this.showResult(reports);
        this.void = false;
        playMusic(MUSIC.waiting);
        if (this.leaving) return this.leave();
        this.wait();
    }

    // ---- The board at the end of a game, the winner first

    drawPersonal() {
        const { figures, change } = this.me;
        if (!figures) return;
        const show = (name, number, length, first = 1) => {
            const value = String(Math.min(Math.trunc(number), 10 ** length - 1)).padStart(length, "0");
            for (let at = 0; at < length; at++) {
                this.screen.tile("my_result_" + name + (first + at), Number(value[at]));
            }
        };
        show("speed_", figures.speed * 100, 5, 0);
        show("attackspeed_", figures.attack_speed * 100, 5, 0);
        show("tetris_", figures.tetrises, 3);
        show("combo_", figures.max_combo, 2);
        show("tspin_", figures.tspins, 3);
        show("level", Math.abs(change), 3);
        this.screen.show("my_result_+", change >= 0);
        this.screen.show("my_result_-", change < 0);
    }

    showResult(reports) {
        const { screen } = this, own = reports.find(({ member }) => member === this.lobby.name);
        for (let row = 1; row <= 6; row++) {
            const report = reports[row - 1], add = 6 * (row - 1);
            for (const name of [`rank_${row}`, `team_${row}`, `group_result_emblem${row}`,
                                `group_gauge_${row}`]) screen.show(name, !!report);
            for (const [name, text] of Object.entries(RESULT)) {
                const at = name === "tp" ? row + 6 : row;
                screen.text(`${name}_${at}`, report ? text(report) : "");
            }
            if (!report) continue;
            screen.tile(`rank_${row}`, report.rank - 1);
            screen.show(`team_${row}`, report.team > 0);
            screen.tile(`team_${row}`, Math.max(report.team - 1, 0));
            screen.get(`rating_${row}`).style.opacity = report.left ? 0.5 : 1;
            this.drawChange(row, report.rating_after - report.rating);
            const { gender } = this.lobby.members.get(report.member) ?? {};
            this.lobby.drawEmblem(screen.get(`group_result_emblem${row}`),
                { emblem: report.emblem || undefined, grade: report.grade_after, gender }, "xs");
        }
        const place = reports.indexOf(own), box = screen.items.result_mebox;
        if (own) {
            box.element.style.top = `${place * 38 + 104}px`;
            box.animation.play(0, 0);
            screen.items.ef_winlose.animation.play(own.rank === 1 ? "ani_win" : "ani_lose", 1);
            sound(own.rank === 1 ? "TE_BG_win1" : "TE_BG_lose1");
        }
        screen.show("group_level_txt");
        screen.show("group_result");
        this.resultTimer = setTimeout(() => this.hideResult(), RESULT_TIME);
        screen.click("group_result", () => this.hideResult());
    }

    hideResult() {
        clearTimeout(this.resultTimer);
        this.screen.items.result_mebox.animation.stop();
        this.screen.items.ef_winlose.animation.stop();
        this.screen.show("group_result", false);
        if (this.inGame) return;
        for (const member of this.members) if (member) {
            member.plate.show("rank", false);
            this.clear(member);
        }
    }

    /** The change of the rating in three digits, green or red. */
    drawChange(row, change) {
        const { screen } = this, up = change >= 0, digits = Math.abs(change);
        const signs = [], numbers = { plus: [], minus: [] };
        for (const item of screen.within(screen.items[`group_gauge_${row}`])) {
            const [, number, kind] = /^rating_(number_)?(plus|minus)/.exec(item.name) ?? [];
            if (number) numbers[kind].push(item.name);
            else if (kind) signs.push([item.name, kind]);
            else item.element.hidden = true;
        }
        for (const [name, kind] of signs) screen.show(name, (kind === "plus") === up);
        for (const kind of ["plus", "minus"]) for (const [at, name] of numbers[kind].entries()) {
            screen.show(name, (kind === "plus") === up);
            screen.tile(name, Math.floor(digits / 10 ** (2 - at)) % 10);
        }
    }

    // ---- The player's own panel

    drawPiece() {
        const { play, me } = this, piece = play?.piece;
        me?.board.drawPiece(piece, piece && options.ghost ? play.field.landing(piece) : undefined);
    }

    /** Canvases for the held piece and the next ones, each with its place in the middle. */
    makePreviews() {
        const { screen } = this, group = screen.get("group_my_game_info");
        const [groupX, groupY] = screen.items.group_my_game_info.at;
        return PREVIEWS.map(([left, top, width, height, size]) => {
            const canvas = canvasOf(width, height), context = canvas.getContext("2d");
            canvas.style.left = `${left + this.screen.items.group_field_matrix_main.at[0] - FIELD_LEFT - groupX}px`;
            canvas.style.top = `${top - groupY}px`;
            group.append(canvas);
            return (type, grey) => {
                context.clearRect(0, 0, width, height);
                if (type === null || type === undefined) return;
                const cells = [...cellsOf(new Piece(type).box)];
                const [columns, rows] = [0, 1].map((axis) => cells.map((cell) => cell[axis]));
                const x = Math.min(...columns), y = Math.min(...rows);
                const across = Math.max(...columns) - x + 1, down = Math.max(...rows) - y + 1;
                for (const [column, row, cell] of cells) {
                    drawBlock(context, grey ? GREY : cell, size,
                              Math.trunc((width - size * across) / 2) + size * (column - x),
                              Math.trunc((height - size * down) / 2) + size * (row - y));
                }
            };
        });
    }

    /** The first `count` of the next pieces, or as many as last time. */
    drawNext(count = this.open) {
        this.open = count;
        const [, ...next] = this.previews;
        next.forEach((preview, at) => preview(at < this.open ? this.play?.queue[at] : null));
    }

    shutNext() {
        this.drawNext(OPEN_NEXT);
        this.screen.show("group_nextclose_ani");
        for (const at of [0, 1, 2, 3]) {
            this.screen.items[`hsv_close${at}`].animation.play(0, 1, { stay: true });
        }
        sound("next");
    }

    drawHold() {
        const { held, holds } = this.play, left = holds.most - holds.used;
        this.previews[0](held, left <= 0);
        this.drawDigits("hold_num", 4, holds.used);
        this.drawLimit(holds.most);
    }

    drawLimit(most) {
        this.screen.tile("hold_limit", most === NEVER ? NO_LIMIT : HOLD_LIMITS.indexOf(most));
    }

    /** TP, today's and all of them, and the Happy Cubes. */
    drawPoints() {
        const { points = 0, cubes = 0, day: { tp = 0, tp_goal: goal } } = this.lobby;
        const digits = (count) => Array.from({ length: count }, (_, at) => at || "");
        const show = (name, value, count) => {
            const text = String(Math.min(value, 10 ** count - 1)).padStart(count);
            digits(count).forEach((number, at) => {
                this.screen.show(name + number, text[at] !== " ");
                this.screen.tile(name + number, Number(text[at]));
            });
        };
        show("point_todaynum", tp, 6);
        show("point_totalnum", points, 6);
        show("happyc_num", cubes, 3);
        const { element, size } = this.screen.items.point_500progressive;
        element.style.width = `${goal ? Math.min(tp / goal, 1) * size[0] : 0}px`;
    }

    drawNumbers() {
        this.drawDigits("my_number_line", 3, this.play?.tally.lines ?? 0);
        this.drawDigits("my_number_speed_level", 2, (this.play?.level ?? 0) + 1);
        if (!this.play) this.drawDigits("hold_num", 4, 0);
        this.drawTime();
    }

    drawTime() {
        const seconds = Math.floor((this.time ?? 0) / 1000);
        if (seconds === this.shownSeconds) return;
        this.shownSeconds = seconds;
        const digits = [seconds / 600, seconds / 60 % 10, seconds % 60 / 10, seconds % 10];
        digits.forEach((digit, at) => this.screen.tile(`my_number_time${at}`, Math.floor(digit)));
    }

    /** A number in tiles, without zeros before it. */
    drawDigits(name, count, value) {
        const text = String(value).padStart(count);
        for (let at = 0; at < count; at++) {
            this.screen.show(`${name}${at}`, text[at] !== " ");
            if (text[at] !== " ") this.screen.tile(`${name}${at}`, Number(text[at]));
        }
    }
}

// ---- What the drawing goes by

const PLAYER = "v4e";                       // a role in the room
const MUSIC = {
    waiting: "te_bg_daegi",
    // The nineteen slots of Tet4's multiplayer draw, including four single-player tracks.
    game: [
        "te_bg_multi_03_togettetris_mr", "te_bg_multi_05_rollingblocks", "te_bg_multi_07_goodtime_ar",
        "te_bg_multi_08_changethegame_mr", "te_bg_multi_09_step_mr", "te_bg_multi_10_kalinka",
        "te_bg_multi_11_fillmeup_ar", "te_bg_multi_03_togettetris_ar",
        "te_bg_multi_01", "te_bg_multi_02", "te_bg_multi_03",
        "te_bg_single_02_fallingstar_mr", "te_bg_single_04_yayayaya_mr",
        "te_bg_single_06_katsusha", "te_bg_single_12_lastkiss_mr",
        "te_bg_multi_13_lonelytime", "te_bg_multi_14_fallingblocks",
        "te_bg_multi_15_karobayniki", "te_bg_multi_16_rollingblocks2",
    ],
};
const DONE = { left: "move", right: "move",
               clockwise: "rotate_right", counterclockwise: "rotate_left",
               hold: "hold" };
const FAILED = { left: "movefail", right: "movefail", hold: "holdfail",
                 clockwise: "movefail", counterclockwise: "movefail" };
const BOXES = { checkbox_ghost: "ghost", checkbox_effect: "effects", checkbox_bgm: "music",
                checkbox_rota: "reverse" };
const SLIDERS = { slide_bgm: "musicVolume", slide_effect: "effectsVolume" };
const TABS = { tab_tip: "group_tip", tab_option: "group_option", tab_map: "group_map",
               tab_keysetting: "group_keysetting" };
const HIDDEN = [
    "button_start", "button_practice", "button_practice_stop", "button_exit_reserve",
    "button_exit_cancel", "group_result", "group_my_result", "group_nextclose_ani",
    "group_collapsedline_ani", "selfexe_ani", "group_happycube", "group_map_wnd",
    "group_item_effect", "my_item_decr", "0224_tpacktopbtn", "button_invite_friend",
    "point_tp_todaynoti", "happyc_effect_f",
];
const FIELD_LEFT = 418;                     // in the room; the places below go by it
// [x, y, width, height, size of a block]: the held piece, then the next ones
const PREVIEWS = [[319, 279, 67, 47, 12], [667, 105, 83, 111, 16], [676, 226, 67, 46, 12],
                  [676, 287, 67, 46, 12], [676, 348, 67, 46, 12], [676, 409, 67, 46, 12],
                  [676, 470, 67, 46, 12]];
const RESULT = {                            // the texts of a row at the end
    id: ({ member }) => member, level: ({ grade_name }) => grade_name,
    rating: ({ rating_after }) => rating_after, speed: ({ speed }) => speed.toFixed(1),
    attackline: ({ attack_lines }) => attack_lines, combo: ({ max_combo }) => max_combo,
    attackspeed: ({ attack_speed }) => attack_speed.toFixed(1), tp: ({ tp }) => `+${tp}`,
};

const signed = (number) => number > 0 ? `+${number}` : number;
const format = (text, ...values) => text.replace(/%[ds]/g, () => values.shift());
/** A piece in a message; its place can be less than nothing. */
const wire = ({ type, box, left, top }) => ({ _1: type, _2: box, _3: left >>> 0, _4: top >>> 0 });
const pieceOf = ({ _2: box, _3: left, _4: top }) => ({ box, left: left | 0, top: top | 0 });

/** A player's name, grade and number under the field, by short names. */
function plate(screen, group) {
    const items = Object.fromEntries(Object.entries({
        player_info: "group_player_info", teampad: "teampad", number: "pos_",
        emblem: "group_gamer_emblem", grade: "level_", rating: "rating_", name: "id_",
        title: "title_", host: "hostmark", rank: "rank_",
    }).map(([key, name]) => [key, screen.find(group, name)]));
    const keep = new Set(Object.values(items));
    for (const item of screen.within(screen.items[group])) {
        if (!keep.has(item) && item.type !== "Group") item.element.hidden = true;
        if (item.type === "Group") item.element.hidden = item.name.startsWith("superhost");
    }
    items.rank.element.hidden = true;
    return {
        element: (key) => items[key].element,
        show: (key, shown) => items[key].element.hidden = !shown,
        tile: (key, index) => screen.tile(items[key].name, index),
        text: (key, text) => write(items[key].element, text),
    };
}
