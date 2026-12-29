// A room: its players and their fields, the chat, and the games that are played there. Each
// player's client plays that player's own game and tells the others what happens in it.

import { canvasOf, drawBlock } from "./blocks.js";
import { Board, GREY } from "./board.js";
import { Keys } from "./keys.js";
import { openKeys } from "./keys-window.js";
import { write } from "./language.js";
import { MapList, RANDOM_NAMES, randomPlaces } from "./maps.js";
import {
    SHADOW_DELAY, SHADOW_PRACTICE_LIMIT, SHADOW_TIME_LIMIT, SurvivalPatterns, SurvivalTimer,
    chooseLineUpVariant, countTargets, gageInfoFields, gageSeat, iAmClearFields, isTargetCell,
    lineUpFields, paintingCanEnd, paintingPercent, paintingStatsOfField, parseGageInfo,
    patternRows, shadowEndFields, skipCountFields,
} from "./modes.js";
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
    constructor(pack, lobby, layout = pack.screens.room, seats = SEATS, roomOptions = "") {
        this.lobby = lobby;
        this.modeLetter = roomOptions?.[0] ?? "N";
        this.screen = new Screen(pack, layout);
        this.boards = seats.map((at) => new Board(
            this.screen, at ? `group_field_sub${at}` : "group_field_main", !at));
        if (this.modeLetter === "R" || this.modeLetter === "H") {
            this.boards.forEach((board, at) => {
                const group = at ? `group_field_sub${at}` : "group_field_main";
                const remode = this.screen.find(group, "remode_random_map");
                if (remode) board.items.random = remode;
            });
        }
        if (this.modeLetter === "H") {
            for (const name of ["my_number_time4", "my_number_time5", "my_number_time6",
                                "my_number_time7", "my_number_time_ef"]) {
                if (name in this.screen.items) this.screen.show(name, false);
            }
        }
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
                              inGame: false, practising: false, leaving: false, mapsOpen: false,
                              patterns: new SurvivalPatterns(), race: null, painting: null,
                              timer: null, frozen: false });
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
        if (this.modeLetter === "R" || this.modeLetter === "H") {
            this.map = this.lobby.pack.texts[174];
            this.mapPlace = 0;
            this.random = 1;
            this.showMap(this.map, this.random);
        } else if (this.modeLetter === "S") {
            this.map = this.lobby.pack.texts[181];
            this.mapPlace = 0;
            this.random = 1;
            this.showMap(this.map, this.random);
        }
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
            Room_OrderTypeMapSetTetris: (message) => this.setPattern(message),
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
                let targets = 0;
                if (this.modeLetter === "R") {
                    for (const row of rows) {
                        if (row < 0 || row >= ROWS) continue;
                        for (let column = 0; column < 10; column++) {
                            if (isTargetCell(who.field.at(column, row))) targets++;
                        }
                    }
                }
                who.field.remove(rows);
                who.board.draw(who.field);
                who.board.showLines(rows, kind);
                this.addLines(who, rows.length);
                if (targets && this.race) {
                    if (who.remaining !== undefined) {
                        who.remaining = Math.max(0, who.remaining - targets);
                    }
                    if (this.race.teamMode && who.team) {
                        for (const member of this.participants ?? []) {
                            if (member.team === who.team) member.remaining = who.remaining;
                        }
                    }
                    if (who.cleared !== undefined) who.cleared += targets;
                    this.drawRace();
                }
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
            Room_OrderTypeLineUpTetris: (message) => {
                if (this.modeLetter === "S") return this.survivalLineUp(message);
                const { _2: seat, _3: hole, _4: lines } = message;
                if (seat === this.seat || !member(seat)) return;
                const { field, board } = member(seat);
                for (let line = 0; line < lines; line++) field.rise(hole);
                board.draw(field);
            },
            Room_OrderTypeIAmClearTetris: (message) => this.somebodyFinished(message),
            Room_OrderTypeGageInfoTetris: (message) => this.receiveGage(message),
            Room_OrderTypeMapUpdateTetris: ({ seat, map }) => this.mapUpdate(seat, map),
            RoomOrderTypeSetSkipCountTetris: ({ seat, _1: count }) => this.setSkipCount(seat, count),
            RoomOrderTypeShadowEndTetris: ({ seat }) => this.shadowEnd(seat),
            RoomOrderTypeShadowTimeoverTetris: () => this.shadowTimeover(),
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
        this.modeLetter = rules[0] ?? this.modeLetter;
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
        if ("button_gameend" in screen.items) screen.click("button_gameend", () => this.paintingEnd(true));
        for (const team of TEAMS) screen.click(`button_team${team}`, () => {
            this.send("Room_OrderTypeChangeTeamTetris", { team });
        });
        const edit = screen.get("chat_edit");
        edit.value = "";
        edit.onkeydown = ({ key, isComposing }) => {
            if (key !== "Enter" || isComposing) return;
            if (edit.value.trim()) this.channel.send("Chatting_ChatStringToS",
                { role: PLAYER, member: this.lobby.name, k41e: edit.value.trim() });
            edit.value = "";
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
        if (this.modeLetter === "H" && this.play && this.countdown <= 0) {
            if (code === "Digit6" && !event.repeat) {
                this.skipPiece();
                return event.preventDefault();
            }
            if (code === "F1" && !event.repeat) {
                this.paintingEnd(false);
                return event.preventDefault();
            }
        }
        if (this.keys.press(event)) event.preventDefault();
        else if (code === "KeyG" && !event.repeat) this.choose({ ghost: !options.ghost });
    }

    // ---- Before a game

    wait() {
        if (this.modeLetter === "H") {
            this.setGameEnd(false);
            this.screen.items.hsv_skip?.animation?.stop();
            this.painting = null;
            this.frozen = false;
            this.updatePaintingUI();
        } else if (this.modeLetter === "S") {
            this.timer = null;
            this.showSurvivalTimer(false);
        } else if (this.modeLetter === "R") {
            this.race = null;
            const bar = this.screen.items.progressive_R_guage;
            if (bar) bar.element.style.height = "0px";
        }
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
        const count = randomPlaces(this.modeLetter) + this.maps.length;
        this.mapPlace = (place + count) % count;
        this.screen.tile("map_wnd_title_noitem", this.mapPlace);
        this.sendMap();
    }

    /** The random kinds of a map place: N/Y 0..3, Race/Shadow 1..4, Survival 1 (all). */
    get randomKind() {
        const place = this.mapPlace;
        if (this.modeLetter === "S") return place === 0 ? 1 : 0;
        if (this.modeLetter === "R" || this.modeLetter === "H") return place < 4 ? place + 1 : 0;
        return place < RANDOM_MAPS.length ? place : 0;
    }

    sendMap() {
        this.send("Room_OrderTypeMapSetTetrisToS",
                  { place: this.mapPlace, random: this.randomKind, _3: 1 });
    }

    showMap(name, random) {
        this.map = name;
        this.random = random;
        const index = this.maps.findIndex((map) => map.name === name);
        const places = randomPlaces(this.modeLetter);
        if (this.modeLetter === "R" || this.modeLetter === "H" || this.modeLetter === "S") {
            this.mapPlace = index >= 0 ? places + index : random > 0 ? random - 1 : 0;
        } else this.mapPlace = random || (index < 0 ? 0 : places + index);
        const title = {
            R: "map_wnd_title_race", S: "map_wnd_title_survival", H: "map_wnd_title_shadow",
        }[this.modeLetter] ?? "map_wnd_title_noitem";
        this.screen.tile(title, this.mapPlace);
        this.screen.tile("map_wnd_title_noitem", this.mapPlace);
        this.mapList?.select();
        if (this.modeLetter === "S" && !random && index >= 0) {
            const cells = this.patterns.generate(index + 1, 0);
            if (this.isHost && cells) {
                this.send("Room_OrderTypeMapSetTetris", {
                    seat: this.seat, name, cells: Array.from(cells), random: 0, _4: 1, _5: 1,
                });
            }
        }
        if (this.inGame) return;
        for (const member of this.members) {
            if (member && !(member === this.me && this.practising)) this.clear(member);
        }
    }

    /** Room_OrderTypeMapSetTetris: the host's Survival pattern cells, relayed to everyone. */
    setPattern({ name, cells }) {
        if (this.modeLetter !== "S") return;
        this.patterns.store(name, cells, this.maps);
        if (!this.inGame) {
            for (const member of this.members) {
                if (member && this.map === name && !(member === this.me && this.practising)) {
                    this.clear(member);
                }
            }
        }
    }

    /** A field as it is before a game. */
    clear(member) {
        const { board, field } = member, mode = this.modeLetter;
        if (mode === "H") {
            const cells = this.random ? [] : this.cellsOf(this.map);
            field.fill([]);
            board.setTarget(cells);
            board.draw(field);
        } else {
            const cells = this.random ? [] : this.cellsOf(this.map);
            field.fill(cells);
            board.setTarget(null);
            board.draw(field);
        }
        const random = board.items.random;
        if (random) {
            random.element.hidden = !this.random;
            this.screen.tile(random.name, Math.max(this.random - 1, 0));
        }
    }

    cellsOf(map) {
        if (this.modeLetter === "S") return this.patterns.cellsOf(map, this.maps) ?? [];
        return this.maps.find(({ name }) => name === map)?.cells ?? [];
    }

    /** The maps of a random kind. Race and Shadow use the map level (0, 1, 2). */
    randomMaps(kind) {
        const mode = this.modeLetter;
        if (mode === "S") return this.maps;
        if (mode === "R" || mode === "H") {
            if (kind === 1) return this.maps;
            const maps = this.maps.filter((map) => map.level === kind - 2);
            return maps.length ? maps : this.maps;
        }
        const kinds = RANDOM_MAPS[kind];
        if (!kinds?.length) return [];
        return this.maps.filter(({ kind: value }) => kinds.includes(value));
    }

    /** The name of the map to play on: a random one is chosen now. */
    pickMap() {
        const mode = this.modeLetter;
        if (mode === "S") {
            if (!this.random) return this.map || this.maps[0]?.name;
            return this.maps[Math.floor(Math.random() * this.maps.length)]?.name ?? this.map;
        }
        if (mode === "R" || mode === "H") {
            if (!this.random) return this.map;
            const maps = this.randomMaps(this.random);
            return maps[Math.floor(Math.random() * maps.length)]?.name ?? this.map;
        }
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
        let map = this.pickMap(), place = this.mapPlace, random = this.random, cells = [];
        const mode = this.modeLetter;
        if (mode === "S") {
            let index = this.maps.findIndex(({ name }) => name === map);
            if (index < 0 && !random && place >= 1 && place <= this.maps.length) index = place - 1;
            if (index < 0 && this.maps.length) index = Math.floor(Math.random() * this.maps.length);
            if (index >= 0) {
                map = this.maps[index].name;
                place = index + 1;
                random = random ? 1 : 0;
                const generated = this.patterns.generate(place, 0);
                cells = Array.from(generated ?? this.patterns.cellsOf(map, this.maps) ?? []);
            }
        } else if (mode === "R" || mode === "H") {
            let index = this.maps.findIndex(({ name }) => name === map);
            if (index < 0) {
                const candidates = random ? this.randomMaps(random) : this.maps;
                const chosen = candidates[Math.floor(Math.random() * candidates.length)];
                if (chosen) {
                    map = chosen.name;
                    index = this.maps.indexOf(chosen);
                    if (!random) random = 1;
                }
            }
            if (index >= 0) place = 4 + index;
        }
        this.generatedCells = cells;
        this.send("Room_OrderTypeLetsGameStartTetris", {
            map, place, random, cells, _5: 1,
            players: this.members.map((member) => member?.member ?? ""),
            teams: this.members.map((member) => member?.team ?? 0),
        });
    }

    // ---- A game

    start({ map, players, teams, place, random, cells }) {
        this.hideResult();
        if (this.practising) this.finish();
        Object.assign(this, { inGame: true, starting: false, void: false, mapsOpen: false,
                              mapPlace: place, random, map });
        this.watch.waiting = 0;
        this.screen.show("group_nextclose_ani", false);
        const mode = this.modeLetter;
        if (mode === "S") {
            let pattern = cells?.length >= 200 ? Array.from(cells.slice(0, 200)) : null;
            if (!pattern) pattern = this.patterns.cellsOf(map, this.maps);
            if (!pattern || pattern.length < 200) {
                let index = this.maps.findIndex((one) => one.name === map);
                if (index < 0 && place >= 1) index = place - 1;
                pattern = index >= 0 ? Array.from(this.patterns.generate(index + 1, 0) ?? []) : [];
            }
            this.patterns.store(map, pattern, this.maps);
            this.mapCells = pattern;
        } else if (mode === "H" || mode === "R") {
            this.mapCells = this.cellsOf(map);
            if (!this.mapCells.length) {
                const chosen = this.pickMap();
                if (chosen && chosen !== map) this.mapCells = this.cellsOf(chosen);
            }
        } else this.mapCells = this.cellsOf(map);
        for (const [seat, member] of this.members.entries()) {
            if (!member) continue;
            const plays = players.includes(member.member);
            Object.assign(member, { state: plays ? PLAYING : WAITING, team: teams[seat],
                                    lines: 0, combo: 0, rank: undefined, figures: null, change: 0,
                                    skips: 0, shadowDone: false, shadowTimeover: false,
                                    finishAt: 0, endPressedAt: 0, remaining: 0, cleared: 0 });
            if (plays) {
                if (mode === "H") {
                    member.field.fill([]);
                    member.board.setTarget(this.mapCells);
                } else {
                    member.field.fill(this.mapCells);
                    member.board.setTarget(null);
                }
            } else {
                member.field.fill([]);
                member.board.setTarget(null);
            }
            member.board.draw(member.field);
            member.board.items.random.element.hidden = true;
            member.plate.show("rank", false);
        }
        this.say(STARTED);
        this.drawPlates();
        this.participants = this.playing;
        this.frozen = false;
        if (mode === "R") this.initRace();
        else if (mode === "S") this.initSurvival();
        else if (mode === "H") this.initPainting();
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
        const mode = this.modeLetter;
        let name = this.pickMap();
        if (mode === "S") {
            const index = this.maps.findIndex((map) => map.name === name);
            if (index >= 0) this.patterns.generate(index + 1, 0);
        }
        let cells = mode === "S" ? Array.from(this.cellsOf(name)) : this.cellsOf(name);
        if (mode === "R" || mode === "H") {
            if (!cells.length) { name = this.maps[0]?.name ?? name; cells = this.cellsOf(name); }
        }
        const field = new Field();
        if (mode === "H") {
            me.board.setTarget(cells);
            field.fill([]);
        } else {
            me.board.setTarget(null);
            field.fill(cells);
        }
        me.board.draw(field);
        me.board.items.random.element.hidden = true;
        this.say(PRACTICE);
        this.begin(field, { practice: true, name, cells });
        this.drawButtons();
    }

    /** The countdown and the player's own game. */
    begin(field = this.me.field, practice = null) {
        const useful = this.lobby.day, mode = this.modeLetter;
        this.me.board.prepare();
        this.screen.show("group_nextclose_ani", false);
        this.play = new Play(field, this.events, holdLimit(this.rules, useful?.hold),
                             { types: mode === "H" ? 11 : 7 });
        this.time = 0;
        this.countdown = COUNTDOWN;
        this.shut = useful?.next ? Infinity : SHUT_AFTER;
        this.last = performance.now();
        ticks.onmessage = () => this.tick(performance.now());
        ticks.postMessage(true);
        this.open = NEXT;
        if (practice) this.initPracticeMode(practice);
        if (mode === "S") this.showSurvivalTimer(true);
        if (mode === "H") this.updatePaintingUI();
        if (mode === "R" && !practice) this.sendGage();
        if (mode === "R" && practice) this.drawRace();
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
            if (this.modeLetter === "S" && this.timer) this.tickSurvival(time);
            if (this.countdown > 0) return;
            this.report("RoomOrderTypePostGameStartTetris");
            this.play.begin();
            return;
        }
        this.time += time;
        if (this.modeLetter === "H" && this.painting) {
            this.tickShadow(now);
            if (!this.play) return;
        }
        if (this.frozen) {
            this.drawTime();
            return;
        }
        if (this.shut > 0 && (this.shut -= time) <= 0) this.shutNext();
        this.keys.update(time);
        if (this.play?.update(time, this.keys.softDrop())) sound("softdrop");
        if (this.modeLetter === "S" && this.timer) this.tickSurvival(time);
        if (this.modeLetter === "R" && this.race) {
            if (this.practising && this.time >= 180000) this.finish();
        }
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
        const { field } = this.play, mode = this.modeLetter;
        let raceBlocks = 0;
        if (mode === "R" && lines.length) {
            for (const row of lines) {
                if (row < 0 || row >= ROWS) continue;
                for (let column = 0; column < 10; column++) {
                    if (isTargetCell(field.at(column, row))) raceBlocks++;
                }
            }
        }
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
        const ordinary = mode !== "R" && mode !== "S" && mode !== "H";
        if (ordinary) {
            const players = this.playing.length, seconds = this.time / 1000;
            this.attack(sent(kind, players, seconds), kind);
            if (combo > 2) {
                const more = sentByCombo(combo, players, seconds);
                this.report("Room_OrderTypeComboTetris", { _1: combo - 1, _2: more });
                this.attack(more, BY_COMBO);
            }
        }
        if (combo > 1) board.showCombo(combo - 1);
        if (combo > 1) sound(`combo_0${Math.min(combo - 1, 8)}`);
        if (this.practising) {
            if (mode === "S" && this.timer) this.timer.practiceLines += lines.length;
            this.raiseLevel(this.play.tally.lines);
        } else {
            this.me.combo = this.play.tally.combo;
            this.addLines(this.me, lines.length);
        }
        if (mode === "R" && this.race) this.raceCleared(raceBlocks);
        if (mode === "H" && this.painting && this.play) this.updatePainting();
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

    // ---- Race

    initRace(cells = this.mapCells) {
        this.mapCells = cells ?? [];
        const players = this.participants ?? [this.me];
        const teamMode = players.length > 0 && players.some((one) => one.team)
            && players.every((one) => one.team);
        const goal = countTargets(this.mapCells);
        let teamSize = 1;
        if (teamMode) {
            const counts = [0, 0, 0, 0];
            for (const one of players) if (one.team >= 1 && one.team <= 3) counts[one.team]++;
            teamSize = counts[1] || counts[2] || counts[3] || 1;
        }
        for (const member of players) {
            member.raceGoal = goal * (teamMode ? teamSize : 1);
            member.remaining = member.raceGoal;
            member.fieldTargets = goal;
            member.cleared = 0;
            member.raceFinished = false;
            member.finishAt = 0;
            member.rank = 1;
        }
        this.race = {
            goal, teamMode, total: this.me?.raceGoal ?? goal,
            sentClear: false, seat: 0, f0: 0, f2: 0,
        };
        this.drawRace();
    }

    raceCleared(removed) {
        const { race, me } = this;
        if (!race || !me || !removed) return;
        const key = race.teamMode ? me.team : me.seat;
        for (const member of this.participants ?? [me]) {
            if ((race.teamMode ? member.team : member.seat) !== key) continue;
            member.remaining = Math.max(0, member.remaining - removed);
        }
        me.cleared = (me.cleared ?? 0) + removed;
        me.fieldTargets = Math.max(0, (me.fieldTargets ?? race.goal) - removed);
        this.drawRace();
        if (me.remaining === 0) {
            if (this.practising) {
                this.finish();
                return;
            }
            if (!race.sentClear && this.play) {
                race.sentClear = true;
                this.report("Room_OrderTypeIAmClearTetris",
                            iAmClearFields(this.seat, me.cleared ?? 0, 1));
            }
        } else if (race.teamMode && me.fieldTargets === 0 && this.play) {
            me.fieldTargets = race.goal;
            this.report("Room_OrderTypeMapUpdateTetris", { seat: this.seat, map: "" });
        }
        this.sendGage();
    }

    sendGage() {
        if (this.modeLetter !== "R" || !this.race || !this.me || this.practising) return;
        const total = this.race.total ?? this.me.raceGoal ?? 0;
        this.send("Room_OrderTypeGageInfoTetris",
                  gageInfoFields(this.seat, total, this.me.remaining ?? total, this.me.team ?? 0));
    }

    receiveGage(message) {
        if (this.modeLetter !== "R") return;
        const { total, values } = parseGageInfo(message);
        const seat = gageSeat(values);
        if (seat < 0) return;
        const sender = this.members[seat];
        if (sender && sender.member === this.host && this.race) this.race.total = total;
        if (!this.race) return;
        this.drawRace(this.race.total, seat === this.seat ? values[seat] : undefined);
    }

    drawRace(total = this.race?.total, remaining = this.me?.remaining) {
        if (this.modeLetter !== "R" || !this.race) return;
        const { screen } = this;
        const bar = screen.items.progressive_R_guage;
        if (bar) {
            const whole = total || 0, left = remaining ?? whole;
            const fraction = whole > 0 ? Math.min(Math.max((whole - left) / whole, 0), 1) : 0;
            bar.element.style.overflow = "hidden";
            bar.element.style.height = `${Math.round(fraction * bar.size[1])}px`;
        }
        void remaining;
    }

    somebodyFinished(message) {
        if (this.modeLetter === "R") {
            if (!this.inGame) return;
            const { seat, _0: cleared, _2: flag } = message;
            const member = this.members[seat];
            if (member) { member.raceFinished = true; member.finishAt = this.time; }
            if (this.race) Object.assign(this.race, { seat, f0: cleared, f2: flag });
            if (this.me?.state === PLAYING && this.play) this.finish({ out: 0 });
        } else if (this.modeLetter === "H") {
            if (!this.inGame || !this.painting) return;
            for (const member of this.participants ?? []) {
                if (member.state !== PLAYING) continue;
                member.shadowDone = true;
                member.finishAt = this.time;
            }
            this.painting.finished = true;
            this.painting.finishAt = this.time;
            if (this.me?.state === PLAYING && this.play) this.finish({ out: 1 });
        }
    }

    mapUpdate(seat, map) {
        if (this.modeLetter !== "R" || !this.race || this.practising) return;
        if (this.me?.state !== PLAYING || !this.play) return;
        const member = this.members[seat];
        if (!member) return;
        if (member.remaining === 0) {
            this.report("Room_OrderTypeIAmClearTetris",
                        iAmClearFields(this.seat, this.me.cleared ?? 0, 1));
            return;
        }
        const cells = this.mapCells.length ? this.mapCells : this.cellsOf(this.map);
        if (member === this.me) {
            this.play.field.fill(cells);
            if (this.play.piece && !this.play.field.fits(this.play.piece)) {
                this.play.piece.top = this.play.field.landing(this.play.piece);
            }
            this.me.field.fill(cells);
            this.me.board.draw(this.me.field);
            this.drawPiece();
        } else {
            member.field.fill(cells);
            member.board.draw(member.field);
        }
        member.fieldTargets = this.race.goal;
        this.sendGage();
    }

    // ---- Survival

    initSurvival() {
        let index = this.maps.findIndex((one) => one.name === this.map);
        if (index < 0) index = Math.max((this.mapPlace || 1) - 1, 0);
        index = Math.min(Math.max(index, 0), 8);
        this.survival = { slot: index };
        this.patterns.current = index;
        this.timer = new SurvivalTimer();
        this.timer.reset();
        this.showSurvivalTimer(true);
    }

    showSurvivalTimer(shown) {
        const { screen } = this;
        if (screen.items.S_timerback) screen.show("S_timerback", shown);
        if (screen.items.S_timerimg) screen.show("S_timerimg", false);
        if (screen.items.S_timerani) {
            const animation = screen.items.S_timerani.animation;
            if (shown) { animation?.play(0, 0); } else animation?.stop();
        }
        if (screen.items.S_timeroutani && !shown) {
            screen.items.S_timeroutani.animation?.stop();
            screen.show("S_timeroutani", false);
        }
    }

    updateSurvivalMarker() {
        const item = this.screen.items.S_timerimg, marker = this.timer?.marker;
        if (!item) return;
        const shown = !!marker?.shown && !!this.play && !!this.timer;
        item.element.hidden = !shown;
        if (!shown) return;
        const relativeX = item.at[0] - 270, relativeY = item.at[1] - 56;
        item.element.style.left = `${relativeX + marker.x - 426}px`;
        item.element.style.top = `${relativeY + marker.y - 566}px`;
    }

    tickSurvival(time) {
        if (!this.timer || !this.survival || !this.play) return;
        const slot = this.survival.slot;
        const period = this.patterns.slots[slot]?.period ?? 1;
        const practice = !!this.practising;
        this.timer.update(time / 1000, {
            slot, practice, period,
            getSum: () => (this.participants ?? []).reduce((sum, one) => sum + (one.lines ?? 0), 0),
            getAlive: () => Math.max(this.playing.length, 1),
            onLineUp: (info) => this.survivalLineUpTrigger(info),
            onPulse: () => {
                const animation = this.screen.items.S_timeroutani?.animation;
                if (animation && !animation.running) animation.play(0, 1);
            },
            onLevel: () => {},
        });
        if (this.play && this.timer) this.updateSurvivalMarker();
    }

    survivalLineUpTrigger({ slot, level, period, practice }) {
        const state = this.patterns.slots[slot] ?? { flag: 0, variant: 0 };
        const variant = chooseLineUpVariant(slot, state);
        if (practice) {
            this.applySurvivalPattern(slot, variant, period);
            return;
        }
        if (!this.isHost) {
            const host = this.members.find((one) => one?.member === this.host);
            if (host && host.state === PLAYING) return;
            const lowest = [...this.playing].sort((one, other) => one.seat - other.seat)[0];
            if (lowest !== this.me) return;
        }
        this.report("Room_OrderTypeLineUpTetris",
                    lineUpFields(slot, level, this.seat, variant, period));
    }

    applySurvivalPattern(slot, variant, period) {
        const rows = patternRows(slot, variant, period);
        for (const row of rows) {
            if (!this.play) break;
            this.play.riseRow(row);
        }
        if (this.play) {
            this.me.board.draw(this.play.field);
            this.drawPiece();
        }
        sound("lineattacked");
        this.warn();
    }

    survivalLineUp(message) {
        if (this.modeLetter !== "S" || !this.inGame) return;
        const { _0: slot, _1: level, _2: seat, _3: variant, _4: period } = message;
        if (!(slot >= 0 && slot <= 8)) return;
        if (this.survival) this.survival.slot = slot;
        if (this.patterns) this.patterns.current = slot;
        const rows = patternRows(slot, variant, period);
        for (const member of this.participants ?? []) {
            if (member.state !== PLAYING) continue;
            if (member === this.me && this.play) {
                for (const row of rows) {
                    if (!this.play) break;
                    this.play.riseRow(row);
                }
                if (this.play) {
                    this.me.board.draw(this.play.field);
                    this.drawPiece();
                }
            } else {
                for (const row of rows) member.field.riseRow(row);
                member.board.draw(member.field);
            }
        }
        if (this.play && this.me?.state === PLAYING) {
            sound("lineattacked");
            if (this.timer) this.timer.setLevel(this.survival?.slot ?? slot, level);
            this.warn();
        }
    }

    // ---- Painting

    initPainting() {
        this.mapCells = this.mapCells ?? [];
        const mask = new Uint8Array(200);
        let total = 0;
        for (let at = 0; at < 200; at++) {
            if (this.mapCells[at]) { mask[at] = 1; total++; }
        }
        this.mask = mask;
        for (const member of this.participants ?? []) {
            Object.assign(member, { skips: 0, shadowDone: false, shadowTimeover: false,
                                    finishAt: 0, endPressedAt: 0 });
            member.board.setTarget(this.mapCells);
            member.board.draw(member.field);
        }
        const now = performance.now();
        this.painting = {
            mask, total, inside: 0, outside: 0, ratio: 0, percent: 0, skips: 0,
            finished: false, clearedSent: false, timeoverSent: false,
            startedAt: now, deadline: now + SHADOW_DELAY, finishAt: 0, practiceDeadline: 0,
        };
        this.setGameEnd(false);
        this.updatePaintingUI();
    }

    initPracticeMode({ name, cells }) {
        const mode = this.modeLetter, me = this.me;
        if (mode === "R") {
            this.map = name;
            this.participants = [me];
            this.initRace(cells);
            this.drawRace();
        } else if (mode === "S") {
            this.map = name;
            const index = Math.max(this.maps.findIndex((one) => one.name === name), 0);
            this.survival = { slot: Math.min(index, 8) };
            this.patterns.current = this.survival.slot;
            this.timer = new SurvivalTimer();
            this.timer.reset();
            this.showSurvivalTimer(true);
        } else if (mode === "H") {
            this.mapCells = cells ?? [];
            const mask = new Uint8Array(200);
            let total = 0;
            for (let at = 0; at < 200; at++) {
                if (this.mapCells[at]) { mask[at] = 1; total++; }
            }
            this.mask = mask;
            Object.assign(me, { skips: 0, shadowDone: false, shadowTimeover: false,
                                finishAt: 0, endPressedAt: 0 });
            const now = performance.now();
            this.painting = {
                mask, total, inside: 0, outside: 0, ratio: 0, percent: 0, skips: 0,
                finished: false, clearedSent: false, timeoverSent: false,
                startedAt: now, deadline: Infinity, finishAt: 0,
                practiceDeadline: now + SHADOW_PRACTICE_LIMIT,
            };
            this.setGameEnd(false);
            this.updatePaintingUI();
        } else this.mapCells = cells ?? [];
    }

    updatePainting() {
        if (!this.painting || !this.me) return;
        const stats = paintingStatsOfField(this.play?.field ?? this.me.field, this.painting.mask);
        Object.assign(this.painting, {
            inside: stats.inside, outside: stats.outside, ratio: stats.ratio,
            percent: paintingPercent(stats.ratio),
        });
        this.me.ratio = stats.ratio;
        this.updatePaintingUI();
        if (this.painting.finished) {
            this.setGameEnd(false);
            return;
        }
        this.setGameEnd(paintingCanEnd(stats.ratio));
        if (stats.total > 0 && stats.inside >= stats.total && !this.painting.clearedSent) {
            this.painting.clearedSent = true;
            if (this.practising) {
                this.finish();
                return;
            }
            if (this.play) {
                this.report("Room_OrderTypeIAmClearTetris",
                            iAmClearFields(this.seat, this.play.tally.lines, 1));
            }
        }
    }

    updatePaintingUI() {
        const { screen } = this;
        const count = this.painting?.skips ?? 0;
        const skipDigits = [Math.floor(count / 100) % 10, Math.floor(count / 10) % 10, count % 10];
        const showSkip = [count >= 100, count >= 10, true];
        skipDigits.forEach((digit, at) => {
            const name = `shadow_num${at + 1}`;
            if (!screen.items[name]) return;
            screen.show(name, showSkip[at]);
            screen.tile(name, digit);
        });
        const percent = Math.max(0, Math.min(this.painting?.percent ?? 0, 100));
        const percentDigits = [Math.floor(percent / 100) % 10, Math.floor(percent / 10) % 10, percent % 10];
        const showPercent = [percent >= 100, percent >= 10, true];
        percentDigits.forEach((digit, at) => {
            const name = `shadow_num${at + 4}`;
            if (!screen.items[name]) return;
            screen.show(name, showPercent[at]);
            screen.tile(name, digit);
        });
        const bar = screen.items.progressive_mahch;
        if (bar) {
            bar.element.style.overflow = "hidden";
            bar.element.style.width = `${Math.round(percent / 100 * bar.size[0])}px`;
        }
    }

    setGameEnd(on) {
        const { screen } = this;
        if (screen.items.group_btn_gameend) screen.show("group_btn_gameend", !!on);
        if (screen.items.button_gameend) screen.enable("button_gameend", !!on);
        if (screen.items.gameend_noti) screen.tile("gameend_noti", on ? 1 : 0);
        const animation = screen.items.gameend_hsv_1?.animation;
        if (animation) {
            if (on) {
                if (!animation.running) animation.play(0, 0);
            } else animation.stop();
        }
    }

    paintingEnd(byButton = false) {
        const { painting, me } = this;
        if (this.modeLetter !== "H" || !painting || !me) return;
        if (painting.finished) return;
        if (!paintingCanEnd(painting.ratio)) return;
        if (this.practising) {
            this.finish();
            return;
        }
        if (this.frozen || me.state !== PLAYING || !this.play) return;
        if (byButton) me.endPressedAt = this.time;
        if (this.play.piece) {
            this.play.piece = null;
            this.play.spawn = 0;
            this.play.over = true;
        }
        this.frozen = true;
        this.keys.releaseAll();
        painting.finished = true;
        painting.finishAt = this.time;
        me.endPressedAt = me.endPressedAt || this.time;
        this.setGameEnd(false);
        this.drawPiece();
        this.report("RoomOrderTypeShadowEndTetris", shadowEndFields(this.seat));
    }

    skipPiece() {
        if (this.modeLetter !== "H" || this.painting?.finished || this.frozen) return;
        const play = this.play, me = this.me;
        if (!play?.piece || !me) return;
        const count = me.skips ?? 0;
        if (count >= 999) return;
        me.skips = count + 1;
        if (this.painting) this.painting.skips = me.skips;
        const animation = this.screen.items.hsv_skip?.animation;
        if (animation && !animation.running) animation.play(0, 1);
        if (!this.practising) {
            this.report("RoomOrderTypeSetSkipCountTetris", skipCountFields(this.seat, me.skips));
        }
        play.piece = null;
        play.spawn = 0;
        play.fresh = true;
        this.updatePaintingUI();
        play.next();
        this.drawPiece();
        this.drawNext();
    }

    setSkipCount(seat, count) {
        if (this.modeLetter !== "H") return;
        const member = this.members[seat];
        if (!member) return;
        member.skips = count;
        if (seat === this.seat) {
            if (this.painting) this.painting.skips = count;
            this.me.skips = count;
            this.updatePaintingUI();
        }
    }

    shadowEnd(seat) {
        if (this.modeLetter !== "H" || !this.inGame) return;
        const member = this.members[seat];
        if (!member) return;
        member.shadowDone = true;
        member.finishAt = this.time;
        if (member === this.me) {
            if (this.painting) {
                this.painting.finished = true;
                this.painting.finishAt = this.time;
            }
            this.setGameEnd(false);
        }
    }

    shadowTimeoverCommand() {
        const painting = this.painting;
        if (!painting) return;
        if (this.isHost && !painting.timeoverSent) {
            for (const member of this.participants ?? []) {
                if (member.state === PLAYING && !member.shadowDone) member.shadowTimeover = true;
            }
            painting.timeoverSent = true;
            this.send("RoomOrderTypeShadowTimeoverTetris");
        } else if (this.painting && this.me?.shadowTimeover && this.me.state === PLAYING && this.play) {
            this.finish({ out: 1 });
        }
    }

    tickShadow(now) {
        const { painting, me } = this;
        if (!painting || !me) return;
        if (this.practising) {
            if (painting.practiceDeadline && now >= painting.practiceDeadline) this.finish();
            return;
        }
        if (!this.inGame) return;
        if (now < painting.deadline) return;
        const playing = (this.participants ?? []).filter((one) => one.state === PLAYING);
        const allDone = playing.length > 0 && playing.every((one) => one.shadowDone || one.shadowTimeover);
        const timeout = now - painting.deadline >= SHADOW_TIME_LIMIT;
        if (timeout || allDone) this.shadowTimeoverCommand();
        else if (painting.timeoverSent && me.shadowTimeover && me.state === PLAYING && this.play) {
            this.finish({ out: 1 });
        }
    }

    shadowTimeover() {
        if (this.modeLetter !== "H" || !this.inGame) return;
        const { me } = this;
        if (me && me.state === PLAYING) me.shadowTimeover = true;
        sound("lineattacked");
    }

    /** The player's own game is over; the others hear how it was. */
    finish({ out = 1 } = {}) {
        if (!this.play) return;
        const mode = this.modeLetter, me = this.me;
        const { lines, sent: attacks, tetrises, spins, combo } = this.play.tally;
        const seconds = Math.max(this.time, 1);
        const minutes = seconds / 60000;
        let time = Math.round(this.time);
        const figures = {
            out, lines, tetrises, tspins: spins, max_combo: combo, attack_lines: attacks,
            cleared: lines, time, speed: lines / minutes, attack_speed: attacks / minutes,
            percent: 0, skips: 0,
        };
        if (mode === "R" && this.race && me) {
            const total = this.race.total ?? me.raceGoal ?? 0;
            const cleared = Math.max(0, total - (me.remaining ?? total));
            time = me.raceFinished || me.finishAt ? Math.round(me.finishAt || this.time)
                : Math.round(this.time);
            Object.assign(figures, {
                out, cleared, time, attack_lines: total,
                speed: lines > 0 ? lines * 60000 / Math.max(time, 1) : 0, attack_speed: 0,
                percent: 0, skips: 0,
            });
        } else if (mode === "S") {
            Object.assign(figures, {
                out, cleared: lines, attack_lines: attacks, time: Math.round(this.time),
                speed: lines / minutes, attack_speed: attacks / minutes, percent: 0, skips: 0,
            });
        } else if (mode === "H" && this.painting && me) {
            const stats = paintingStatsOfField(this.play?.field ?? me.field, this.painting.mask);
            const ratio = Math.max(stats.ratio, 0);
            if (me.shadowDone && me.finishAt) time = Math.round(me.finishAt);
            else if (me.endPressedAt) time = Math.round(me.endPressedAt);
            else time = Math.round(this.time);
            Object.assign(figures, {
                out: 1, cleared: lines, time, attack_lines: attacks,
                percent: ratio, skips: me.skips ?? 0,
                speed: lines / minutes, attack_speed: attacks / minutes,
            });
        }
        this.stopPlay();
        this.frozen = false;
        this.report("Room_OrderTypeIWillDieTetris", figures);
        if (!this.practising) return;
        this.practising = false;
        this.say(PRACTICE_OVER);
        if (this.inGame) this.me.board.draw(this.me.field);
        else this.clear(this.me);
        if (this.modeLetter === "H") { this.setGameEnd(false); this.painting = null; }
        if (this.modeLetter === "S") { this.timer = null; this.showSurvivalTimer(false); }
        if (this.modeLetter === "R") this.race = null;
        this.wait();
        playMusic(MUSIC.waiting);
    }

    stopPlay() {
        this.play = null;
        this.frozen = false;
        this.keys.releaseAll();
        ticks.postMessage(false);
        this.screen.items.hsv_start?.animation.stop();
        this.screen.items.hsv_skip?.animation.stop();
        this.drawPiece();
        this.me?.board.warn(false);
        warn(false);
        if (this.modeLetter === "S") this.showSurvivalTimer(false);
        if (this.modeLetter === "H") this.setGameEnd(false);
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
            const raced = this.modeLetter === "R"
                && this.participants.some((one) => one.figures?.cleared);
            if (lines <= this.participants.length && !raced) {
                this.send("Room_OrderTypeAbnormalEndTetris");
            }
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
                const item = "my_result_" + name + (first + at);
                if (item in this.screen.items) this.screen.tile(item, Number(value[at]));
            }
        };
        if (this.modeLetter === "H") {
            const { screen } = this;
            if (screen.items.my_result_text_succ) {
                screen.text("my_result_text_succ", ((figures.percent ?? 0) * 100).toFixed(1));
            }
            if (screen.items.my_result_text_time) {
                const seconds = Math.floor(Math.max(0, figures.time ?? 0) / 1000);
                const minutes = Math.floor(seconds / 60) % 60, rest = seconds % 60;
                screen.text("my_result_text_time",
                    `${String(0).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`);
            }
            if (screen.items.my_result_text_skip) {
                screen.text("my_result_text_skip", String(figures.skips ?? 0));
            }
        }
        show("speed_", figures.speed * 100, 5, 0);
        show("attackspeed_", figures.attack_speed * 100, 5, 0);
        show("tetris_", figures.tetrises, 3);
        show("combo_", figures.max_combo, 2);
        show("tspin_", figures.tspins, 3);
        show("level", Math.abs(change), 3);
        if (this.screen.items["my_result_+"]) this.screen.show("my_result_+", change >= 0);
        if (this.screen.items["my_result_-"]) this.screen.show("my_result_-", change < 0);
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
