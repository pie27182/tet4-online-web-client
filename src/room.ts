// A room: its players and their fields, the chat, and the games that are played there. Each
// player's client plays that player's own game and tells the others what happens in it.

import { Animation } from "./animation.ts";
import { todayTpView } from "./day-logic.ts";
import { canvasOf, drawBlock } from "./blocks.ts";
import { Board, GREY } from "./board.ts";
import { capture } from "./capture.ts";
import { Keys } from "./keys.ts";
import { openKeys } from "./keys-window.ts";
import { format, write } from "./language.ts";
import { MapList, RANDOM_NAMES, randomPlaces } from "./maps.ts";
import {
    SHADOW_DELAY, SHADOW_PRACTICE_LIMIT, SHADOW_TIME_LIMIT, SurvivalPatterns, SurvivalTimer,
    chooseLineUpVariant, countTargets, gageInfoFields, gageSeat, iAmClearFields, isTargetCell,
    lineUpFields, paintingCanEnd, paintingPercent, paintingStatsOfField, parseGageInfo,
    patternRows, raceLiveRanks, shadowEndFields, skipCountFields,
} from "./modes.ts";
import { Connection } from "./net.ts";
import { choose, options } from "./options.ts";
import {
    NO_ITEM, ITEM_SOUNDS, ITEM_RULES, ITEM_TEXT, REFLECT_TEXT, REFLECT_DELAY, BOMB_DELAY, SHIELD_BLOCKS,
    TRIPLE_EXCLUDES, MOST_ITEMS, itemSlots, rotateItems, addItem, itemsInRows, rollItem,
    chooseTarget, useTargets, fieldEffect, tenTons, tickBombs, switchField, setFieldParts,
    itemLevel, applyItemGet, applyItemRemove,
} from "./items.ts";
import { NEXT, Play } from "./play.ts";
import { SHARED_BAG, confirmedPieceSeed, gameRandom, offerPieceSeed } from "./random.ts";
import {
    bonusView, levelGaugeView, levelupRewardView, resultColumnGroups, resultColumns,
} from "./result-logic.ts";
import { COLUMNS, HAPPY_CELL, HAPPY_FACE, HIDDEN as HIDDEN_ROWS, ROWS, Field, NOTHING, Piece, TON10, cellsOf, holdLimit, levelOf, sent, sentByCombo } from "./rules.ts";
import { Report } from "./report.ts";
import { Screen } from "./screen.ts";
import { play as sound, playMusic, setVolumes, warn } from "./sound.ts";
import { sidesPlaying, teamForNewcomer, teamsCanPlay } from "./teams.ts";
import { PAINTING, ROOM, Tips } from "./tips.ts";
import { TouchControls, touchCapable } from "./touch.ts";
import { Vote } from "./vote.ts";
import { Watch, snapshot } from "./watch.ts";
import { seenCells } from "./watched.ts";

const ticks = new Worker(new URL("./ticks.ts", import.meta.url), { type: "module" });       // one for all games: none has to wait for it
const SEATS = [0, 1, 2, 3, 4, 5];
const [NO_LIMIT, HOLD_LIMITS] = [0, [0, 5, 6, 7]];          // tiles of the number of holds
const MAP_TITLES = {
    Y: "map_wnd_title_item", N: "map_wnd_title_noitem", R: "map_wnd_title_race",
    S: "map_wnd_title_survival", H: "map_wnd_title_shadow",
};
const RANDOM_MAPS = [[], [0, 1, 2, 3], [1, 3], [2, 3]];     // the kinds in a random choice
const TEAMS = [0, 1, 2, 3];                 // none, A, B and C
const [WAITING, PLAYING, OUT] = [0, 1, 2];
const COUNTDOWN = 3255;                     // milliseconds from the start until pieces fall
// Gamer +0x8f0 after a game with reports, and after one without (0x5796c0)
const RESULT_TIME = 5000, NO_RESULT_TIME = 2000;
const START_DELAY = 1500;                   // the start button after that (0x4c0330)
// 0x41dd50: the four lower next boxes close one by one after the countdown starts.
const NEXT_CLOSE = [
    [5299, "hsv_close3"], [5600, "hsv_close2"], [5900, "hsv_close1"], [6200, "hsv_close0"],
] as const;
const NEXT_CLOSE_END = 7000;
const NEXT_CLOSE_SPRITES = [
    "hsv_close0", "hsv_close1", "hsv_close2", "hsv_close3",
    "hsv_pcclose0", "hsv_pcclose1", "itemmode_close1", "itemmode_close2",
];
const NEVER = 0xFFFFFFFF;

// The numbers of the texts that the room says by itself
const [ENTERED, LEFT, HOST, STARTED, ENDED] = [5400, 5401, 5103, 5111, 5102];
const RANK_OF = 5106;
const [CAPTURED, CAPTURED_FONT] = [10082, 13];
const [ABNORMAL_END, NOT_COUNTED, VOID_FONT] = [5708, 5716, 7];
const [PRACTICE, PRACTICE_OVER, GHOST_ON, GHOST_OFF] = [5601, 5600, 5502, 5503];
const [WILL_LEAVE, WILL_STAY] = [5703, 5225];
const CLEARED = {                           // and those of cleared lines, with their sounds
    0: [4900, "single"], 1: [4901, "double"], 2: [4902, "triple"],
    3: [4903, "tetris"], 4: [4904, "b2btetris"], 5: [5231, "Tsingle"],
    6: [5232, "Tdouble"], 7: [5233, "Ttriple"], 8: [5234, "b2bTsingle"],
    9: [5235, "b2bTdouble"], 10: [5236, "b2bTtriple"], 11: [4906, "Tspin"],
    12: [4906, "Tspin"], 13: [5231, "Tsingle"], 14: [5234, "b2bTsingle"],
};
// In Race and Survival the clear sounds with a "big" clear are the FX versions (0x4e1fd0).
const CLEARED_FX = {
    3: "tetris_FX", 4: "b2btetris_FX", 5: "Tsingle_FX", 6: "Tdouble_FX", 7: "Ttriple_FX",
    8: "b2bTsingle_FX", 9: "b2bTdouble_FX", 10: "b2bTtriple_FX", 11: "Tspin_FX",
    12: "Tspin_FX", 13: "Tsingle_FX", 14: "b2bTsingle_FX",
};
const [GARBAGE_TEXT, COMBO_TEXT, BY_COMBO] = [5705, 5101, 0x80];
const HAPPY_OMINO = 3;                      // the O colour under a Happy Cube's face
const isHappyMark = (cell) => cell === HAPPY_CELL || cell === HAPPY_FACE;
const plainCells = (cells) => Array.from(cells,
    (cell) => isHappyMark(cell) ? HAPPY_OMINO : cell);

/** The game owns the keyboard once play begins: leave inputs and modal windows behind. */
export function releaseFocus() {
    document.activeElement?.blur?.();
    for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close?.();
}

export class Room {
    [key: string]: any;
    /** `seats`: how many players' fields the layout has. */
    constructor(pack, lobby, layout = pack.screens.room, seats = SEATS, roomOptions = "") {
        this.achieved = [];                 // the missions achieved in this room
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
        // The layouts of the later modes hide some of the players' plates and show the mission
        // and the coloured clock; the client turns all of them.
        for (const name of ["group_player", ...seats.map((at) => at ? `group_player_sub${at}` : "group_player_main")]) {
            this.screen.show(name, true);
        }
        for (const name of ["group_mission", "group_playtime_color", "my_number_time_ef"]) {
            if (name in this.screen.items) this.screen.show(name, false);
        }
        if (this.modeLetter === "R") this.screen.show("R_gaugeback", true);     // "my place now"
        this.plates = seats.map((at) => plate(
            this.screen, at ? `group_player_sub${at}` : "group_player_main"));
        this.keys = new Keys((action) => this.act(action), options);
        this.keys.onSoftDrop = () => this.softDropSound();
        this.watch = new Watch(this);
        this.vote = new Vote(this);
        this.complaint = new Report(lobby, "Room_ComplaintSvcKorToS");
        this.musicOverride = true;          // set by CTetGameWnd::DoExActive
        this.previews = this.makePreviews();
        this.todayNotiArmed = true;
        this.todayNotiPart = 0;
        this.makePoints();
        this.makeButtons();
        this.makeItems();
        addEventListener("keydown", this.pressed = (event) => this.press(event));
        addEventListener("keyup", this.released = (event) => this.keys.release(event));
        addEventListener("blur", this.gone = () => this.keys.releaseAll());
        this.touch = touchCapable() ? new TouchControls(this) : null;
    }

    // ---- The connection

    async enter({ room, game_port }) {
        Object.assign(this, { number: room, rules: "", map: "", random: 0, mapPlace: 0,
                              inGame: false, practising: false, leaving: false, mapsOpen: false,
                              startReady: false,
                              patterns: new SurvivalPatterns(), race: null, painting: null,
                              timer: null, frozen: false, bombClock: 0 });
        this.members = SEATS.map(() => null);
        this.channel = new Connection(game_port, this.handlers, () => this.lobby.gameLost());
        try {
            const { result } = await this.channel.ask("Room_EnterRoomToS",
                { room, member: this.lobby.name, role: PLAYER, k52e: SHARED_BAG }, "Room_EnterRoomToC");
            if (result) return this.close();
        } catch {
            return false;                   // the connection has ended, and the room with it
        }
        this.drawHead();
        this.drawPcRoom();
        this.syncRoomOption?.();
        if (this.modeLetter !== "Z" && this.lobby.pcRoom && this.lobby.pack.texts[173]) {
            this.tell(this.lobby.pack.texts[173].trim(), 8);
        }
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

    /** Race and Survival have a picture of their rules in the place of the tips. */
    makeTips() {
        if ("RS".includes(this.modeLetter)) return null;
        return new Tips(this.screen, this.modeLetter === "H" ? PAINTING : ROOM);
    }

    close() {
        warn(false);
        this.channel.close();
        this.watch?.reset();
        this.tips?.stop();
        clearTimeout(this.resultTimer);
        clearTimeout(this.startTimer);
        clearTimeout(this.checkTimer);
        this.vote.close();
        clearTimeout(this.itemMoveTimer);
        for (const item of Object.values(this.screen.items) as any[]) item.animation?.stop();
        ticks.postMessage(false);
        removeEventListener("keydown", this.pressed);
        removeEventListener("keyup", this.released);
        removeEventListener("blur", this.gone);
        this.touch?.destroy();
        this.screen.element.remove();
        this.lobby.leftRoom(this);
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
            Room_OrderTypeRequestBanishMemberTetris: (message) => this.vote.asked(message),
            Room_OrderTypeResponseBanishMemberTetris: (message) => this.vote.answered(message),
            Chatting_ChatStringToC: ({ member: name, k41e: text }) => {
                this.complaint.heard(name, text);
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
            Room_OrderTypeMissionCompleteTetrisToC: ({ mission }: any = {}) => {
                this.achieved.push(mission);
                if (this.lobby.session) this.lobby.session.missions += 1;
            },
            Room_OrderTypeStartNewGameTetrisToC: ({ items }) => {
                const own = items.find(({ member: name }) => name === this.lobby.name);
                if (!own) return;
                if (this.play && !this.practising) {
                    this.play.holds.most = holdLimit(this.rules, own.hold);
                    this.resetNextClose(!own.next);
                    this.drawHold();
                }
            },
            Room_OrderTypeItemGetTetris: ({ seat, _1: item, _2: turns = 0 }) => {
                if (seat === this.seat) return;
                const who = member(seat);
                if (!who) return;
                applyItemGet(who, item, turns, this.itemLimit(who));
                this.updateItemVisuals(who);
            },
            Room_OrderTypeItemRemoveTetris: ({ seat, _1: turns = 0 }) => {
                if (seat === this.seat) return;
                const who = member(seat);
                if (!who) return;
                if (who.items) { who.items = rotateItems(who.items, turns); who.items.shift(); }
                this.updateItemVisuals(who);
            },
            Room_OrderTypeItemUseTetris: (message) => this.receiveItemUse(message),
            Room_OrderTypeItemApplyTetris: ({ seat, _1: item, _2: amplified = 0 }) => {
                if (seat === this.seat) return;
                const who = member(seat);
                if (who) this.applyItemTo(who, item, !!amplified);
            },
            Room_OrderTypeItemReflectTetris: (message) => this.receiveItemReflect(message),
            Room_OrderTypeSwitchMatrixTetris: (message) => this.receiveSwitchMatrix(message),
            Room_OrderTypeSwitchResultTetris: (message) => this.receiveSwitchResult(message),
            Room_OrderTypeTon10Tetris: ({ seat, _1: left, _2: top }) => {
                if (seat === this.seat) return;
                const who = member(seat);
                if (!who || !this.isPlayingMember(who)) return;
                tenTons(who.field, left | 0, top | 0);
                who.board.draw(who.field);
            },
            Room_OrderTypeCheckBombTetris: ({ seat }) => {
                if (seat === this.seat) return;
                const who = member(seat);
                if (!who) return;
                const result = tickBombs(who.field);
                if (result.changed) who.board.draw(who.field);
            },
            Room_OrderTypePolyMinoPutTetris: others(({ field, board }, message) => {
                const piece = pieceOf(message);
                field.put(piece);
                board.draw(field);
                board.showLanded(piece, 0);
            }),
            Room_OrderTypePolyMinoPutPieceTetris: others(({ field, board }, message) => {
                // 0x5800a0 -> 0x57f2b0 places only visible rows 0..19.
                field.putVisible(pieceOf(message));
                board.draw(field);
            }),
            Room_OrderTypeCheckCollapseTetris: others((who, { _2: kind }) => {
                const rows = who.field.fullRows();
                let targets = 0;
                if (this.modeLetter === "R") {
                    for (const row of rows) {
                        if (row < -HIDDEN_ROWS || row >= ROWS) continue;
                        for (let column = 0; column < 10; column++) {
                            if (isTargetCell(who.field.at(column, row))) targets++;
                        }
                    }
                }
                who.field.remove(rows);
                who.board.draw(who.field);
                who.board.showLines(rows, kind);
                // 0x57c660 runs from the local matrix's lock only; a remote clear
                // updates their line count, but our level waits for our next lock.
                who.lines += rows.length;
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
                if (this.modeLetter === "R" && this.race && rows.length) {
                    this.updateRaceRanks();
                    this.drawRace();
                }
            }),
            Room_OrderTypeComboTetris: ({ seat, _1: count, _2: lines }) => {
                this.say(COMBO_TEXT, seat + 1, count, lines);
                const who = member(seat);
                if (who) {
                    // 0x4e0d90 stores the wire combo (combo count - 1) raw into
                    // +0x92c/+0x92d when it exceeds the previous max.
                    if ((who.combo ?? 0) < count) {
                        who.combo = count & 0xff;
                        if (who.maxCombo === undefined || who.maxCombo === 0xff
                            || who.maxCombo < (count & 0xff)) {
                            who.maxCombo = count & 0xff;
                        }
                    }
                    if (seat !== this.seat) who.board.showCombo(count);
                }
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
                if (seat === this.seat) return;
                if (this.modeLetter === "H") {
                    // CTetPacket_LineUp::vf04 passes the three-field packet to the five-argument
                    // CTetMainBody_Shadow::vf48, which raises every playing gamer's field.
                    for (const who of this.members) {
                        if (!who || who.state !== PLAYING) continue;
                        const field = who === this.me && this.play ? this.play.field : who.field;
                        for (let line = 0; line < lines; line++) field.rise(hole);
                        who.board.draw(field);
                    }
                    return;
                }
                if (!member(seat)) return;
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
            Room_OrderTypeMiniGameReportTetrisToC: ({ room, rating, day }) => {
                if (room !== undefined && room !== this.number) return;
                if (!this.inGame) return;
                if (day) this.lobby.applyDay(day, { fromGame: true, room: this });
                else this.drawPoints();
                const before = this.me.ratingBefore ?? this.me.rating;
                this.me.change = signed(rating - before);
                this.drawPlates();
                this.drawPoints();
                this.drawPersonal();
            },
            Room_OrderTypeGameReportTetrisToC: ({ room, reports }) => {
                if (room !== undefined && room !== this.number) return;
                if (!this.inGame) return;
                for (const report of reports ?? []) {
                    if (report.member === this.lobby.name) {
                        this.lobby.applyDay(report, { fromGame: true, room: this });
                    }
                }
            },
            Room_OrderTypeGameInfoToC: ({ judged, counts }) => this.void = judged && !counts,
            Room_OrderTypeRoomInfoTetris: ({ seat, _1: state }) => {
                // The others play: one may practise, and the space bar does it (0x576c40).
                if (seat !== this.seat || state !== 2 || this.me?.state !== WAITING || this.play) return;
                this.screen.tile("_overlay", 0);
                this.screen.show("_overlay", true);
            },
            Room_ShutdownTimeToC: () => { this.lobby.shutdown = true; },
            Room_OrderTypeAbnormalEndTetris: () => {
                if (this.inGame) this.void = true;
                // Not in a game of everybody for themselves (0x577da0).
                const teams = this.members.filter(Boolean).map(({ team }) => Number(team) || 0);
                if (teams.length < 2 || teams.some(Boolean))
                    this.tell(this.lobby.pack.texts[ABNORMAL_END], VOID_FONT);
            },
            Room_OrderTypeLetsGameEndTetrisToC: ({ reports }) => this.end(reports),
        };
    }

    send(name: string, values: any = {}) {
        this.channel.send(name, { seat: this.seat, ...values });
    }

    /** What happens in the player's game; not when practising. */
    report(name: string, values: any = {}) {
        if (!this.practising) this.send(name, values);
    }

    share(target) {
        if (target === this.seat || !this.members[target]) return;
        this.send("Room_OrderTypeBasicDataTetris",
                  snapshot(this.me, target, this.me.state === PLAYING, this.leaving));
    }

    // _2 is the sender's leave-reservation flag (GameInfo+0x28), not inGame.
    receive(who, { _1: playing, _3: team, _4: itemCount, _5: destination,
                   _6: items, _7: visible, _8: hidden, _11: rank, _12: lines, to: combo }) {
        if (destination !== this.seat || visible.length !== 200 || hidden.length !== 200) return;
        this.setTeam(who.seat, team);
        if (!this.inGame) return;
        if (playing) {
            Object.assign(who, { state: PLAYING, lines, combo, landedOnce: true });
            who.field.fill(visible, hidden);
            who.board.items.random.element.hidden = true;
            who.board.draw(who.field);
            if (this.withItems && items) {
                const count = Math.min(itemCount ?? items.length, this.itemLimit(who));
                who.items = Array.from(items).slice(0, count);
                who.turns = 0;
                this.updateItemVisuals(who);
            }
        } else if (rank < SEATS.length) {
            who.state = OUT;
            this.rank(who, rank);
        }
        this.drawButtons();
    }

    // ---- The players in their seats. The own one has the large field, the others the small
    //      ones in the order of their seats.

    add(member) {
        const { seat } = member;
        const joined = this.seat !== undefined;
        this.members[seat] = Object.assign(member, {
            state: WAITING, team: 0, lines: 0, combo: 0, maxCombo: 0xff, field: new Field(), items: [], turns: 0,
            mirror: 0, shield: 0, speed: 0, slow: 0, reverse: 0, triple: 0, amplify: 0,
            blind: 0, dark: 0, reflections: [], landedOnce: false,
            ratingBefore: member.rating,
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
                const team = this.idle && teamForNewcomer(this.members, this.me.team);
                if (team) this.send("Room_OrderTypeTeamSetAutoTetris", { seat, team });
            }
        }
        this.say(ENTERED, member.member);
        this.drawPlates();
        this.drawButtons();
        this.updateAllItemUI();
    }

    place(member) {
        const at = member.seat === this.seat ? 0 : member.seat + (member.seat < this.seat);
        member.board = this.boards[at];
        member.plate = this.plates[at];
        // Only Painting says that the map is random before anything has been played or chosen.
        if (this.modeLetter === "H" && !this.inGame) this.clear(member);
        else member.board.draw(member.field);
    }

    remove(name, host) {
        if (name === this.lobby.name) {
            return this.close();
        }
        const member = this.members.find((one) => one?.member === name);
        this.host = host;
        if (this.isHost) this.syncRoomOption();
        if (!member) return;
        this.say(LEFT, name);
        member.state = OUT;
        this.members[member.seat] = null;
        member.board.draw(new Field());
        member.plate.show("rank", false);
        this.drawPlates();
        this.drawButtons();
        if (this.itemUI) this.updateAllItemUI();
        this.judge();
    }

    get me() {
        return this.members[this.seat];
    }

    get withItems() {
        return this.rules?.[0] === "Y";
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
            plate.text("rating", at ? `*${rating}` : `*${rating} ( ${signed(member.gained ?? 0)} )`);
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
        if (this.idle) {        // 0x577fc0: the lobby shows a room in which everybody has a team
            const teams = this.members.filter(Boolean).map((member) => member.team);
            this.alterOption(2, teams.length > 1 && teams.every(Boolean) ? "1" : "0");
        }
    }

    // ---- What is written and pressed

    window(name) {
        return this.screen.items[name].window;
    }

    tell(text, font = 0) {
        this.window("system_textwnd").add(text, font);
    }

    say(number, ...values) {
        this.tell(format(this.lobby.pack.texts[number], ...values));
    }

    drawPcRoom() {
        const pc = !!this.lobby.pcRoom;
        for (const name of ["ev_pcba_hold", "0224_tpacktopbtn", "s_0224_tpack_topBTN"]) {
            if (name in this.screen.items) this.screen.show(name, pc);
        }
    }

    /** CTetMainBody: host's plus/super suffix is re-sent as Room_AlterRoomToS when it changes. */
    hostRoomType() {
        const day = this.lobby.day ?? {};
        return day.super ? "S" : day.plus ? "P" : "N";
    }

    syncRoomOption() {
        this.alterOption(5, this.hostRoomType());
    }

    /** One letter of the room's options, which the lobby shows; only the host sends it. */
    alterOption(at, letter) {
        if (!this.isHost || this.modeLetter === "Z" || !this.rules || this.rules[at] === letter) return;
        const options = this.rules.slice(0, at) + letter + this.rules.slice(at + 1);
        const entry = this.lobby.rooms?.get?.(this.number);
        if (entry) {
            entry.options = options;
            this.lobby.rooms.set(this.number, { ...entry, options });
        }
        this.rules = options;
        this.drawHead();
        this.channel?.send("Room_AlterRoomToS", {
            room: this.number, title: this.title ?? "",
            password: this.lobby.roomPasswords?.get?.(this.number) ?? "",
            options, _4: "",
        });
    }

    drawHead() {
        const { title, options: rules } = this.lobby.rooms.get(this.number);
        if (!rules) return;
        this.rules = rules;
        this.modeLetter = rules[0] ?? this.modeLetter;
        this.title = title;
        this.screen.text("room_id", this.lobby.arena);
        this.screen.text("room_title", `${this.number}번 : ${title}`);
        this.screen.tile("room_mode", Math.max("NPS".indexOf(rules[5]), 0));
        this.screen.tile("game_mode", "YNRSH".indexOf(rules[0]));
    }

    /** The panel of tabs, with the options and the keys. */
    makeOptions(tabs: any, changed: (tab?: string) => void = () => {}, initial = "tab_tip") {
        const { screen } = this, names = Object.keys(tabs), groups = Object.values(tabs);
        screen.radio(names, (tab) => {
            if (!this.suppressTabSound) sound("tab_clicked"); // CDrawTabWnd::onLUp_40ec60
            screen.showOnly(groups, tabs[tab]);
            screen.show("pop_keysetting", tab === "tab_keysetting");
            changed(tab);
        });
        screen.check(names, initial);
        screen.showOnly(groups, tabs[initial]);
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
        screen.checks(Object.keys(BOXES), (name, on) => this.choose({ [BOXES[name]]: on }));
        for (const [name, option] of Object.entries(SLIDERS)) {
            const { bar } = screen.items[name];
            bar.changed = (value) => this.choose({ [option]: value });
        }
        this.syncOptions();
    }

    /** Turns to a tab without the sound of a click. */
    openTab(name) {
        this.suppressTabSound = true;
        this.screen.get(name).click();
        this.suppressTabSound = false;
    }

    makeButtons() {
        const { screen } = this;
        if ("button_caption_option" in screen.items) {
            screen.click("button_caption_option", () => {
                sound("button_click_01");
                const tab = screen.get("tab_option");
                if (tab) tab.click();               // the in-room option panel
            });
        }
        for (const name of HIDDEN) screen.show(name, false);
        screen.show("tab_myrecord", false);
        this.makeOptions(TABS, (tab) => {
            if (tab === "tab_map") {
                this.mapsOpen = this.isHost && this.idle && !this.practising;
                this.drawButtons();
            }
        });
        // The click cues of 0x4b6ae0 / 0x4b68e0: 0x30 for Start/Practice/Option,
        // 0x31 for Invite/Exit/Stop/Map/Team/X.
        if ("button_caption_x" in screen.items) {
            screen.click("button_caption_x", () => {
                sound("button_click_01");
                this.leave();
            });
        }
        // The remaining title-bar buttons of 0x4b6ae0 also use button_click_01.
        for (const [name, action] of Object.entries({
            button_caption_capture: () => this.capture(),
            button_caption_accuse: () => this.complaint.open(this.channel),
            button_caption_fold: () => {},
        })) {
            if (name in screen.items) screen.click(name, () => { sound("button_click_01"); action(); });
        }
        screen.click("button_exit", () => { sound("button_click_02"); this.leave(); });
        screen.click("button_invite", () => {
            sound("button_click_02");
            this.lobby.social?.openInviteList(this);
        });
        screen.click("button_start", () => { sound("button_click_01"); this.askToStart(); });
        screen.click("button_speed", () => { sound("button_click_01"); this.watch.toggle(); });
        screen.click("button_practice", () => { sound("button_click_01"); this.practise(); });
        for (const name of ["0224_tpacktopbtn", "s_0224_tpack_topBTN"]) {
            if (name in screen.items) screen.click(name, () => {
                sound("button_click_01"); this.lobby.openPcBang();
            });
        }
        screen.click("my_result_button_practice", () => { sound("button_click_01"); this.practise(); });
        screen.click("button_practice_stop", () => { sound("button_click_02"); this.finish(); });
        screen.click("map_wnd_arrow_left", () => this.chooseMap(this.mapPlace - 1));
        screen.click("map_wnd_arrow_right", () => this.chooseMap(this.mapPlace + 1));
        screen.click("button_mapselect", () => {
            sound("button_click_02");
            this.openTab("tab_map");
        });
        screen.click("button_map_x", () => {
            this.mapsOpen = false;
            this.drawButtons();
        });
        screen.click("button_exit_reserve", () => { sound("button_click_02"); this.setLeaving(true); });
        screen.click("button_exit_cancel", () => { sound("button_click_02"); this.setLeaving(false); });
        if ("button_gameend" in screen.items) screen.click("button_gameend", () => this.paintingEnd(true));
        for (const team of TEAMS) screen.click(`button_team${team}`, () => {
            sound("button_click_02");
            this.send("Room_OrderTypeChangeTeamTetris", { team });
        });
        const edit = screen.get("chat_edit");
        edit.value = "";
        edit.onkeydown = ({ key, isComposing }) => {
            if (key === "Escape") { edit.blur(); return; }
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

    async capture() {
        this.tell(format(this.lobby.pack.texts[CAPTURED], await capture(this.lobby.account)), CAPTURED_FONT);
    }

    syncOptions() {
        for (const [name, option] of Object.entries(BOXES)) this.screen.checked(name, options[option]);
        for (const [name, option] of Object.entries(SLIDERS)) this.screen.items[name].bar.move(options[option]);
    }

    choose(changes) {
        const resumesMusic = !options.music && changes.music === true;
        choose(changes);
        // 0x576e70 selects game music again if the player enables it while playing.
        if (resumesMusic && this.play) this.startMusic();
        setVolumes();
        this.syncOptions();
        this.drawPiece();
        if ("ghost" in changes) this.say(options.ghost ? GHOST_ON : GHOST_OFF);
    }

    /** Between games. The board with the results still belongs to the game (room +0x28). */
    get idle() {
        return !this.inGame && !this.resultTimer;
    }

    /** The host may start: enough players, and teams that can play each other (0x4c0330). */
    get canStart() {
        return this.isHost && this.idle && teamsCanPlay(this.players.map(({ team }) => team));
    }

    /** `later`: a game was played just now, and the start button takes a moment to come back. */
    drawButtons(later = false) {
        clearTimeout(this.startTimer);
        if (this.resultTimer) return;       // the board with the results closes first (0x4c0330)
        // 0x4fe8b0 ends the host's practice as soon as the game can start.
        if (this.practising && this.canStart && !this.watch.pending) return this.finish();
        const { screen, me, practising, watch } = this;
        const waiting = !practising && this.idle, host = waiting && this.isHost;
        const ready = waiting && this.canStart && !later, plays = me?.state === PLAYING;
        // 0x4c0330: one may practise alone in the room, or while others play on.
        const alone = me?.state === WAITING && !practising && (this.inGame
            ? sidesPlaying(this.playing) >= 2
            : waiting && this.members.filter(Boolean).length === 1);
        const reserve = this.inGame && !practising && plays
            && (!!me.team || this.modeLetter === "H");
        // 0x4c0330 plays StartBT (0x51) when the local start button becomes ready.
        const startReady = waiting && ready && !watch.pending && !this.starting;
        if (startReady && !this.startReady) {
            sound("StartBT");
            if (!this.hadLines) { this.hadLines = true; this.drawNumbers(); }
        }
        this.startReady = startReady;
        if (later) this.startTimer = setTimeout(() => this.drawButtons(), START_DELAY);
        watch.draw();
        screen.show("button_start", ready);
        screen.enable("button_start", !this.starting && !watch.pending);
        screen.show("button_practice", alone);          // a watcher sees it, but it does nothing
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
        const teams = this.idle && !"SH".includes(this.modeLetter);       // 0x4b6410
        for (const team of TEAMS) screen.enable(`button_team${team}`, teams);
        // 0x40e5d0: no choice of maps during a game; the tips take the place of the list.
        // Who came during the game can look at the map.
        const choosing = waiting || this.inGame && !practising && me?.state === WAITING;
        if (!choosing && screen.checked("tab_map")) this.openTab("tab_tip");
        screen.enable("tab_map", choosing);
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
        const { target, code, ctrlKey, shiftKey, altKey, metaKey } = event;
        if (event.defaultPrevented || target.closest("dialog")) return;
        if (document.querySelector("#game .modal:not([hidden])")) return;
        if (ctrlKey && !shiftKey && !altKey && !metaKey && code === "KeyS") {
            this.askToStart();
            return event.preventDefault();
        }
        if (target.matches("input")) return;
        if (code === "Enter") return this.screen.get("chat_edit").focus();
        if (code === "Space" && !this.play) {
            if (this.screen.get("button_practice").hidden) this.askToStart();
            else this.practise();
        }
        if (this.modeLetter === "H" && this.play && this.countdown <= 0) {
            if (code === "F1" && !event.repeat) {
                this.paintingEnd(false);
                return event.preventDefault();
            }
        }
        // A player's own bound movement keys take priority over fixed item shortcuts.
        if (this.keys.action(code)) {
            if (this.keys.press(event)) event.preventDefault();
        } else if (this.withItems && this.play && this.itemAction(code, event)) {
            return event.preventDefault();
        } else if (code === "KeyG" && !event.repeat) this.choose({ ghost: !options.ghost });
    }

    // ---- Before a game

    wait(later = false) {
        if (this.modeLetter === "H") {
            this.setGameEnd(false);
            this.screen.items.hsv_skip?.animation?.stop();
            this.painting = null;
            this.frozen = false;
            this.updatePaintingUI();
        } else if (this.modeLetter === "S") {
            this.timer = null;
            this.hideSurvivalTimer();
        } else if (this.modeLetter === "R") {
            this.race = null;
            const bar = this.screen.items.progressive_R_guage;
            if (bar) bar.element.style.height = "0px";
            this.hideRaceMarkers();
        }
        this.hideNextClose();
        this.mainLevel = 0;
        this.drawButtons(later);
        this.drawNumbers();
        this.drawNext(0);
        this.drawLimit(holdLimit(this.rules, this.lobby.day?.hold));
        this.previews[0](null);
        this.updateAllItemUI();
    }

    get maps() {
        return this.lobby.pack.maps[this.rules[0]] ?? [];
    }

    get mapCount() {
        return randomPlaces(this.modeLetter) + this.maps.length;
    }

    /** Only the host does. A map's number is its place after the kinds of random maps. */
    chooseMap(place) {
        if (!this.isHost || this.inGame || this.starting) return;
        sound("mapset");                   // the map arrows and picker use the same cue
        if (place < 0 || place >= this.mapCount) return;
        this.mapPlace = place;
        this.drawMapTitle();
        this.alterOption(1, place ? "1" : "0");
        this.sendMap();
    }

    /** The name in the small window is a picture: each mode has its own (0x404480). */
    drawMapTitle() {
        for (const [mode, name] of Object.entries(MAP_TITLES)) {
            if (!(name in this.screen.items)) continue;
            this.screen.show(name, mode === this.modeLetter);
            if (mode === this.modeLetter) this.screen.tile(name, this.mapPlace);
        }
        this.screen.enable("map_wnd_arrow_left", this.mapPlace > 0);
        this.screen.enable("map_wnd_arrow_right", this.mapPlace < this.mapCount - 1);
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
        this.drawMapTitle();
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
        if (!this.canStart || this.play || this.starting || this.watch.pending) return;
        this.syncRoomOption();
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
        if ((mode === "N" || mode === "Y") && !place && !random && (!map || map === "노맵")) {
            cells = offerPieceSeed();
        }
        this.send("Room_OrderTypeLetsGameStartTetris", {
            map, place, random, cells, _5: 1,
            players: this.members.map((member) => member?.member ?? ""),
            teams: this.members.map((member) => member?.team ?? 0),
        });
    }

    // ---- A game

    start({ map, players, teams, place, random, cells }) {
        releaseFocus();
        clearTimeout(this.resultTimer);
        this.resultTimer = null;
        this.hideResult();
        if (this.practising) this.finish();
        Object.assign(this, { inGame: true, starting: false, void: false, mapsOpen: false,
                              mapPlace: place, random, map });
        this.watch.waiting = 0;
        this.screen.show("_overlay", false);
        this.hideNextClose();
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
                                    lines: 0, combo: 0, maxCombo: 0xff, rank: undefined, figures: null, change: 0,
                                    skips: 0, shadowDone: false, shadowTimeover: false,
                                    finishAt: 0, endPressedAt: 0, remaining: 0, cleared: 0 });
            this.resetMemberItems(member, plays);
            if (plays) {
                if (mode === "H") {
                    member.field.fill([]);
                    member.board.setTarget(this.mapCells, true);
                } else {
                    member.field.fill(this.mapCells);
                    member.board.setTarget(null);
                }
            }                                   // the map stays with who sits out
            member.board.draw(member.field);
            member.board.items.random.element.hidden = true;
            member.plate.show("rank", false);
        }
        this.bombClock = 0;
        if (this.withItems) this.arrangeFields();
        this.say(STARTED);
        this.drawPlates();
        this.updateAllItemUI();
        this.participants = this.playing;
        this.frozen = false;
        if (mode === "R") this.initRace();
        else if (mode === "S") this.initSurvival();
        else if (mode === "H") this.initPainting();
        this.checkTimer = setTimeout(() => {
            if (this.isHost) this.send("Room_OrderTypeGameInfoToS");
        }, 3000);
        if (this.me.state === PLAYING) {
            const seed = mode === "N" || mode === "Y" ? confirmedPieceSeed(cells) : null;
            this.begin(this.me.field, null, seed);
        }
        this.drawButtons();
    }

    /** A game alone while one waits. Nobody else hears of it. */
    practise() {
        const { me } = this;
        if (this.play || me.state === PLAYING || this.watch.own || this.starting) return;
        releaseFocus();
        this.hideResult();
        this.practising = true;
        this.showPractice(true);
        this.screen.show("_overlay", false);
        // 0x574890 -> 0x4e33a0 -> 0x581310 -> 0x41ffd0(0): starting practice hides
        // the player's own rank tile (while other players keep theirs).
        me.plate?.show?.("rank", false);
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
        this.resetMemberItems(me, true);
        this.bombClock = 0;
        if (mode === "H") {
            me.board.setTarget(cells, true);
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

    /** A moving sign in place of the mode's (0x41db10). */
    showPractice(shown) {
        const sign = this.screen.items.selfexe_ani;
        this.screen.show("game_mode", !shown);
        this.screen.show("selfexe_ani", shown);
        if (shown) sign?.animation?.play(0, 0);
        else sign?.animation?.stop();
    }

    /** The countdown and the player's own game. */
    begin(field = this.me.field, practice = null, pieceSeed = null) {
        releaseFocus();
        const useful = this.lobby.day, mode = this.modeLetter;
        this.me.board.prepare();
        this.hideNextClose();
        const emblem = this.lobby.ownProfile?.emblem ??
            this.lobby.members.get(this.lobby.name)?.emblem;
        // 0x4c49d0: no Happy Cube in the practice arena (k23e 01D0A) or Single Mode (Z).
        this.happyActive = !practice && !this.practising && mode !== "Z" &&
            this.lobby.subId !== "01D0A" &&
            gameRandom.below(100) < (emblem === "T20041" ? 5 : 4);
        this.happyGroup = null;
        this.mainLevel = 0;
        this.play = new Play(field, this.events, holdLimit(this.rules, useful?.hold),
                             { types: mode === "H" ? 11 : 7, items: this.withItems,
                               happy: this.happyActive, pieceSeed, deferQueue: true });
        this.time = 0;
        this.countdown = COUNTDOWN;
        this.resetNextClose(mode !== "Z" && !useful?.next);
        this.last = performance.now();
        ticks.onmessage = () => this.tick(performance.now());
        ticks.postMessage(true);
        this.open = NEXT;
        if (practice) this.initPracticeMode(practice);
        if (mode === "S") this.hideSurvivalTimer();
        if (mode === "H") this.updatePaintingUI();
        if (mode === "R" && practice) this.drawRace();
        this.drawHold();
        this.drawNumbers();
        if (this.withItems) {
            this.play.fast = this.me.speed > 0;
            this.play.slow = this.me.slow > 0;
            this.drawNext();
            this.updateAllItemUI();
        }
        this.screen.items.hsv_start.animation.play(0, 1);
        sound("start");
        // CTetSingleScene::vf38 starts the four next-close sprites with the next cue.
        if (mode === "Z" && !useful?.next) sound("next");
        this.startMusic();
        this.touch?.show();
    }

    /** The first draw of a visit plays the sixth slot; later ones are random (0x4b8e40). */
    startMusic() {
        if (!options.music) return;             // the desktop wrapper (0x4b90d0) skips rand()
        const randomSlot = gameRandom.below(MUSIC.game.length);
        const slot = this.musicOverride ? 5 : randomSlot;
        this.musicOverride = false;
        playMusic(MUSIC.game[slot]);
    }

    tick(now) {
        if (!this.play) {
            // In Painting a host who is out still owns the shadow deadline and the
            // remaining players' finish checks; keep its clock running until the result.
            if (!(this.inGame && this.modeLetter === "H" && this.painting)) return;
            const elapsed = now - this.last;
            this.last = now;
            this.painting.elapsed = (this.painting.elapsed ?? 0) + elapsed;
            this.tickPaintingWarning(this.painting.elapsed);
            this.tickShadow(now);
            return;
        }
        const time = now - this.last;
        this.last = now;
        this.showWatchers(now);
        this.tickNextClose(time);
        if (this.countdown > 0) {
            this.countdown -= time;
            if (this.modeLetter === "S" && this.timer) this.tickSurvival(time);
            if (this.countdown > 0) return;
            this.report("RoomOrderTypePostGameStartTetris");
            // 0x4e29e0 does not tick the matrix on this frame; the first piece is
            // spawned by 0x580bd0 on the next frame, with the spawn freeze after that.
            return;
        }
        this.time += time;
        if (this.modeLetter === "H" && this.painting) {
            this.painting.elapsed = (this.painting.elapsed ?? 0) + time;
            this.tickPaintingWarning(this.painting.elapsed);
            this.tickShadow(now);
            if (!this.play) return;
        }
        if (this.frozen) {
            this.drawTime();
            return;
        }
        this.keys.update(time);
        const softDrop = this.keys.softDrop();
        // 0x580bd0/0x580c37: the matrix clock only runs when it is spawning, active,
        // or woken this frame by held Down; the spawn freeze is skipped.
        const matrixClock = this.withItems && !!this.play
            && (!this.play.piece || this.play.piece.active || softDrop < Infinity);
        this.play?.update(time, softDrop);
        // 0x580bd0 runs the matrix clock (bombs and dark) after its gravity tick;
        // 0x4e1a90 then ticks the other item timers after the matrix tick.
        if (this.withItems) {
            if (matrixClock) this.tickMatrixClock(time);
            this.tickItemTimers(time);
        }
        if (this.modeLetter === "S" && this.timer) this.tickSurvival(time);
        this.drawTime();
    }

    /** The desktop writes its field from the countdown on, but not in practice (0x66e527). */
    showWatchers(now) {
        const watched = this.lobby?.social?.watched;
        if (!watched || this.practising || this.me?.state !== PLAYING) return;
        watched.update(now, () => this.ownField());
    }

    ownField() {
        const { play, me } = this, hold = play.held === null ? null
            : play.heldBox ?? new Piece(play.held).box;
        return {
            seat: this.seat, piece: play.piece,
            cells: seenCells(play.field.cells, this.modeLetter === "H" ? this.mapCells : null),
            next: play.queue.slice(0, NEXT).map((type, at) => play.boxAt(at) ?? new Piece(type).box),
            hold: hold && play.holds.used >= play.holds.most
                ? Array.from(hold, (cell) => cell && GREY) : hold,
            items: this.withItems ? me.items : [], turns: me.turns,
        };
    }

    act(action) {
        if (!this.play || this.countdown > 0 || !this.play.piece) return false;
        if (this.withItems && this.me.reverse > 0) {
            if (action === "left") action = "right";
            else if (action === "right") action = "left";
        }
        // CTetMatrix_Shadow::vf24: Painting skips the piece where the other modes hold it.
        if (this.modeLetter === "H" && action === "hold") return this.skipPiece();
        const piece = this.play.piece;
        // 0x4e7314 compares the matrix anchor x (piece+4), which is left + OFFSET_X.
        const anchorX = piece.left + (piece.offsetX ?? 0);
        const done = this.play.act(action);
        if (done) {
            if (action === "hold") {
                // CTetMatrix::m_57c100 calls CTetSceneManager::vf58 (hold) and then plays it again.
                sound("hold");
                sound("hold");
            } else {
                const name = DONE[action];
                if (name) sound(name);
            }
        } else if (action === "left" || action === "right") {
            if (piece.lastFailX !== anchorX) sound("movefail");
            piece.lastFailX = anchorX;
        } else {
            const name = FAILED[action];
            if (name) sound(name);
            if (action === "hold") this.tellHoldLimit();
        }
        return done;
    }

    /** CTetMatrix::vf18: the hold limit message, or the PC-room 5+5 one. */
    tellHoldLimit() {
        const kind = this.rules?.[5];
        const number = this.lobby?.pcPromo ? 5245
            : kind === "S" ? 7002 : kind === "P" ? 7001 : 7000;
        const text = this.lobby?.pack?.texts?.[number];
        if (text) this.tell(text.trim(), 5);
    }

    /** Action 4 (0x4e7200 case 4): the sound plays on keydown and every repeat while
     *  a polyomino exists (CTetMatrix::vf24 checks the piece first). */
    softDropSound() {
        if (!this.play?.piece || this.countdown > 0) return;
        sound("softdrop");
    }

    /** What happens in the player's own game. */
    get events() {
        const { me } = this;
        return {
            moved: () => this.drawPiece(),
            next: () => { this.touch?.pieceChanged(); this.drawNext(); },
            held: () => this.drawHold(),
            softDrop: (rows?: number) => this.softDropped(rows),
            landed: (piece, landing) => this.landed(me, piece, landing),
            stuck: (piece) => {
                if (piece) this.report("Room_OrderTypePolyMinoPutPieceTetris", wire(piece));
                this.finish();
            },
        };
    }

    softDropped(rows = 1) {}                // Single Mode adds one point per row

    landed({ board }, piece, { rows, hardRows = rows, hard = false, lines, spin, combo, kind, ton10 }) {
        // 0x580bd0 with no active polyomino calls 0x4c99d0: held keys stop repeating
        // (and the soft-drop bubbling stops) until they are pressed again.
        this.keys?.suppressRepeats?.();
        const { field } = this.play, mode = this.modeLetter;
        const me = this.me;
        if (this.withItems && me.blind > 0) {
            me.blind = Math.max(0, me.blind - 1);
            if (me.blind < 2) me.blind = 0;
            this.drawNext();
            this.updateItemVisuals(me);
        }
        let raceTargets = null;
        if (mode === "R" && lines.length) {
            raceTargets = [];
            for (const row of lines) {
                if (row < -HIDDEN_ROWS || row >= ROWS) continue;
                for (let column = 0; column < 10; column++) {
                    if (isTargetCell(field.at(column, row))) raceTargets.push([column, row]);
                }
            }
        }
        if (piece.type === TON10 || ton10) {
            if (this.withItems && !me.landedOnce) {
                me.landedOnce = true;
                this.updateItemVisuals(me);
            }
            // Desktop sends the matrix anchor coordinates (piece+4/+8 = 4,-1 at spawn);
            // the browser's box top-left is one less in both axes.
            this.report("Room_OrderTypeTon10Tetris",
                        { _1: (piece.left + 1) >>> 0, _2: (piece.top + 1) >>> 0 });
            tenTons(field, piece.left + 1, piece.top + 1);
            this.settleHappyGroup(false);
            board.draw(field);
            sound("tt3ton10drop");
            this.raiseLevelAfterLock();
            this.warn();
            this.drawNumbers();
            return;
        }
        if (this.withItems && !me.landedOnce) {
            me.landedOnce = true;
            this.updateItemVisuals(me);
        }
        this.report("Room_OrderTypePolyMinoPutTetris", wire(piece));
        board.showLanded(piece, hard);
        sound(hard ? "harddrop" : "lockdown");
        if (piece.happy) this.trackHappyCube(piece);
        if (this.withItems && lines.length) {
            const limit = this.itemLimit(me);
            for (const item of itemsInRows(field, lines)) {
                if (!addItem(me.items, item, limit)) continue;
                this.report("Room_OrderTypeItemGetTetris", { _1: item, _2: me.turns ?? 0 });
                me.turns = 0;
                sound("item_getitem");
            }
            this.updateItemVisuals(me);
        }
        field.remove(lines);
        if (mode !== "H" && (lines.length || spin)) this.settleHappyGroup(true);
        board.draw(field);
        if (kind !== NOTHING) {
            board.showLines(lines, kind, piece.top);
            const fx = "RS".includes(mode) && CLEARED_FX[kind];
            sound(fx || CLEARED[kind][1]);
        }
        const ordinary = mode !== "R" && mode !== "S" && mode !== "H";
        if (ordinary) {
            const players = (this.participants ?? this.playing)
                .filter((one) => one.state === PLAYING).length || 1;
            const seconds = this.time / 1000;
            this.attack(sent(kind, players, seconds), kind);
            if (combo > 2) {
                const more = sentByCombo(combo, players, seconds);
                if (more) {
                    this.report("Room_OrderTypeComboTetris", { _1: combo - 1, _2: more });
                    this.attack(more, BY_COMBO);
                }
            }
        }
        // 0x4e3650 sends attacks first; 0x4e35a0 sends CheckCollapse after it.
        if (kind !== NOTHING) {
            this.report("Room_OrderTypeCheckCollapseTetris", { _1: Number(!!spin), _2: kind });
        }
        if (combo > 1) board.showCombo(combo - 1);
        if (combo > 1) {
            // 0x4e2400: 1..5 -> combo_01..05, 6 and 7 -> combo_06, 8+ -> combo_08.
            const count = combo - 1;
            sound(count >= 8 ? "combo_08" : count >= 6 ? "combo_06" : `combo_0${count}`);
        }
        if (this.practising) {
            if (mode === "S" && this.timer) this.timer.practiceLines += lines.length;
            this.raiseLevel(this.play.tally.lines);
        } else {
            this.me.combo = this.play.tally.comboCount ?? this.play.tally.combo;
            if (this.me.combo > 0) this.me.maxCombo = this.me.combo;
            this.addLines(this.me, lines.length);
        }
        if (mode === "H" && this.painting && this.play) this.updatePainting();
        if (this.withItems && lines.length) {
            const item = rollItem(this.play.combo);
            if (item !== NO_ITEM && this.play.putItem(item)) this.drawNext();
        }
        // Last, because finishing the race stops this.play (0x589110).
        if (mode === "R" && this.race && lines.length) this.raceCleared(raceTargets);
        if (!this.play) return;
        this.warn();
        this.drawNumbers();
    }

    /** Gravity level: floor(highest active lines / 10), stored as a high-water mark
     *  in +0x224 (0x57c660). Each gravity tick (0x4c08f0) reads that stored level.
     *  Painting's Shadow matrix overrides vf14 as a no-op, so its level stays 0. */
    addLines(member, lines) {
        member.lines += lines;
        if (!this.practising) this.refreshLevel();
    }

    /** 0x57c660 runs after every local landing, including the ten tons (0x580190). */
    raiseLevelAfterLock() {
        if (!this.practising) this.refreshLevel();
    }

    refreshLevel() {
        if (!this.play || this.modeLetter === "H") return;
        const players = this.participants ?? this.playing;
        const most = players.reduce(
            (max, one) => one.state === PLAYING ? Math.max(max, one.lines ?? 0) : max, 0);
        const level = levelOf(most);
        if (level > (this.mainLevel ?? 0)) {
            this.mainLevel = level;         // the shown level only goes up (jle 0x57c6a3)
            this.showLevel();
        }
        this.play.level = this.mainLevel ?? 0;
    }

    raiseLevel(lines) {
        if (!this.play || this.modeLetter === "H") return;
        const level = levelOf(lines);
        if (level > (this.mainLevel ?? 0)) {
            this.mainLevel = level;
            this.showLevel();
        }
        this.play.level = this.mainLevel ?? level;
    }

    showLevel() {
        if (!this.play || !this.me) return;
        if (this.modeLetter === "R" && this.screen.items.R_hsv_levelup) {
            this.screen.items.R_hsv_levelup.animation?.play(0, 1, { wait: 300 });
            this.me.board.items.levelBack?.animation?.play(0, 1);
        } else this.me.board.showLevel();
        sound("Levelup");
        this.drawNumbers();
    }

    /** FUN_00572900: the number of opponents an attack is multiplied by for +0x924. */
    attackRecipients() {
        const counts = [0, 0, 0, 0];
        let lastTeam = 0;
        for (const member of this.members ?? []) {
            if (!member) continue;
            // FUN_004e1000/1030/1020: starting/playing/out participants count;
            // waiting non-participants do not.
            if (member.state !== PLAYING && member.state !== OUT) continue;
            const team = member.team ?? 0;
            if ((team >>> 0) > 3) continue;
            counts[team]++;
            if (team >= 1 && team <= 3) lastTeam = team;
        }
        const total = counts[0] + counts[1] + counts[2] + counts[3];
        if (counts[0] > 1) return total - 1;
        if (counts[lastTeam] === 1) return total - 1;
        if (counts.filter((count) => count > 0).length > 1) {
            const mine = this.me?.team ?? 0;
            let recipients = 0;
            for (let team = 1; team <= 3; team++) if (team !== mine) recipients += counts[team];
            return recipients;
        }
        return 0;
    }

    attack(lines, kind) {
        if (!lines) return;
        this.play.tally.sent += lines * this.attackRecipients();
        this.report("Room_OrderTypeGarbageSendTetris",
                  { _1: lines, _2: gameRandom.below(10), _3: kind });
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

    // ---- Happy Cube tracker (0x4c85f0, 0x4c8aa0)

    clearHappyField(field = this.play?.field ?? this.me?.field) {
        if (!field) return;
        let changed = false;
        const { cells } = field;
        for (let at = 0; at < cells.length; at++) {
            if (!isHappyMark(cells[at])) continue;
            cells[at] = HAPPY_OMINO;
            changed = true;
        }
        return changed;
    }

    /** A Happy Cube with a bomb block still has that block beside its three faces. */
    happyBombNear(field) {
        const { cells } = field;
        for (let row = -HIDDEN_ROWS; row < ROWS; row++) for (let column = 0; column < COLUMNS; column++) {
            if (!isHappyMark(field.at(column, row))) continue;
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                const x = column + dx, y = row + dy;
                if (x < 0 || x >= COLUMNS || y < -HIDDEN_ROWS || y >= ROWS) continue;
                const cell = field.at(x, y);
                if (cell >= 0x27 && cell <= 0x2e) return true;
            }
        }
        return false;
    }

    trackHappyCube(piece) {
        const field = this.play?.field ?? this.me?.field;
        if (!field) return;
        const cells = [...cellsOf(piece.box)];
        if (this.modeLetter === "H" && this.painting) {
            const mask = this.painting.mask;
            let inside = !!mask;
            for (const [x, y] of cells) {
                const column = piece.left + x, row = piece.top + y;
                if (column < 0 || column >= COLUMNS || row < 0 || row >= ROWS ||
                    !mask[row * COLUMNS + column]) { inside = false; break; }
            }
            if (inside) this.awardHappyCube(1);
            this.clearHappyField(field);     // m_56f410 clears the tracker after every piece
            this.happyGroup = null;
            return;
        }
        // 0x4c85f0 keys the group by the piece's top-right block and marks it with the face.
        let face = null;
        for (const [x, y, cell] of cells) {
            if (cell !== HAPPY_CELL) continue;
            const column = piece.left + x, row = piece.top + y;
            if (!face || column > face.column || column === face.column && row < face.row) {
                face = { column, row };
            }
        }
        if (face && field.at(face.column, face.row) === HAPPY_CELL) {
            field.set(face.column, face.row, HAPPY_FACE);
        }
        const markers = cells.filter(([, , cell]) => cell === HAPPY_CELL).length;
        this.happyGroup = { active: true, total: cells.length, markers };
    }

    settleHappyGroup(gated = false) {
        if (!this.happyGroup?.active) return;
        const field = this.play?.field ?? this.me?.field;
        if (!field) return;
        const group = this.happyGroup;
        let remaining = 0;
        for (const cell of field.cells) if (isHappyMark(cell)) remaining++;
        const intact = remaining === group.markers &&
            (group.markers >= group.total || this.happyBombNear(field));
        if (intact) return;
        this.happyGroup = null;
        if (remaining === 0 && gated && !this.practising) this.awardHappyCube(1);
        this.clearHappyField(field);
    }

    awardHappyCube(count = 1) {
        if (!count) return;
        if (!this.practising) {
            this.channel.send("Room_GaeaGameValueSvcKorToS", { values: [
                { name: "HappyCubeEvent", value: count, _2: "" },
            ] });
        }
        this.lobby.cubes = (Number(this.lobby.cubes) || 0) + count;
        if (this.lobby.session) this.lobby.session.cubes += count;
        this.drawPoints();
        // FUN_00583900: the field burst, the HUD animation and the new count.
        this.screen.items.hsv_gain_happycube?.animation?.play(0, 1);
        this.screen.items.happyc_effect_f?.animation?.play(0, 1);
        this.lobby.screen.text("text_happycube_count", this.lobby.cubes);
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
            member.liveRank = 0;
            member.racePair = [0xffff, 0];
        }
        this.race = {
            goal, teamMode, total: this.me?.raceGoal ?? goal,
            sentClear: false, seat: 0, f0: 0, f2: 0, somebody: false, alerted: false,
        };
        const { screen } = this;
        for (const name of ["progressive_R_guage", "group_R_team_your_number",
                            "group_R_team_my_number", "group_R_your_number", "group_R_my_number"]) {
            if (name in screen.items) screen.show(name, true);
        }
        this.hideRaceMarkers();
        this.refreshRaceGrid(false);
        this.updateRaceRanks(true);
        this.drawRace();
    }

    /** One marker of the Race list: x and y are absolute screen coordinates. */
    setRaceMarker(name: string, x: number, y: number, tile: any = undefined) {
        const { screen } = this, item = screen.items[name];
        if (!item) return;
        const prefix = name.startsWith("R_team_my_") ? "group_R_team_my_number"
            : name.startsWith("R_team_your_") ? "group_R_team_your_number"
            : name.startsWith("R_your_") ? "group_R_your_number" : "group_R_my_number";
        const parent = screen.items[prefix];
        const [left, top] = parent?.at ?? [0, 0];
        item.element.style.left = `${x - left}px`;
        item.element.style.top = `${y - top}px`;
        if (tile !== undefined) screen.tile(name, tile);
        screen.show(name, true);
    }

    ensureRaceGrid() {
        if (this.raceGrid) return this.raceGrid;
        const { screen } = this, group = screen.items.group_remode;
        const key = "tet4/images/remode/r_block01.hsv";
        if (!group || !screen.pack?.animations?.[key]) return this.raceGrid = [];
        const template = screen.items.R_block?.animation;
        const shared = template ? template.load() : null;
        const [gx, gy] = group.at, grid = this.raceGrid = [];
        for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLUMNS; col++) {
            const element = document.createElement("div");
            Object.assign(element.style, {
                position: "absolute", left: `${418 + col * 22 - gx}px`,
                top: `${107 + row * 22 - gy}px`, width: "22px", height: "22px",
                pointerEvents: "none",
            });
            element.hidden = true;
            group.element.append(element);
            const animation = new Animation(screen.pack, key, element);
            if (shared) {
                animation.load = async () => {
                    const pictures = await shared;
                    animation.pictures = pictures;
                    return pictures;
                };
            }
            grid.push({ element, animation, on: false });
        }
        return grid;
    }

    hideRaceGrid() {
        for (const cell of this.raceGrid ?? []) {
            if (!cell.on) continue;
            cell.on = false;
            cell.animation.stop();
            cell.element.hidden = true;
        }
    }

    /** The R_block 10x20 grid marks the target blocks still in the field (vf7c/vf80). */
    refreshRaceGrid(fromField = false) {
        if (this.modeLetter !== "R" || !this.race) return;
        const grid = this.ensureRaceGrid();
        if (!grid.length) return;
        const field = this.play?.field ?? this.me?.field;
        const live = this.practising || this.me?.state === PLAYING;
        for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLUMNS; col++) {
            const cell = grid[row * COLUMNS + col];
            const on = fromField
                ? live && !!field && isTargetCell(field.at(col, row))
                : isTargetCell(this.mapCells[row * COLUMNS + col] ?? 0);
            if (on === cell.on) continue;
            cell.on = on;
            if (on) cell.animation.play(0, 0);
            else { cell.animation.stop(); cell.element.hidden = true; }
        }
    }

    playRaceBloom(col, row) {
        if (row < 0 || row >= ROWS || col < 0 || col >= COLUMNS) return;
        const { screen } = this, group = screen.items.group_remode;
        const key = "tet4/images/remode/r_ani_blockbloom.hsv";
        if (!group || !screen.pack?.animations?.[key]) return;
        const element = document.createElement("div");
        Object.assign(element.style, {
            position: "absolute", width: "0px", height: "0px", pointerEvents: "none",
        });
        group.element.append(element);
        const animation = new Animation(screen.pack, key, element);
        animation.load().then(() => {
            if (!this.race) return element.remove();
            const [left, top, width, height] = animation.bounds();
            const [gx, gy] = group.at;
            const cx = 418 + col * 22 + 11 - gx, cy = 107 + row * 22 + 11 - gy;
            element.style.left = `${cx - (left + width / 2)}px`;
            element.style.top = `${cy - (top + height / 2)}px`;
            const which = ["ani_1", "ani_2", "ani_3"][Math.floor(Math.random() * 3)];
            animation.play(which, 1, { from: Math.random() * 100 });
            setTimeout(() => { animation.stop(); element.remove(); }, 1000);
        }).catch(() => element.remove());
    }

    playMyList(rank) {
        const item = this.screen.items.R_mylistani;
        const which = ["ani_01", "ani_02", "ani_03", "ani_04", "ani_05", "ani_last"]
            [Math.min(Math.max(rank || 1, 1), 6) - 1];
        item?.animation?.play(which, 1, { stay: true });
    }

    hideRaceMarkers() {
        const { screen } = this;
        for (const name of Object.keys(screen.items)) {
            if (/^R_(my|your|team_my|team_your)_number/.test(name)) screen.show(name, false);
        }
        for (const name of ["R_mylistani", "R_blockbloom", "R_blockmove", "R_block", "R_hsv_levelup",
                            "R_eff_clear", "R_eff_clear_you", "R_eff_clear_you1", "R_eff_clear_you2",
                            "R_eff_clear_you3", "R_eff_clear_you4"]) {
            const item = screen.items[name];
            if (item) { item.animation?.stop(); screen.show(name, false); }
        }
        this.hideRaceGrid();
    }

    racePlaceOf(member) {
        return member === this.me ? 0 : member.seat + (member.seat < this.seat);
    }

    playRaceClear(member) {
        if (!member) return;
        const { screen } = this, place = this.racePlaceOf(member);
        if (place === 0) screen.items.R_eff_clear?.animation?.play(0, 1);
        else {
            const name = place === 1 ? "R_eff_clear_you" : `R_eff_clear_you${place - 1}`;
            screen.items[name]?.animation?.play(0, 1);
        }
    }

    /** judge::SomebodyFinished: once, the finisher's team (or the finisher) clears. */
    showRaceFinished(seat) {
        const { race, me } = this, finisher = this.members[seat];
        if (!race || !finisher) return;
        if (race.teamMode) {
            for (const member of this.participants ?? []) {
                if (!member || member.team !== finisher.team) continue;
                this.playRaceClear(member);
                if (member === me) sound("RmClear");
            }
        } else {
            this.playRaceClear(finisher);
            if (seat === this.seat) sound("RmClear");
        }
    }

    /** CTetMainBody_Race::vf74 (0x58a960): judge pairs decide who is compared, and every
        participant whose place changes makes its rank sound. */
    updateRaceRanks(initial = false) {
        const { race, me } = this;
        if (!race || !me || this.practising) return;
        const players = (this.participants ?? [me]).filter(Boolean);
        const entries = players.map((member) => ({
            member,
            pair: member.racePair,
            remaining: member.remaining ?? 0,
            playing: this.practising || member.state === PLAYING,
            old: member.liveRank ?? 1,
        }));
        const ranked = raceLiveRanks(entries);
        const playingCount = ranked[0]?.playingCount ?? 0;
        let myOld = me.liveRank ?? 1;
        for (const { member, liveRank, old } of ranked) {
            member.liveRank = liveRank;
            if (initial || liveRank === old) continue;
            if (liveRank < old) sound(liveRank === 1 ? "RmRankup" : "RmRankup2");
            else sound(liveRank === playingCount ? "RmRankdn2" : "RmRankdn");
        }
        if (initial) {
            if (players.includes(me)) this.playMyList(me.liveRank ?? 1);
            return;
        }
        if (me.liveRank !== myOld) this.playMyList(me.liveRank);
        if (!race.alerted && playingCount > 1) {
            const total = race.total || 0;
            if (total > 0 && ranked.some(({ member, liveRank }) => member !== me && liveRank === 1
                    && Math.trunc((member.remaining ?? total) * 100 / total) < 20)) {
                race.alerted = true;
                sound("RmGoalAlert");
            }
        }
    }

    raceCleared(targets = []) {
        const { race, me } = this;
        if (!race || !me) return;
        const removed = targets.length;
        if (removed) {
            for (const [col, row] of targets) this.playRaceBloom(col, row);
            const key = race.teamMode ? me.team : me.seat;
            for (const member of this.participants ?? [me]) {
                if ((race.teamMode ? member.team : member.seat) !== key) continue;
                member.remaining = Math.max(0, (member.remaining ?? 0) - removed);
            }
            me.cleared = (me.cleared ?? 0) + removed;
            me.fieldTargets = Math.max(0, (me.fieldTargets ?? race.goal) - removed);
            sound(`RmBlkClr${Math.min(removed, 6)}`);
            this.refreshRaceGrid(true);
        }
        this.updateRaceRanks();
        this.drawRace();
        this.sendGage();
        if (me.remaining === 0) {
            if (this.practising) {
                this.finish();
                return;
            }
            if (!race.sentClear && this.play) {
                race.sentClear = true;
                const clear = iAmClearFields(this.seat, this.play.holds.used, 1);
                this.report("Room_OrderTypeIAmClearTetris", clear);
                this.somebodyFinished(clear);
            }
        } else if (race.teamMode && me.fieldTargets === 0 && this.play) {
            me.fieldTargets = race.goal;
            this.report("Room_OrderTypeMapUpdateTetris", { seat: this.seat, map: "" });
        }
    }

    sendGage() {
        if (this.modeLetter !== "R" || !this.race || !this.me ||
            this.practising || this.me.state !== PLAYING) return;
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
        const member = this.members[seat], reported = values[seat];
        if (member && reported !== 0xFFFFFFFF) {
            member.remaining = reported;
            if (this.race.teamMode && member.team && member.team === this.me?.team) {
                // 0x58be1e-0x58be5f: only the reporting gamer and local Me are
                // reconciled to their minimum; other team mates wait for their
                // own GageInfo/local-clear update.
                const least = Math.min(this.me.remaining ?? reported, reported);
                member.remaining = least;
                if (this.me) this.me.remaining = least;
            }
        }
        this.updateRaceRanks();
        this.drawRace();
    }

    drawRace() {
        if (this.modeLetter !== "R" || !this.race) return;
        const { screen, race, me } = this;
        this.drawNumbers();
        const total = race.total ?? me?.raceGoal ?? 0, left = me?.remaining ?? total;
        const bar = screen.items.progressive_R_guage;
        if (bar) {
            const fraction = total > 0 ? Math.min(Math.max((total - left) / total, 0), 1) : 0;
            bar.element.style.overflow = "hidden";
            bar.element.style.height = `${Math.round(fraction * bar.size[1])}px`;
        }
        if (!total || this.practising) return;
        for (const name of Object.keys(screen.items)) {
            if (/^R_(my|your|team_my|team_your)_number/.test(name)) screen.show(name, false);
        }
        const players = (this.participants ?? [me]).filter(Boolean);
        const yOf = (remaining, base) => base - Math.floor(remaining * 0x10d / total);
        if (!race.teamMode) {
            for (const member of players) {
                const remaining = Math.max(0, member.remaining ?? total);
                if (member === me) {
                    const name = `R_my_number_${this.seat + 1}`;
                    this.setRaceMarker(screen.items[name] ? name : "R_my_number_1",
                        637, yOf(remaining, 0x1e8));
                } else {
                    const name = `R_your_number_${member.seat + 1}`;
                    if (screen.items[name]) this.setRaceMarker(name, 639, yOf(remaining, 0x1eb), member.seat);
                }
            }
        } else {
            const teams = new Map();
            for (const member of players) {
                if (!member.team) continue;
                const now = teams.get(member.team) ?? total;
                teams.set(member.team, Math.min(now, member.remaining ?? total));
            }
            for (const [team, remaining] of teams) {
                if (team === me?.team) {
                    const name = `R_team_my_number_${Math.min(team, 6)}`;
                    this.setRaceMarker(screen.items[name] ? name : "R_team_my_number_1",
                        637, yOf(Math.max(0, remaining), 0x1e8), team - 1);
                } else {
                    const name = `R_team_your_number_${Math.min(team, 6)}`;
                    if (screen.items[name]) this.setRaceMarker(name, 639, yOf(Math.max(0, remaining), 0x1ec), team - 1);
                }
            }
        }
    }

    somebodyFinished(message) {
        if (this.modeLetter === "R") {
            if (!this.inGame) return;
            const { seat, _0: cleared, _2: flag } = message;
            const member = this.members[seat];
            if (member) {
                member.raceFinished = true; member.finishAt = this.time;
                member.racePair = [0x10000, 0];
            }
            if (this.race) Object.assign(this.race, { seat, f0: cleared, f2: flag });
            if (!this.race || this.race.somebody) return;
            this.race.somebody = true;
            this.showRaceFinished(seat);
            // judge::SomebodyFinished (0x589110): stop every matrix and clear the gamer state
            // before the server's result arrives.
            const localPlaying = this.me?.state === PLAYING && !!this.play;
            for (const one of this.participants ?? []) {
                if (!one) continue;
                one.state = WAITING;
                one.board?.warn?.(false);
            }
            if (localPlaying) this.finish({ out: 0 });
            this.drawPlates();
            this.drawButtons();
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
        if (this.modeLetter !== "R" || !this.race) return;
        const member = this.members[seat];
        if (!member) return;
        // 0x58901c-0x58906b: Race checks the SENDER's gamer+0x878; if it is zero
        // while local Me is playing, answer IAmClear with Me's own hold-swap count
        // and do not apply the map, even when the sender is remote.
        if (this.me?.state === PLAYING && (member.remaining ?? 0) === 0) {
            this.report("Room_OrderTypeIAmClearTetris",
                        iAmClearFields(this.seat, this.play?.holds.used ?? 0, 1));
            return;
        }
        const cells = this.mapCells.length ? this.mapCells : this.cellsOf(this.map);
        if (member === this.me && this.play) {
            this.play.field.fill(cells);
            if (this.play.piece && !this.play.field.fits(this.play.piece)) {
                this.play.piece.top = this.play.field.landing(this.play.piece);
            }
            this.me.field.fill(cells);
            this.settleHappyGroup(false);
            this.me.board.draw(this.me.field);
            this.refreshRaceGrid(false);
            this.drawPiece();
        } else {
            member.field.fill(cells);
            member.board.draw(member.field);
        }
        member.fieldTargets = this.race.goal;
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
        this.hideSurvivalTimer();
    }

    /** The mark and its animations; what is behind them stays (S_timerback). */
    hideSurvivalTimer() {
        const { screen } = this;
        if (screen.items.S_timerimg) screen.show("S_timerimg", false);
        // m_591100 keeps S_timerani hidden; S_timeroutani pulses once per threshold.
        if (screen.items.S_timerani) {
            screen.items.S_timerani.animation?.stop();
            screen.show("S_timerani", false);
        }
        if (screen.items.S_timeroutani) {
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
            onPulse: () => this.screen.items.S_timeroutani?.animation?.play(0, 1),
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
        sound("SmLineUp");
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
            sound("SmLineUp");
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
            member.board.setTarget(this.mapCells, true);
            member.board.draw(member.field);
        }
        const now = performance.now();
        this.painting = {
            mask, total, inside: 0, outside: 0, ratio: 0, percent: 0, skips: 0,
            finished: false, clearedSent: false, timeoverSent: false,
            startedAt: now, deadline: now + SHADOW_DELAY, finishAt: 0, practiceDeadline: 0,
            elapsed: 0, warnState: 0,
        };
        this.percent = 0;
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
            this.hideSurvivalTimer();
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
                practiceDeadline: now + SHADOW_PRACTICE_LIMIT, elapsed: 0, warnState: 0,
            };
            this.percent = 0;
            this.setGameEnd(false);
            this.updatePaintingUI();
        } else this.mapCells = cells ?? [];
    }

    /** CTetSceneManager_Shadow::m_56f9e0: what is said of the time left, and its tick. */
    tickPaintingWarning(elapsed = this.painting?.elapsed ?? this.time ?? 0) {
        const painting = this.painting;
        if (!painting) return;
        const minutes = Math.floor(elapsed / 60000);
        const seconds = Math.floor((elapsed % 60000) / 1000);
        for (let again = true; again;) {
            const state = painting.warnState ?? 0, warning = PAINTING_WARNINGS[state];
            if (!warning) return;
            const [minute, second, text, font] = warning;
            if (minutes < minute || seconds < second) return;
            painting.warnState = state + 1;
            this.tell(text, font);
            if (state) sound("Tetris_TICK");
            again = state === 6 || state === 9 || state === 12;     // no break in the original
        }
    }

    updatePainting() {
        if (!this.painting || !this.me) return;
        const stats = paintingStatsOfField(this.play?.field ?? this.me.field, this.painting.mask);
        Object.assign(this.painting, {
            inside: stats.inside, outside: stats.outside, ratio: stats.ratio,
            percent: paintingPercent(stats.ratio),
        });
        this.me.ratio = stats.ratio;
        this.percent = this.painting.percent;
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
                            iAmClearFields(this.seat, this.play.holds.used, 1));
            }
        }
    }

    updatePaintingUI() {
        const { screen } = this;
        // Both numbers are seen until the next game.
        const count = this.me?.skips ?? 0;
        const skipDigits = [Math.floor(count / 100) % 10, Math.floor(count / 10) % 10, count % 10];
        const showSkip = [count >= 100, count >= 10, true];
        skipDigits.forEach((digit, at) => {
            const name = `shadow_num${at + 1}`;
            if (!screen.items[name]) return;
            screen.show(name, showSkip[at]);
            screen.tile(name, digit);
        });
        const percent = Math.max(0, Math.min(this.percent ?? 0, 100));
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
        if (this.modeLetter !== "H" || this.painting?.finished || this.frozen) return false;
        const play = this.play, me = this.me;
        if (!play?.piece || !me) return false;
        const count = me.skips ?? 0;
        if (count >= 999) return false;
        me.skips = count + 1;
        if (this.painting) this.painting.skips = me.skips;
        sound("Tetris_hold_waste_03");
        this.playSkipEffects(play.piece);
        if (!this.practising) {
            this.report("RoomOrderTypeSetSkipCountTetris", skipCountFields(this.seat, me.skips));
        }
        play.piece = null;
        this.updatePaintingUI();
        play.next();
        this.keys?.suppressRepeats?.();
        if (play.piece) {
            play.piece.active = true;
            play.fresh = true;
        }
        this.drawPiece();
        this.drawNext();
        return true;
    }

    /** CTetMatrix_Shadow::m_570ef0: a skip animation on each occupied cell of the piece. */
    playSkipEffects({ box, left, top }) {
        const { effects, size } = this.me.board;
        for (const [x, y] of cellsOf(box)) {
            effects.add(this.screen.items.hsv_skip.animation, 0, (left + x) * size, (top + y) * size);
        }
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
    }

    /** The player's own game is over; the others hear how it was. */
    finish(options: any = {}) {
        const { out = 1 } = typeof options === "object" && options ? options : {};
        if (!this.play) return;
        const mode = this.modeLetter, me = this.me;
        const { lines, sent: attacks, tetrises, spins, combo } = this.play.tally;
        const seconds = Math.max(this.time, 1);
        const minutes = seconds / 60000;
        let time = Math.round(this.time);
        const figures = {
            out, lines, tetrises, tspins: spins, max_combo: combo, attack_lines: attacks,
            cleared: 0, time: 0, speed: lines / minutes, attack_speed: attacks / minutes,
            percent: 0, skips: 0,
        };
        if (mode === "R" && this.race && me) {
            const total = this.race.total ?? me.raceGoal ?? 0;
            // 0x4e17db-0x4e183d: cleared = raceTotal - gamer+0x888, where +0x888
            // counts only this player's own cleared target blocks (not team remaining).
            const cleared = Math.max(0, me.cleared ?? 0);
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
        playMusic(MUSIC.waiting);           // local top-out switches to waiting music (0x4e3b00)
        if (!this.practising) return;
        this.practising = false;
        this.showPractice(false);
        this.say(PRACTICE_OVER);
        if (this.inGame) this.me.board.draw(this.me.field);
        else this.clear(this.me);
        // 0x4e0f40: leaving practice restores the old rank tile if the player
        // had already died in the running round.
        if (this.inGame && this.me?.state === OUT && this.me.rank !== undefined) {
            this.me.plate?.show?.("rank", true);
        }
        if (this.modeLetter === "H") { this.setGameEnd(false); this.painting = null; }
        if (this.modeLetter === "S") { this.timer = null; this.hideSurvivalTimer(); }
        if (this.modeLetter === "R") this.race = null;
        this.hadLines = true;
        this.wait();
        // Race goes on showing the stars that were left.
        if (this.modeLetter === "R") this.drawDigits("my_number_line", 3, this.me.remaining ?? 0);
    }

    stopPlay() {
        this.play = null;
        this.nextClose = null;
        this.hideNextClose();
        this.frozen = false;
        this.keys.releaseAll();
        this.touch?.hide();
        if (!(this.inGame && this.modeLetter === "H" && this.painting)) ticks.postMessage(false);
        this.screen.items.hsv_start?.animation.stop();
        this.screen.items.hsv_skip?.animation.stop();
        this.drawPiece();
        this.me?.board.warn(false);
        warn(false);
        if (this.modeLetter === "S") this.hideSurvivalTimer();
        if (this.modeLetter === "H") this.setGameEnd(false);
        if (this.itemUI) this.updateAllItemUI();
    }

    isOut(member, figures) {
        if (member.state !== PLAYING) return;
        // CTetMainBody::vf44 plays retire for every IWillDie while the game is active.
        if (this.inGame) sound("retire");
        Object.assign(member, { state: OUT, figures });
        const { playing } = this;
        if (figures.out && (playing.length || this.modeLetter !== "H")) {
            member.field.cells.forEach((cell, at, cells) => cells[at] = cell && GREY);
            member.board.draw(member.field);
        }
        if (this.itemUI) this.updateItemVisuals(member);
        if (member === this.me) this.drawPersonal();
        if (playing.length) this.drawButtons();         // the last one's stay as they are (0x4e2f70)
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
        this.finish({ out: 0 });
    }

    /** CTetMainBody::vf3c: nothing after a game without reports, or one that does not count. */
    tellRanks(reports) {
        const own = reports.find(({ member }) => member === this.lobby.name);
        if (!reports.length || (own?.void || this.void) && !this.lobby.gameCounts) return;
        this.say(ENDED);
        for (const { member, rank } of reports) {
            this.tell(format(this.lobby.pack.texts[RANK_OF], member, rank), 8);
        }
    }

    end(reports) {
        clearTimeout(this.checkTimer);
        if (this.practising) this.finish();
        this.inGame = false;
        this.participants = null;
        this.watch.waiting = 0;
        this.tellRanks(reports);
        // A server result can arrive before the local player finishes.
        // Tet4 also stops the board alarm in the result handler (0x579ecf).
        this.stopPlay();
        const own = reports.find(({ member }) => member === this.lobby.name);
        if (own && this.lobby.session) this.lobby.session.tp += Number(own.tp) || 0;
        for (const member of this.members) if (member) {
            const report = reports.find(({ member: name }) => name === member.member);
            member.state = WAITING;
            if (reports.length) member.plate?.show("rank", false);      // 0x581440
            if (!report) continue;
            member.change = signed(report.rating_after - report.rating);
            member.gained = (member.gained ?? 0) + report.rating_after - report.rating;     // in this room
            Object.assign(member, { rating: report.rating_after, grade: report.grade_after,
                                    grade_name: report.grade_name,
                                    ratingBefore: report.rating_after });
        }
        this.drawPlates();
        this.showResult(reports);
        this.void = false;
        // The result handler stops the music stream (0x579ecf); waiting music
        // only returns when the next game/room state starts it.
        playMusic();
        if (this.leaving) return this.leave();
        // CTetGamer +0x8f0 (0x405796c0): the result board stays for five seconds,
        // then returns to the waiting room and uncovers the host's Start button.
        clearTimeout(this.resultTimer);
        this.resultTimer = setTimeout(() => {
            this.resultTimer = null;
            if (this.inGame) return;
            this.hideResult();
            this.wait(true);
        }, reports.length ? RESULT_TIME : NO_RESULT_TIME);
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
                const minutes = Math.floor(seconds / 60), rest = seconds % 60;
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

    /** Hides and stops everything that belongs to a result board, keeping its frame. */
    resetResultLayers() {
        const { screen } = this;
        const resultAnimation = (name) =>
            name === "result_mebox" || name === "ef_winlose" || name === "ef_perfect" ||
            name.startsWith("levelup_") || name.startsWith("leveldown_") ||
            name === "medal_ani" || name.startsWith("new levelup_fire") ||
            name === "peaktime_result_notice" || name === "levelitem_result_notice" ||
            /^(?:pplus|pcplus|superplus|boss|pctp)_/.test(name) ||
            /^speed_bonus_0[1-6]$/.test(name);
        for (const [name, item] of Object.entries(screen.items) as [string, any][]) {
            if (item.effect) item.effect.stop();
            if (item.animation && resultAnimation(name)) item.animation.stop();
        }
        for (const [name, item] of Object.entries(screen.items) as [string, any][]) {
            if (!resultAnimation(name) && !name.startsWith("speed_bonus_")) continue;
            item.element.hidden = true;
        }
        const hide = [
            "group_levelup_other", "group_leveldown_other", "group_levelup_reward",
            "levelup_reward_bg", "levelup_reward_txt_basic", "levelup_reward_txt_tp",
            "levelup_reward_txt_item", "levelup_reward_txt_onlytp_basic",
            "levelup_reward_txt_onlytp_tp", "group_levelgage_gage",
            "group_levelgage_level_txt", "group_levelgage_level_God", "group_level_notice",
            "levelup_txt", "levelup_level", "levelup_ani", "levelup_fireworks",
            "levelup_medal", "medal_ani", "ef_winlose", "ef_perfect",
            "abnormalend_txt", "shutdown_result", "group_tetris", "group_tspin",
            "group_b2b", "group_event", "group_ef_updown",
        ];
        for (const name of hide) if (name in screen.items) screen.show(name, false);
        for (let row = 1; row <= 6; row++) {
            for (const name of [
                `rank_${row}`, `team_${row}`, `group_result_emblem${row}`,
                `group_gauge_${row}`, `id_${row}`, `level_${row}`, `rating_${row}`,
                `speed_${row}`, `attackline_${row}`, `attackspeed_${row}`, `combo_${row}`,
                `tetris_${row}`, `tspin_${row}`, `b2b_${row}`, `tp_${row + 6}`,
                `block_${row}`, `list_${row}`, `levelup_other${row}`, `leveldown_other${row}`,
            ]) {
                if (name in screen.items) screen.show(name, false);
            }
        }
    }

    /** CTetSceneManager::m_406fe0: the own-row level gauge at the bottom of the board. */
    drawLevelGauge(own) {
        const { screen } = this;
        if (!("group_levelgage_gage" in screen.items)) return;
        const view = levelGaugeView(own.grade_after ?? own.grade, own.rating_after ?? own.rating);
        screen.show("group_levelgage_gage", true);
        screen.show("group_levelgage_level_txt", !view.god);
        screen.show("group_levelgage_level_God", view.god);
        screen.text("level_txt_left", view.left);
        screen.text("level_txt_right", view.right);
        screen.text("levelgage_balloon_txt", String(view.rating));
        screen.tile("medal_recentlevel", view.recentMedal);
        screen.tile("medal_nextlevel", view.nextMedal);
        if ("levelgage_bar" in screen.items) {
            screen.get("levelgage_bar").style.width = `${Math.max(0, view.barWidth)}px`;
        }
        for (const name of ["levelgage_balloon_bg", "levelgage_balloon_txt"]) {
            if (name in screen.items) screen.get(name).style.left = `${view.balloonLeft}px`;
        }
        if (view.god) {
            screen.show("levelgage_txt_God", true);
            screen.show("levelgage_level_txt_God", true);
            screen.show("levelgage_level_txt", false);
            screen.show("levelgage_level_level", false);
            screen.show("levelgage_txt", false);
            screen.text("levelgage_level_txt_God", view.levelText);
        } else {
            screen.show("levelgage_txt_God", false);
            screen.show("levelgage_level_txt_God", false);
            screen.show("levelgage_level_txt", true);
            screen.show("levelgage_level_level", true);
            screen.show("levelgage_txt", true);
            screen.text("levelgage_level_txt", view.levelText);
            screen.text("levelgage_level_level", view.nextText);
        }
        screen.show("level_txt_left", !view.god);
        screen.show("level_txt_right", !view.god);
        screen.show("levelgage_bar", true);
        screen.show("levelgage_balloon_bg", true);
        screen.show("levelgage_balloon_txt", true);
        screen.show("medal_recentlevel", true);
        screen.show("medal_nextlevel", true);
    }

    /** CTetMainBody::m_405e60: the grade-up reward panel and its two chat lines. */
    drawLevelUpReward(own) {
        const { screen } = this;
        if (!own || Number(own.reward_tp) < 1) return;
        const view = levelupRewardView(own.rewards, own.reward_tp);
        screen.show("group_levelup_reward", true);
        screen.show("levelup_reward_bg", true);
        for (const name of ["levelup_reward_txt_basic", "levelup_reward_txt_tp",
                            "levelup_reward_txt_item", "levelup_reward_txt_onlytp_basic",
                            "levelup_reward_txt_onlytp_tp"]) {
            if (name in screen.items) screen.show(name, false);
        }
        if (view.kind === "items") {
            screen.show("levelup_reward_txt_basic", true);
            screen.show("levelup_reward_txt_tp", true);
            screen.show("levelup_reward_txt_item", true);
            screen.text("levelup_reward_txt_tp", view.tpText);
            screen.text("levelup_reward_txt_item", view.item);
        } else {
            screen.show("levelup_reward_txt_onlytp_basic", true);
            screen.show("levelup_reward_txt_onlytp_tp", true);
            screen.text("levelup_reward_txt_onlytp_tp", view.onlyTpText);
        }
        const chat = this.window("system_textwnd");
        if (chat) {
            chat.add(view.header, 3);
            chat.add(view.sentence, 3);
        }
    }

    /** CTetMainBody::m_4051c0: the grade-not-in-this-arena notice. */
    drawLevelNotice(own) {
        const { screen } = this;
        if (!own?.no_rating) return;
        screen.show("group_level_notice", true);
        screen.text("level_notice_ID", own.member || this.lobby.name || "");
        const champion = this.lobby.levelNoticeArena === "champion";
        screen.text("level_notice_txt", champion ? "[챔피언 경기장]" : "[세미프로 경기장]");
    }

    /** The two "timeservice" result notices started by m_405600. */
    drawResultNotices(own) {
        const { screen } = this;
        const itemNotice = screen.items.levelitem_result_notice;
        const hasLevelItem = this.lobby.items?.has?.("T10021") ||
            this.lobby.items?.has?.("T10022");
        const showLevelItem = !!own && hasLevelItem &&
            (Number(own.rating_after) || 0) < 52200;
        if (itemNotice) {
            if (showLevelItem) {
                screen.show("levelitem_result_notice", true);
                itemNotice.animation?.play(0, 0, { stay: true });
            } else {
                screen.show("levelitem_result_notice", false);
                itemNotice.animation?.stop();
            }
        }
        const peak = screen.items.peaktime_result_notice;
        if (peak && !this.lobby.peaktimeEvent) {
            screen.show("peaktime_result_notice", false);
            peak.animation?.stop();
        }
    }

    applyRowOpacity(row, left) {
        const { screen } = this;
        const opacity = left ? String(127 / 255) : "1";
        const names = [
            `rank_${row}`, `team_${row}`, `id_${row}`, `level_${row}`, `rating_${row}`,
            `speed_${row}`, `attackline_${row}`, `attackspeed_${row}`, `combo_${row}`,
            `tetris_${row}`, `tspin_${row}`, `b2b_${row}`, `tp_${row + 6}`,
            `block_${row}`, `list_${row}`, `ef_updown${row - 1}`,
        ];
        for (const name of names) {
            if (screen.items[name]) screen.items[name].element.style.opacity = opacity;
        }
        if (screen.items[`group_gauge_${row}`]) {
            for (const item of screen.within(screen.items[`group_gauge_${row}`])) {
                if (item.element) item.element.style.opacity = opacity;
            }
        }
    }

    showResult(reports) {
        const { screen } = this, own = reports.find(({ member }) => member === this.lobby.name);
        this.resetResultLayers();
        const groups = resultColumnGroups(this.modeLetter);
        for (const [name, shown] of Object.entries(groups)) {
            if (name in screen.items) screen.show(name, shown);
        }
        for (const name of ["group_result_emblem", "group_plusview", "group_avgspeed_bonus",
                            "group_level_txt"]) {
            if (name in screen.items) screen.show(name, true);
        }
        let anyUp = false, anyDown = false;
        for (let row = 1; row <= 6; row++) {
            const report = reports[row - 1];
            if (!report) continue;
            const columns = resultColumns(this.modeLetter, report, reports, own?.member ?? this.lobby.name);
            const voidRow = !!report.void || (report === own && !!this.void);
            screen.show(`rank_${row}`, true);
            screen.tile(`rank_${row}`, voidRow && !this.lobby.gameCounts ? 6
                : Math.max(0, Number(report.rank) - 1));
            screen.show(`team_${row}`, Number(report.team) > 0);
            if (Number(report.team) > 0) screen.tile(`team_${row}`, Number(report.team) - 1);
            screen.show(`group_result_emblem${row}`, true);
            const { gender } = this.lobby.members.get(report.member) ?? {};
            this.lobby.drawEmblem(screen.get(`group_result_emblem${row}`),
                { emblem: report.emblem || undefined, grade: report.grade_after, gender }, "xs");
            screen.show(`id_${row}`, true); screen.text(`id_${row}`, columns.id);
            screen.show(`level_${row}`, true); screen.text(`level_${row}`, columns.level);
            screen.show(`rating_${row}`, true); screen.text(`rating_${row}`, columns.rating);
            screen.show(`tp_${row + 6}`, true); screen.text(`tp_${row + 6}`, columns.tp);
            for (const column of ["speed", "attackline", "attackspeed", "combo", "block", "list"]) {
                const name = `${column}_${row}`;
                if (!(name in screen.items)) continue;
                const shown = !!columns.columns[column];
                screen.show(name, shown);
                screen.text(name, shown ? columns[column] : "");
            }
            screen.show(`group_gauge_${row}`, true);
            this.drawChange(row, Number(report.rating_after) - Number(report.rating), report);
            const gradeUp = Number(report.grade_after) > Number(report.grade);
            const gradeDown = Number(report.grade_after) < Number(report.grade);
            const up = screen.items[`levelup_other${row}`];
            const down = screen.items[`leveldown_other${row}`];
            if (gradeUp || gradeDown) {
                const changed = gradeUp ? up : down;
                const other = gradeUp ? down : up;
                if (other) { other.element.hidden = true; other.animation?.stop(); }
                if (changed) {
                    screen.show(changed.name, true);
                    changed.animation?.play(0, 1, { stay: true });
                }
                anyUp ||= gradeUp;
                anyDown ||= gradeDown;
            }
            this.applyRowOpacity(row, !!report.left);
        }
        screen.show("group_levelup_other", anyUp);
        screen.show("group_leveldown_other", anyDown);
        if (own) {
            const place = reports.indexOf(own), box = screen.items.result_mebox;
            if (box) {
                box.element.style.left = "39px";
                box.element.style.top = `${place * 38 + 104}px`;
                box.animation?.play(0, 0);
            }
            this.drawLevelGauge(own);
            this.drawLevelUpReward(own);
            this.drawLevelNotice(own);
            this.drawResultNotices(own);
            const abnormal = (!!own.void || !!this.void) && !this.lobby.gameCounts;
            if (abnormal) {
                screen.show("abnormalend_txt", true);
                this.tell(this.lobby.pack.texts[NOT_COUNTED], VOID_FONT);
                sound("TE_BG_lose1");
                if ("ef_perfect" in screen.items) {
                    screen.show("ef_perfect", false);
                    screen.items.ef_perfect?.animation?.stop();
                }
                screen.show("ef_winlose", true);
                screen.items.ef_winlose?.animation?.play("ani_lose", 1, { stay: true });
            } else {
                const gradeUp = Number(own.grade_after) > Number(own.grade);
                const gradeDown = Number(own.grade_after) < Number(own.grade);
                if (gradeUp) {
                    screen.show("ef_winlose", false);
                    screen.items.ef_winlose?.animation?.stop();
                    if ("ef_perfect" in screen.items) {
                        screen.show("ef_perfect", false);
                        screen.items.ef_perfect?.animation?.stop();
                    }
                    sound("TE_BG_RatingLevelUp");
                    this.showOwnLevelUp(own.grade_after);
                } else {
                    const perfect = this.modeLetter === "H" && Number(own.rank) === 1 &&
                        Math.trunc((Number(reports[0]?.percent) || 0) * 100) === 100;
                    if (perfect) {
                        screen.show("ef_winlose", false);
                        screen.items.ef_winlose?.animation?.stop();
                        if ("ef_perfect" in screen.items) {
                            screen.show("ef_perfect", true);
                            screen.items.ef_perfect?.animation?.play(0, 1, { stay: true });
                        }
                    } else {
                        if ("ef_perfect" in screen.items) {
                            screen.show("ef_perfect", false);
                            screen.items.ef_perfect?.animation?.stop();
                        }
                        screen.show("ef_winlose", true);
                        // 0x405450: a rating drop is always the lose picture; otherwise rank 1 wins.
                        screen.items.ef_winlose?.animation?.play(
                            gradeDown || Number(own.rank) !== 1 ? "ani_lose" : "ani_win",
                            1, { stay: true });
                    }
                    sound(gradeDown ? "TE_BG_lose2" : Number(own.rank) === 1 ? "TE_BG_win1" : "TE_BG_lose1");
                }
            }
        }
        if ("shutdown_result" in screen.items) screen.show("shutdown_result", !!this.lobby.shutdown);
        screen.show("group_result", true);
    }

    /** CTetSceneManager::m_405300: the new grade over the result board, with the medal. */
    showOwnLevelUp(grade) {
        const { screen } = this, play = (name, which = 0, times = 1, wait = 500) => {
            const item = screen.items[name];
            if (!item?.animation) return;
            screen.show(name, true);
            item.animation.play(which, times, { wait, stay: true });
        };
        if ("levelup_txt" in screen.items) screen.show("levelup_txt", true);
        if ("levelup_level" in screen.items) {
            screen.show("levelup_level", true);
            screen.tile("levelup_level", Math.max(0, Number(grade) - 1));
        }
        play("levelup_ani", 0, 1, 500);
        play("levelup_fireworks", 0, 1, 500);
        if (screen.items.levelup_fireworks) {
            for (const { name } of screen.within(screen.items.levelup_fireworks)) {
                if (name !== "levelup_fireworks" && screen.items[name]?.animation) {
                    screen.show(name, true);
                    screen.items[name].animation.play(0, 0);
                }
            }
        }
        play("levelup_medal", 0, 1, 1900);
        const medal = screen.items.medal_ani;
        if (medal?.animation) {
            screen.show("medal_ani", true);
            medal.animation.play(grade, 0, { wait: 1900 });
        }
        screen.items.medal_effect?.effect?.play(0);
    }

    hideResult() {
        this.resetResultLayers();
        const { screen } = this;
        screen.show("group_result", false);
        if ("shutdown_result" in screen.items) screen.show("shutdown_result", false);
        if (this.inGame) return;
        for (const member of this.members) if (member) {
            member.plate.show("rank", false);
            this.clear(member);
        }
    }

    /** The change of the rating in three digits, green or red, and the host's bonus beside it. */
    drawChange(row, change, report: any = {}) {
        const { screen } = this, up = change >= 0, digits = Math.abs(Math.trunc(change));
        const signs = [], numbers = { plus: [], minus: [] };
        const bonusSigns = [], bonusNumbers = [];
        for (const item of screen.within(screen.items[`group_gauge_${row}`])) {
            const [, number, kind] = /^rating_(number_)?(plus|minus)/.exec(item.name) ?? [];
            if (number) numbers[kind].push(item.name);
            else if (kind) signs.push([item.name, kind]);
            else if (/^bonus_plus/.test(item.name)) bonusSigns.push(item.name);
            else if (/^bonus_number_plus/.test(item.name)) bonusNumbers.push(item.name);
        }
        for (const [name, kind] of signs) screen.show(name, (kind === "plus") === up);
        for (const kind of ["plus", "minus"]) for (const [at, name] of numbers[kind].entries()) {
            screen.show(name, (kind === "plus") === up);
            screen.tile(name, Math.floor(digits / 10 ** (2 - at)) % 10);
        }
        const badges = bonusView(report);
        for (const name of bonusSigns) screen.show(name, badges.visible);
        bonusNumbers.forEach((name, at) => {
            screen.show(name, badges.visible);
            if (badges.visible) screen.tile(name, Math.floor((badges.total % 100) / 10 ** (1 - at)) % 10);
        });
        for (const prefix of ["pplus", "pcplus", "superplus", "boss", "pctp"]) {
            const name = `${prefix}_${row}`;
            if (!(name in screen.items) || prefix === badges.animation) continue;
            screen.items[name].animation?.stop();
            screen.show(name, false);
        }
        if (badges.animation) {
            const name = `${badges.animation}_${row}`;
            if (name in screen.items) {
                screen.show(name, true);
                screen.items[name].animation?.play(0, badges.repeat, { wait: 300, stay: true });
            }
        }
        const speedName = `speed_bonus_0${row}`;
        if (speedName in screen.items) {
            if (badges.speedAnimation) {
                screen.show(speedName, true);
                screen.items[speedName].animation?.play(0, 1, { wait: 300, stay: true });
            } else {
                screen.items[speedName].animation?.stop();
                screen.show(speedName, false);
            }
        }
    }

    // ---- Games with items

    makeItems() {
        const { screen } = this;
        if (!("group_player_main" in screen.items)) {
            this.itemUI = null;             // Single Mode's layout has no item panels
            return;
        }
        this.itemUI = [];
        for (let at = 0; at < this.boards.length; at++) {
            const board = this.boards[at];
            const plateName = at ? `group_player_sub${at}` : "group_player_main";
            const template = screen.find(plateName, at ? "item_mino_sub" : "item_mino_main");
            const slots = [];
            let slotGeo = null, parentGroup = null, parentDefaultHidden = true;
            if (template) {
                const parent = template.element.parentElement;
                parentGroup = parent;
                parentDefaultHidden = parent.hidden;
                template.element.hidden = true;
                const [w, h] = template.size;
                const baseLeft = parseFloat(template.element.style.left) || 0;
                const baseTop = parseFloat(template.element.style.top) || 0;
                slotGeo = { baseLeft, baseTop, w, h };
                const picture = at ? "/game/blocks-10.webp" : "/game/blocks-22.webp";
                for (let i = 0; i < MOST_ITEMS; i++) {
                    const el = template.element.cloneNode(true);
                    el.hidden = true;
                    el.dataset.name = `item_slot_${at}_${i}`;
                    Object.assign(el.style, {
                        left: `${baseLeft + w * i}px`, top: `${baseTop}px`,
                        width: `${w}px`, height: `${h}px`,
                        backgroundImage: `url("${picture}")`,
                        backgroundRepeat: "no-repeat",
                        backgroundPosition: "0px 0px",
                    });
                    parent.append(el);
                    slots.push(el);
                }
            }
            const fieldItem = (prefix) => board.item(prefix);
            const panelItem = (prefix) => screen.find(plateName, prefix);
            const overlay = document.createElement("div");
            Object.assign(overlay.style, {
                position: "absolute", left: "0px", top: "0px",
                width: `${COLUMNS * board.size}px`, height: `${ROWS * board.size}px`,
                background: "rgba(0,0,0,0.82)", pointerEvents: "none",
            });
            overlay.hidden = true;
            board.items.blocks.element.append(overlay);
            this.itemUI.push({
                at, parentGroup, parentDefaultHidden, slotTemplate: template, slotGeo, slots, overlay,
                slotAnim: at === 0 ? {
                    create: screen.items.hsv_item_create,
                    delete: screen.items.hsv_item_delete,
                } : null,
                key: fieldItem("itemmode_key"),
                shield: fieldItem("itemmode_backshield"),
                mirror: fieldItem("itemmode_mirror"),
                fieldAnims: {
                    speedup: fieldItem("hsv_itemmode_speedup"),
                    clear: fieldItem("hsv_itemmode_clear"),
                    dispel: fieldItem("hsv_itemmode_dispel"),
                    triple: fieldItem("hsv_itemmode_triple"),
                    change: fieldItem("hsv_itemmode_change"),
                    amplifyBack: fieldItem("hsv_itemmode_amplify_fieldback"),
                    amplifyLight: fieldItem("hsv_itemmode_amplify_light")
                        ?? fieldItem("hsv_itemmode_amplify_lighting"),
                },
                blind3600: fieldItem("hsv_blind_3600"),
                blind5400: fieldItem("hsv_blind_5400"),
                icons: {
                    speed: panelItem("item_speedup"), slow: panelItem("item_slow"),
                    shield: panelItem("item_shield"), reverse: panelItem("item_reverse"),
                    triple: panelItem("item_triple"), dark: panelItem("item_dark"),
                },
                gauges: at === 0 ? {
                    speed: panelItem("hsv_gauge_speedup"), slow: panelItem("hsv_gauge_slow"),
                    shield: panelItem("hsv_gauge_shield"), mirror: panelItem("hsv_gauge_mirror"),
                    reverse: panelItem("hsv_gauge_reverse"), triple: panelItem("hsv_gauge_triple"),
                    dark3600: panelItem("hsv_gauge_dark_3600"),
                    dark5400: panelItem("hsv_gauge_dark_5400"),
                } : {},
                blindCloses: at === 0 ? {
                    itemMode: ["itemmode_close1", "itemmode_close2"]
                        .map((name) => [name, screen.items[name]]),
                    slot: ["hsv_close0", "hsv_close1", "hsv_close2", "hsv_close3"]
                        .map((name) => [name, screen.items[name]]),
                } : null,
            });
        }
        this.itemFly = screen.items.itemicon_L?.element;
        this.itemFlyGroup = screen.items.group_item_effect?.element;
        if (this.itemFlyGroup) this.itemFlyGroup.hidden = true;
        this.updateAllItemUI();
    }

    isPlayingMember(member) {
        return !!member && (member.state === PLAYING
            || (this.practising && member === this.me));
    }

    resetMemberItems(member, playing = true) {
        Object.assign(member, {
            items: [], turns: 0, mirror: 0, shield: 0, speed: 0, slow: 0, reverse: 0,
            triple: 0, amplify: 0, blind: 0, dark: 0, darkAmp: false,
            reflections: [], landedOnce: false, _itemUI: {},
        });
    }

    /** Team games put the fields in a new order for the items mode (0x57aec0). */
    arrangeFields() {
        if (!this.members[this.seat]) return;
        this.boards.forEach((board) => board.draw(new Field()));
        if (!this.withItems) {
            for (const member of this.members) if (member) this.place(member);
            return;
        }
        const playing = this.playing;
        const me = this.me;
        const places = [0, 1, 2, 3, 4, 5];
        const assigned = new Map();
        const teams = playing.some((member) => member.team > 0);
        if (teams && me.state === PLAYING) {
            const ownTeam = me.team;
            const ordered = [me, ...playing.filter((member) => member !== me)
                .sort((a, b) => ((a.team - ownTeam + 4) % 4) - ((b.team - ownTeam + 4) % 4)
                    || a.seat - b.seat)];
            const mates = playing.filter((member) => member !== me && ownTeam
                && member.team === ownTeam).length;
            const order = playing.length === 6 && mates !== 2
                ? [0, 1, 2, 3, 4, 5] : [0, 5, 1, 2, 3, 4];
            ordered.forEach((member, n) => assigned.set(member, order[n]));
        } else {
            for (const member of playing) {
                assigned.set(member, member.seat === this.seat ? 0
                    : member.seat + (member.seat < this.seat ? 1 : 0));
            }
        }
        const taken = new Set(assigned.values());
        let free = places.filter((place) => !taken.has(place));
        for (const member of this.members) {
            if (!member) continue;
            const place = assigned.get(member) ?? free.shift() ?? 0;
            member.board = this.boards[place];
            member.plate = this.plates[place];
            member.board.draw(member.field);
        }
        this.drawPlates();
        this.updateAllItemUI();
    }

    /** All visible items and effects of one member (called after any change). */
    updateItemVisuals(member) {
        if (!member || !this.itemUI || !this.members) return;
        const at = this.boards.indexOf(member.board);
        const ui = this.itemUI[at];
        if (!ui) return;
        const playing = this.isPlayingMember(member);
        const show = this.withItems && playing && (this.inGame || this.practising);
        if (member === this.me && "my_item_decr" in this.screen.items) {
            // Under the field: what the first item does, or the item keys (0x41d320).
            this.screen.show("my_item_decr", show);
            this.screen.tile("my_item_decr", member.items?.[0] ?? NO_ITEM);
        }
        // The own key goes with the first landing (0x580190), the others' stay (0x5822a0).
        if (ui.key) ui.key.element.hidden = !(show && !this.practising && !member.landedOnce);
        if (ui.shield) ui.shield.element.hidden = !(show && member.shield > 0);
        if (ui.mirror) ui.mirror.element.hidden = !(show && member.mirror > 0);
        ui.overlay.hidden = !(show && member.dark > 0);
        if (ui.blindCloses) {
            const blindOn = show && member === this.me && member.blind > 0;
            const wasBlind = !!member._itemUI?.blind;
            if (blindOn && !wasBlind) {
                // 0x414e30 / 0x41e040 / 0x41d940: show the six closed next slots
                // on the local main panel, playing each once and staying visible.
                for (const [name, item] of ui.blindCloses.itemMode) {
                    if (!item) continue;
                    this.screen.show?.(name, true);
                    item.animation?.play(0, 1, { stay: true });
                }
                for (const [name, item] of ui.blindCloses.slot) {
                    if (!item) continue;
                    this.screen.show?.(name, true);
                    item.animation?.play(0, 1, { stay: true });
                }
            } else if (!blindOn && wasBlind) {
                for (const [name, item] of ui.blindCloses.itemMode) {
                    if (item) this.screen.show?.(name, false);
                }
                for (const [name, item] of ui.blindCloses.slot) {
                    if (!item) continue;
                    item.animation?.stop();
                    this.screen.show?.(name, false);
                }
            }
            (member._itemUI ??= {}).blind = blindOn;
        }
        const states = {
            speed: member.speed > 0, slow: member.slow > 0, shield: member.shield > 0,
            reverse: member.reverse > 0, triple: member.triple > 0, dark: member.dark > 0,
        };
        for (const [key, item] of Object.entries(ui.icons) as [string, any][]) {
            if (item) item.element.hidden = !(show && states[key]);
        }
        if (ui.parentGroup && at > 0) {
            if (show && member && member.state === PLAYING) {
                ui.parentGroup.hidden = false;
                ui.parentTouched = true;
            } else if (ui.parentTouched) {
                ui.parentGroup.hidden = ui.parentDefaultHidden;
                ui.parentTouched = false;
            }
        }
        // The gauges run once when the effect starts, and the item tray shows
        // a create or delete animation where a slot changed.
        member._itemUI ??= {};
        const previousItems = member._itemUI.slots ?? [];
        for (const [key, item] of Object.entries(ui.gauges) as [string, any][]) {
            if (!item?.animation) continue;
            let on;
            if (key === "dark3600") on = states.dark && !member.darkAmp;
            else if (key === "dark5400") on = states.dark && !!member.darkAmp;
            else on = states[key];
            on = show && playing && on;
            if (on && !member._itemUI[key]) {
                member._itemUI[key] = true;
                item.animation.play(0, 1);
            } else if (!on && member._itemUI[key]) {
                member._itemUI[key] = false;
                item.animation.stop();
            }
        }
        const teamVisible = member === this.me
            || (this.me?.team && member.team === this.me.team);
        const showItems = show && teamVisible;
        const itemsNow: number[] = showItems ? Array.from(member.items ?? []).slice(0, MOST_ITEMS) as number[] : [];
        if (ui.slotTemplate) {
            const [w] = ui.slotTemplate.size;
            for (let i = 0; i < ui.slots.length; i++) {
                const el = ui.slots[i], item = itemsNow[i];
                if (item === undefined) {
                    el.hidden = true;
                } else {
                    el.hidden = false;
                    el.style.backgroundPosition = `${-w * (item + 16)}px 0px`;
                }
            }
        }
        if (showItems && ui.slotAnim) {
            if (itemsNow.length > previousItems.length) {
                for (let i = previousItems.length; i < itemsNow.length; i++) {
                    this.playSlotAnim(ui, i, "create");
                }
            } else if (itemsNow.length < previousItems.length) {
                const index = previousItems[0] === itemsNow[0] ? itemsNow.length : 0;
                this.playSlotAnim(ui, index, "delete");
            }
        }
        member._itemUI.slots = itemsNow;
    }

    playSlotAnim(ui, index, kind) {
        const item = ui?.slotAnim?.[kind], geo = ui?.slotGeo;
        if (!item?.animation || !geo) return;
        item.element.style.left = `${geo.baseLeft - 1 + geo.w * index}px`;
        item.element.style.top = `${geo.baseTop - 1}px`;
        item.animation.play(0, 1);
    }

    updateAllItemUI() {
        if (!this.itemUI) return;
        const members = this.members ?? [];
        for (const member of members) if (member) this.updateItemVisuals(member);
        for (let at = 0; at < 6; at++) {
            if (members.some((member) => member?.board === this.boards[at])) continue;
            const ui = this.itemUI[at];
            if (!ui) continue;
            if (ui.key) ui.key.element.hidden = true;
            if (ui.shield) ui.shield.element.hidden = true;
            if (ui.mirror) ui.mirror.element.hidden = true;
            ui.overlay.hidden = true;
            for (const item of Object.values(ui.icons) as any[]) if (item) item.element.hidden = true;
            for (const item of Object.values(ui.gauges) as any[]) item?.animation?.stop();
            if (ui.blindCloses) {
                for (const [name, item] of ui.blindCloses.itemMode) {
                    if (item) this.screen.show?.(name, false);
                }
                for (const [name, item] of ui.blindCloses.slot) {
                    if (!item) continue;
                    item.animation?.stop();
                    this.screen.show?.(name, false);
                }
            }
            for (const el of ui.slots) el.hidden = true;
            if (ui.parentGroup && at > 0 && ui.parentTouched) {
                ui.parentGroup.hidden = ui.parentDefaultHidden;
                ui.parentTouched = false;
            }
        }
    }

    updateItemVisualsBySeat(seat) {
        const member = this.members[seat];
        if (member) this.updateItemVisuals(member);
    }

    drawMemberItems(member) {
        this.updateItemVisuals(member);
    }

    // ---- Using items (0x4e57e0, 0x4e3bb0, 0x574ec0)

    itemMemberView() {
        const view = {};
        for (const member of this.members) if (member) {
            view[member.seat] = {
                seat: member.seat, team: member.team, field: member.field,
                mirror: member.mirror ?? 0, playing: this.isPlayingMember(member),
            };
        }
        return view;
    }

    /** 6 item slots, or 12 with the emblem T20040 equipped (0x4e4e20). */
    itemLimit(member) {
        const name = member?.member ?? member?.name;
        const emblem = member === this.me
            ? (this.lobby.ownProfile?.emblem ?? this.lobby.members.get(this.lobby.name)?.emblem)
            : this.lobby.members.get(name)?.emblem;
        return itemSlots(new Set(emblem ? [emblem] : []));
    }

    itemAction(code, event) {
        if (event.ctrlKey || event.metaKey || event.altKey) return false;
        if (!this.play || this.countdown > 0 || !this.isPlayingMember(this.me)) return false;
        let action = null, match;
        if ((match = /^Digit([1-6])$/.exec(code))) {
            action = { type: "seat", seat: Number(match[1]) - 1 };
        } else if (options.numpad === 2 && (match = /^Numpad([1-6])$/.exec(code))) {
            action = { type: "seat", seat: Number(match[1]) - 1 };
        } else switch (code) {
        case "KeyQ": action = { type: "place", place: 1 }; break;
        case "KeyW": action = { type: "place", place: 2 }; break;
        case "KeyA": action = { type: "place", place: 3 }; break;
        case "KeyS": action = { type: "place", place: 4 }; break;
        case "KeyD": action = { type: "place", place: 5 }; break;
        case "KeyE": action = { type: "self" }; break;
        case "Backquote": case "KeyV": action = { type: "auto" }; break;
        case "KeyT": case "KeyR": action = { type: "discard" }; break;
        case "Tab": action = { type: "order" }; break;
        default: return false;
        }
        if (!event.repeat) this.itemKey(action);
        return true;
    }

    itemKey(action) {
        if (!this.play || !this.withItems) return;
        if (action.type === "order") return this.rotateFirstItem();
        if (action.type === "discard") return this.discardFirstItem();
        let target = null;
        if (action.type === "self") target = this.seat;
        else if (action.type === "seat") target = action.seat;
        else if (action.type === "place") {
            const member = this.members.find((one) => one && one.board === this.boards[action.place]);
            target = member?.seat ?? null;
        } else if (action.type === "auto") {
            const item = this.me.items?.[0];
            if (item === undefined) return;
            const view = this.itemMemberView();
            target = chooseTarget(item, view[this.seat], view, { practice: this.practising });
            if (target === null) return;
        }
        if (target === null || target === undefined) return;
        this.useFirstItem(target);
    }

    useFirstItem(targetSeat) {
        const { play, me, members } = this;
        if (!play || !this.withItems || !this.isPlayingMember(me)) return;
        const item = me.items?.[0];
        if (item === undefined) return;
        const target = members[targetSeat];
        if (!target || !this.isPlayingMember(target)) return;
        const turns = me.turns ?? 0;
        me.turns = 0;
        me.items.shift();
        this.drawMemberItems(me);
        const amplified = me.amplify > 0 ? 1 : 0;
        const triple = me.triple > 0;
        const view = this.itemMemberView();
        const teamMode = !!(me.team && (Object.values(view) as any[]).some((member) => member.team > 0));
        const targets = triple && !TRIPLE_EXCLUDES.has(item)
            ? useTargets(item, targetSeat, view[this.seat], view, teamMode)
            : [targetSeat];
        let further = 0;
        for (const seat of targets) {
            this.report("Room_OrderTypeItemUseTetris",
                        { _1: seat, _2: item, _3: turns, _4: amplified, _5: further });
            this.animateItem(this.seat, seat, item);
            if (this.practising) this.itemChat(this.seat, seat, item, false, seat === this.seat);
            further = 1;
        }
        const sameTeamTarget = teamMode && target.team === me.team;
        if (item === 7 && targetSeat !== this.seat && target.mirror <= 0) {
            this.startSwitch(targetSeat);
        }
        if (targetSeat === this.seat || sameTeamTarget) {
            this.report("Room_OrderTypeItemApplyTetris", { _1: item, _2: amplified });
            this.applyItemTo(me, item, !!amplified);
        }
        // 0x574ec0 plays item_use at the tail, after a local self/team apply.
        sound("item_use");
    }

    discardFirstItem() {
        const { play, me } = this;
        if (!play || !this.withItems || !this.isPlayingMember(me) || !me.items?.length) return;
        const turns = me.turns ?? 0;
        me.turns = 0;
        me.items.shift();
        this.report("Room_OrderTypeItemRemoveTetris", { _1: turns });
        this.drawMemberItems(me);
    }

    rotateFirstItem() {
        const { play, me } = this;
        if (!play || !this.withItems || !this.isPlayingMember(me)) return;
        // 0x4e57e0 case 0x11 plays the cue before 0x4e5390 checks whether there is more than one.
        sound("tt3itemshift");
        if (!me.items || me.items.length < 2) return;
        me.items.push(me.items.shift());
        me.turns = ((me.turns ?? 0) + 1) % me.items.length;
        this.drawMemberItems(me);
    }

    itemChat(from, to, item, reflected = false, related = false) {
        const { texts } = this.lobby.pack;
        const name = texts?.[ITEM_TEXT + item] ?? String(item);
        const text = reflected
            ? `${from + 1}P → ${to + 1}P : ${name} ${texts?.[REFLECT_TEXT] ?? "(반사)"}`
            : `${from + 1}P → ${to + 1}P : ${name}`;
        const kind = ITEM_RULES[item]?.[0] ?? 0;
        const font = related ? (kind ? 1 : 10) : 9;
        this.window("system_textwnd").add(text, font);
    }

    /** The flying item icon: from the user's field to the target's (1300 ms). */
    animateItem(fromSeat, toSeat, item) {
        const { screen } = this;
        if (!this.itemFly || !this.itemFlyGroup) return;
        if (fromSeat === undefined || toSeat === undefined) return;
        const center = (seat) => {
            const member = this.members[seat];
            const board = member?.board ?? this.boards[0];
            const group = screen.find(board.group, "group_field_matrix");
            const [x, y] = group?.at ?? [418, 107];
            const size = board.size;
            return [x + COLUMNS * size / 2, y + ROWS * size / 2];
        };
        const [sx, sy] = center(fromSeat), [tx, ty] = center(toSeat);
        screen.tile("itemicon_L", item);
        const size = screen.items.itemicon_L?.size ?? [42, 42];
        const itemMove = screen.items.itemicon_move;
        const [fromX, fromY] = [sx - size[0] / 2, sy - size[1] / 2];
        const [toX, toY] = [tx - size[0] / 2, ty - size[1] / 2];
        this.itemFlyGroup.hidden = false;
        Object.assign(this.itemFly.style, {
            transition: "none", left: `${fromX}px`, top: `${fromY}px`,
        });
        if (itemMove?.element) {
            itemMove.element.hidden = false;
            Object.assign(itemMove.element.style, {
                transition: "none", left: `${fromX + 12}px`, top: `${fromY + 12}px`,
            });
        }
        this.itemFly.getBoundingClientRect();
        Object.assign(this.itemFly.style, {
            transition: "left 1300ms linear, top 1300ms linear",
            left: `${toX}px`, top: `${toY}px`,
        });
        if (itemMove?.element) Object.assign(itemMove.element.style, {
            transition: "left 1300ms linear, top 1300ms linear",
            left: `${toX + 12}px`, top: `${toY + 12}px`,
        });
        itemMove?.effect?.play();
        clearTimeout(this.itemMoveTimer);
        this.itemMoveTimer = setTimeout(() => {
            itemMove?.effect?.stop();
            if (itemMove?.element) itemMove.element.hidden = true;
            if (this.itemFlyGroup) this.itemFlyGroup.hidden = true;
        }, 1320);
    }

    playFieldAnim(member, key) {
        const at = this.boards.indexOf(member.board);
        const ui = this.itemUI?.[at];
        const item = ui?.fieldAnims?.[key];
        if (item?.animation) item.animation.play(0, 1);
    }

    playBlindAnim(member, amplified) {
        const at = this.boards.indexOf(member.board);
        const ui = this.itemUI?.[at];
        const item = ui?.[amplified ? "blind5400" : "blind3600"];
        if (item?.animation) item.animation.play(0, 1);
    }

    reflectOrApply(fromSeat, item, amplified) {
        const { me, members } = this;
        const from = members[fromSeat];
        if (!from) return;
        if (me.mirror > 0 && !(me.team && from.team === me.team)) {
            me.reflections.push({ from: fromSeat, item, timer: REFLECT_DELAY });
            return;
        }
        this.report("Room_OrderTypeItemApplyTetris", { _1: item, _2: amplified ? 1 : 0 });
        this.applyItemTo(me, item, amplified);
    }

    receiveItemUse({ seat, _1: target, _2: item, _3: turns = 0, _4: amplified = 0,
                      _5: further = 0 }) {
        if (!this.withItems) return;
        this.itemChat(seat, target, item, false, target === this.seat);
        if (seat !== this.seat) {
            const from = this.members[seat];
            if (from && this.isPlayingMember(from)) {
                from.items = rotateItems(from.items ?? [], turns);
                if (!further) (from.items ??= []).shift();
                this.updateItemVisuals(from);
                this.animateItem(seat, target, item);
                if (target === this.seat && target !== seat) sound("item_use");
            }
            if (target === this.seat && this.isPlayingMember(this.me)) {
                this.reflectOrApply(seat, item, !!amplified);
            }
        }
    }

    receiveItemReflect({ seat, _1: from, _2: item }) {
        if (!this.withItems) return;
        this.itemChat(seat, from, item, true, from === this.seat);
        if (seat === this.seat) return;
        const reflector = this.members[seat];
        if (reflector) {
            // 0x4e2ef0 leaves 1 ms on the mirror timer; the next frame clears it.
            reflector.mirror = 1;
            this.updateItemVisuals(reflector);
        }
        sound("item_reflect");
        this.animateItem(seat, from, item);
        if (from === this.seat && this.isPlayingMember(this.me)) {
            if (this.me.mirror > 0 && !(this.me.team && reflector?.team === this.me.team)) {
                this.me.reflections.push({ from: seat, item, timer: REFLECT_DELAY });
            } else {
                this.report("Room_OrderTypeItemApplyTetris", { _1: item, _2: 0 });
                this.applyItemTo(this.me, item, false);
            }
        }
    }

    triggerReflect(entry) {
        const { me, members } = this;
        if (this.play) {
            this.play.fast = me.speed > 0;
            this.play.slow = me.slow > 0;
        }
        const target = members[entry.from];
        // 0x574e10 returns before ItemReflect/SwitchMatrix if the sender is not playing.
        if (!target || target.state !== PLAYING) return;
        // 0x574e10: ItemReflect first, then the Change switch (0x4e2ef0 -> 0x575540),
        // then the 1 ms mirror remainder.
        this.report("Room_OrderTypeItemReflectTetris", { _1: entry.from, _2: entry.item });
        if (entry.item === 7) this.startSwitch(entry.from, true);
        me.mirror = 1;
        this.updateItemVisuals(me);
        sound("item_reflect");
        this.animateItem(this.seat, entry.from, entry.item);
    }

    startSwitch(targetSeat, reflected = false) {
        const { me, members } = this;
        if (!this.play || !this.withItems || !this.isPlayingMember(me)) return;
        const target = members[targetSeat];
        if (!target || targetSeat === this.seat) return;
        // 0x5753c0 sends both fields; reflected Change (0x575540) sends the
        // reflector's own field in both slots so only the attacker changes.
        const own = switchField(me.field);
        const other = reflected ? own : switchField(target.field);
        this.report("Room_OrderTypeSwitchMatrixTetris", {
            _0: this.seat, _1: targetSeat,
            _2: plainCells(own.visible), _3: plainCells(other.visible),
        });
    }

    applySwitchedField(member, visible) {
        setFieldParts(member.field, visible, null);
        if (member === this.me) this.settleHappyGroup(false);
        member.board.draw(member.field);
        if (member === this.me && this.play) {
            this.play.discardPiece();
            this.drawPiece();
            this.warn();
        }
        this.updateItemVisuals(member);
    }

    receiveSwitchMatrix({ _0: from, _1: to, _2: ownVisible, _3: targetVisible }) {
        // 0x576cb0 only applies while playing (state 3), not in practice/single state 1.
        if (!this.withItems || this.me?.state !== PLAYING) return;
        let visible;
        if (from === this.seat && to !== this.seat) visible = targetVisible;
        else if (to === this.seat && from !== this.seat) visible = ownVisible;
        else return;
        // Desktop sends SwitchResult before applying the field (0x576cb0); its wire
        // board field is zero and the visible cells travel in the following list.
        this.report("Room_OrderTypeSwitchResultTetris", {
            _0: this.seat, _1: new Uint8Array(200), _2: plainCells(visible),
        });
        this.applySwitchedField(this.me, visible);
    }

    receiveSwitchResult({ _0: seat, _2: visible }) {
        if (seat === this.seat) return;
        const member = this.members[seat];
        if (!member) return;
        setFieldParts(member.field, visible, null);
        member.board.draw(member.field);
        this.updateItemVisuals(member);
    }

    /** The falling piece is pushed up on occupied cells; bounds mean out (0x57f610). */
    fixPieceAfterEffect() {
        const { play, me } = this;
        if (!play) return;
        const piece = play.piece;
        if (!piece) { this.drawPiece(); return; }
        for (;;) {
            const mask = me.field.collision(piece);
            if (!mask) break;
            if (mask & 1) {
                // 0x57f6ea/0x57f71c: report and place the visible part, then out.
                this.report("Room_OrderTypePolyMinoPutPieceTetris", wire(piece));
                me.field.putVisible(piece);
                me.board.draw(me.field);
                play.piece = null;
                play.over = true;
                this.events.stuck(null);
                return;
            }
            piece.top--;
        }
        this.drawPiece();
    }

    applyItemTo(member, item, amplified) {
        const { play, me } = this;
        if (!member || !this.members.includes(member)) return;
        if (!this.isPlayingMember(member)) return;
        const isMe = member === me;
        if (SHIELD_BLOCKS.has(item) && member.shield > 0) {
            if (isMe) sound("item_shield");
            return;
        }
        const effectSound = () => { if (isMe && ITEM_SOUNDS[item]) sound(ITEM_SOUNDS[item]); };
        const refreshField = (fix = false) => {
            if (isMe) this.settleHappyGroup(false);
            if (isMe && fix) this.fixPieceAfterEffect();
            member.board.draw(member.field);
            if (isMe) this.warn();
        };
        switch (item) {
        case 0:
        case 1:
            if (isMe && play) {
                const lines = (item === 0 ? 1 : 2) * (amplified ? 2 : 1);
                const hole = gameRandom.below(10);
                this.report("Room_OrderTypeLineUpTetris",
                            { _2: this.seat, _3: hole, _4: lines });
                play.rise(lines, hole);
                member.board.draw(member.field);
                this.warn();
            }
            break;
        case 2:
            if (isMe && play) {
                play.putBomb();
                if (amplified) play.putBomb();
                this.drawNext();
            }
            break;
        case 3:
            member.speed = 10000;
            if (isMe && play) play.fast = true;
            this.playFieldAnim(member, "speedup");
            break;
        case 4:
            member.dark = amplified ? 5400 : 3600;
            member.darkAmp = !!amplified;
            break;
        case 5:
            fieldEffect(5, member.field, amplified);
            refreshField();
            break;
        case 6:
            fieldEffect(6, member.field, amplified);
            refreshField(true);
            break;
        case 7:
            // 0x4e3c43 case 7 plays item_switch for every ItemApply observer; the local
            // target's tail sound below plays it a second time.
            sound("item_switch");
            this.playFieldAnim(member, "change");
            break;
        case 8:
            member.reverse = 4000;
            break;
        case 9:
            member.blind = 6;
            if (isMe) this.drawNext();
            this.playBlindAnim(member, amplified);
            break;
        case 10:
        case 11:
            fieldEffect(item, member.field, amplified);
            refreshField();
            break;
        case 12:
            member.mirror = 3000;
            member.shield = 0;
            break;
        case 13:
            fieldEffect(13, member.field, amplified);
            refreshField();
            break;
        case 14:
            if (isMe && play) {
                play.makeTon10();
                this.drawNext();
            }
            break;
        case 15:
            fieldEffect(15, member.field, amplified);
            refreshField();
            break;
        case 16:
            fieldEffect(16, member.field, amplified);
            this.playFieldAnim(member, "clear");
            refreshField(true);
            break;
        case 17:
            fieldEffect(17, member.field, amplified);
            this.playFieldAnim(member, "clear");
            refreshField();
            break;
        case 18:
            member.slow = 10000;
            if (isMe && play) play.slow = true;
            break;
        case 19:
            member.shield = 3000;
            member.mirror = 0;
            break;
        case 20:
            // 0x4e3c43 case 0x14 clears these seven timers only; dark (+0xcc on the
            // matrix) and mirror (+0x944) are untouched.
            member.speed = member.slow = member.shield = member.reverse = 0;
            member.triple = member.amplify = member.blind = 0;
            if (isMe && play) { play.fast = play.slow = false; this.drawNext(); }
            this.playFieldAnim(member, "dispel");
            break;
        case 21:
            member.amplify = 5000;
            this.playFieldAnim(member, "amplifyBack");
            this.playFieldAnim(member, "amplifyLight");
            break;
        case 22:
            member.triple = 3000;
            this.playFieldAnim(member, "triple");
            break;
        default:
            return;
        }
        const gauge = {
            3: "speed", 4: member.darkAmp ? "dark5400" : "dark3600",
            8: "reverse", 12: "mirror", 18: "slow", 19: "shield", 22: "triple",
        }[item];
        if (gauge) {
            member._itemUI ??= {};
            member._itemUI[gauge] = false;        // a new use starts its gauge again
        }
        this.updateItemVisuals(member);
        effectSound();
        if (isMe) this.warn();
    }

    /** Matrix clock of 0x580bd0/0x580c5d: bombs (+0xc8) then dark (+0xcc). */
    tickMatrixClock(time) {
        const { play, me } = this;
        if (!play || !this.isPlayingMember(me)) return;
        this.bombClock = (this.bombClock ?? 0) + time;
        while (this.bombClock >= BOMB_DELAY) {
            this.bombClock -= BOMB_DELAY;
            const result = tickBombs(me.field, () => {
                sound("item_bomb_explosion");
                me.board.draw(me.field);
                this.fixPieceAfterEffect();
            });
            if (!result.changed) continue;
            this.settleHappyGroup(false);
            this.report("Room_OrderTypeCheckBombTetris", {});
            me.board.draw(me.field);
            if (!result.exploded) sound("item_bombcount");
            this.warn();
        }
        if (me.dark > 0) {
            me.dark -= time;
            if (me.dark <= 0) { me.dark = 0; this.updateItemVisuals(me); }
        }
    }

    /** Gamer item timers of 0x4e1a90, after the matrix tick. */
    tickItemTimers(time) {
        const { play, me } = this;
        for (const member of this.members) {
            if (!member) continue;
            let changed = false;
            if (member.mirror > 0) {
                member.mirror -= time;
                if (member.mirror <= 0) { member.mirror = 0; changed = true; }
            }
            if (member === me && member.reflections?.length) {
                const kept = [];
                for (const entry of member.reflections) {
                    entry.timer -= time;
                    if (entry.timer > 0) kept.push(entry);
                    else this.triggerReflect(entry);
                }
                member.reflections = kept;
                changed = true;
            }
            for (const key of ["speed", "slow", "shield", "reverse", "triple", "amplify"]) {
                if (member[key] > 0) {
                    member[key] -= time;
                    if (member[key] <= 0) { member[key] = 0; changed = true; }
                }
            }
            // Remote dark gauges count down here; the local one runs on the matrix clock.
            if (member !== me && member.dark > 0) {
                member.dark -= time;
                if (member.dark <= 0) { member.dark = 0; changed = true; }
            }
            if (member === me && play) {
                play.fast = member.speed > 0;
                play.slow = member.slow > 0;
            }
            if (changed) this.updateItemVisuals(member);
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
        const nextClick = screen.items.hsv_close0?.element;
        if (nextClick) nextClick.onclick = () => this.pcRoomNextCue();
        return PREVIEWS.map(([left, top, width, height, size]) => {
            const canvas = canvasOf(width, height), context = canvas.getContext("2d");
            canvas.style.left = `${left + this.screen.items.group_field_matrix_main.at[0] - FIELD_LEFT - groupX}px`;
            canvas.style.top = `${top - groupY}px`;
            const close = screen.items.group_nextclose_ani?.element;
            if (close?.parentElement === group) group.insertBefore(canvas, close);
            else group.append(canvas);
            const path = size === 16 ? "tet4/images/happycube/happycubeblock_16.png"
                : "tet4/images/happycube/happycubeblock_12.png";
            let happy = null;
            const last: any[] = [];
            if (path in (screen.pack?.files ?? {})) {
                happy = new Image();
                happy.src = screen.pack.address(path);
                happy.onload = () => { if (last.length) preview(...(last as [any, any, any, boolean])); };
            }
            const preview = (type, grey, box, isHappy = false) => {
                last.length = 0; last.push(type, grey, box, isHappy);
                context.clearRect(0, 0, width, height);
                if (type === null || type === undefined) return;
                const cells = [...cellsOf(box ?? new Piece(type).box)];
                if (!cells.length) return;
                const [columns, rows] = [0, 1].map((axis) => cells.map((cell) => cell[axis]));
                const x = Math.min(...columns), y = Math.min(...rows);
                const across = Math.max(...columns) - x + 1, down = Math.max(...rows) - y + 1;
                let face = null;
                for (const [column, row, cell] of cells) {
                    const left = Math.trunc((width - size * across) / 2) + size * (column - x);
                    const top = Math.trunc((height - size * down) / 2) + size * (row - y);
                    const paint = isHappy && cell !== 0x2e ? HAPPY_OMINO : cell;
                    drawBlock(context, grey ? GREY : paint, size, left, top);
                    if (isHappy && !grey && cell !== 0x2e &&
                        (!face || column > face.column || column === face.column && row < face.row)) {
                        face = { column, row, left, top };
                    }
                }
                if (face && happy?.complete && happy.naturalWidth) {
                    context.drawImage(happy, face.left, face.top, size, size);
                }
            };
            return preview;
        });
    }

    /** The first `count` of the next pieces, or as many as last time. */
    drawNext(count = this.open) {
        this.open = count;
        const [, ...next] = this.previews;
        const blind = this.withItems && (this.me?.blind ?? 0) > 0;
        next.forEach((preview, at) => {
            const shown = at < this.open && !blind;
            preview(shown ? this.play?.queue[at] : null, false,
                    shown ? this.play?.boxAt(at) : null, shown && !!this.play?.happyQueue[at]);
        });
    }

    resetNextClose(enabled: boolean) {
        this.hideNextClose();
        this.nextClose = enabled && this.play ? { elapsed: 0, stage: 0 } : null;
    }

    hideNextClose() {
        for (const name of NEXT_CLOSE_SPRITES) {
            this.screen.items[name]?.animation?.stop();
        }
        this.screen?.show?.("group_nextclose_ani", false);
    }

    tickNextClose(time: number) {
        const close = this.nextClose;
        if (!close) return;
        close.elapsed += time;
        while (close.stage < NEXT_CLOSE.length && close.elapsed > NEXT_CLOSE[close.stage][0]) {
            const [, name] = NEXT_CLOSE[close.stage++];
            this.screen.show("group_nextclose_ani", true);
            this.screen.items[name].animation.play(0, 1, { stay: true });
            sound("next");
        }
        if (close.stage >= NEXT_CLOSE.length && close.elapsed >= NEXT_CLOSE_END) {
            // CMyGameInfoDraw::Logic plays next again at 7000 ms when MainFrame +0x420 is set.
            if (this.lobby?.pcPromo) this.pcRoomNextCue();
            this.nextClose = null;
        }
    }

    /** CMyGameInfoDraw::Logic at 7000 ms and ui::onLUp_41df90 (PC-room event flag only). */
    pcRoomNextCue() {
        if (!this.lobby?.pcPromo) return;
        sound("next");
        for (const name of ["hsv_close0", "hsv_close1"]) this.screen.show?.(name, false);
        for (const name of ["hsv_pcclose0", "hsv_pcclose1"]) {
            const item = this.screen.items?.[name];
            if (!item) continue;
            this.screen.show?.("group_nextclose_ani", true);
            this.screen.show?.(name, true);
            item.animation?.play(0, 1, { stay: true });
        }
    }

    drawHold() {
        const { held, heldBox, holds } = this.play, left = holds.most - holds.used;
        this.previews[0](held, left <= 0, heldBox, this.play.heldHappy);
        this.drawDigits("hold_num", 4, holds.used);
        this.drawLimit(holds.most);
    }

    drawLimit(most) {
        this.screen.tile("hold_limit", most === NEVER ? NO_LIMIT : HOLD_LIMITS.indexOf(most));
    }

    /** The invisible hit area of the full TP bar (the visible fill changes its width). */
    makePoints() {
        const bar = this.screen.items.point_500progressive;
        if (!bar?.element?.parentElement) return;
        const hit = document.createElement("div");
        Object.assign(hit.style, {
            position: "absolute", left: bar.element.style.left, top: bar.element.style.top,
            width: `${bar.size[0]}px`, height: `${bar.size[1]}px`,
            background: "transparent", pointerEvents: "auto", cursor: "default",
        });
        hit.addEventListener("pointerenter", () => this.showTodayNotiHover());
        hit.addEventListener("pointerleave", () => this.leaveTodayNotiHover());
        bar.element.parentElement.append(hit);
    }

    /** The daily TP bar, digits, cubes and the "today complete" notice (FUN_00584120). */
    drawPoints() {
        const { points = 0, cubes = 0, day = {} } = this.lobby;
        const view = todayTpView(day);
        const digits = (count) => Array.from({ length: count }, (_, at) => at || "");
        const show = (name, value, count, zeros = false) => {
            const number = Math.max(0, Math.min(Math.trunc(value), 10 ** count - 1));
            const text = zeros ? String(number).padStart(count, "0") : String(number).padStart(count);
            digits(count).forEach((at0, at) => {
                const shown = zeros || text[at] !== " ";
                this.screen.show(name + at0, shown);
                this.screen.tile(name + at0, shown ? Number(text[at]) : 0);
            });
        };
        // FUN_005826f0: today's tiles stay zero-padded once the value is nonzero (000005),
        // while only the last tile shows for 0; total and cube digits hide leading zeroes.
        show("point_todaynum", view.tp, 6, view.tp > 0);
        show("point_totalnum", points, 6);
        show("happyc_num", cubes, 3);
        const { element, size } = this.screen.items.point_500progressive;
        element.style.width = `${view.fraction * size[0]}px`;
        this.drawTodayNoti(view.complete);
    }

    drawTodayNoti(complete) {
        const item = this.screen.items.point_tp_todaynoti;
        if (!item) return;
        if (!complete) {
            item.animation?.stop();
            this.screen.show("point_tp_todaynoti", false);
            this.todayNotiPart = 0;
            return;
        }
        this.todayNotiPart = 1;
        if (!this.todayNotiArmed) return;
        this.todayNotiArmed = false;
        if (!item.animation) return;
        this.screen.show("point_tp_todaynoti", true);
        item.animation.play(1, 1);
    }

    showTodayNotiHover() {
        const item = this.screen.items.point_tp_todaynoti;
        if (!item?.animation) return;
        this.screen.show("point_tp_todaynoti", true);
        item.animation.frame(this.todayNotiPart, 0);
    }

    leaveTodayNotiHover() {
        const item = this.screen.items.point_tp_todaynoti;
        if (!item?.animation) return;
        this.screen.show("point_tp_todaynoti", true);
        item.animation.play(this.todayNotiPart, 1, { from: 1000 });
    }

    drawNumbers() {
        // Race counts down the stars that are left.
        const lines = this.modeLetter === "R" ? this.race && this.me?.remaining || 0
            : this.play?.tally.lines ?? 0;
        // Race and Survival say nothing before the first game or number.
        this.hadLines ||= lines > 0 || this.inGame || !"RS".includes(this.modeLetter);
        this.drawDigits("my_number_line", 3, this.hadLines ? lines : "");
        this.drawDigits("my_number_speed_level", 2, (this.mainLevel ?? 0) + 1);
        if (!this.play) this.drawDigits("hold_num", 4, 0);
        this.drawTime();
    }

    drawTime() {
        const seconds = Math.floor((this.time ?? 0) / 1000);
        if (seconds === this.shownSeconds) return;
        this.shownSeconds = seconds;
        if (this.modeLetter === "H" && "group_playtime_color" in this.screen.items) {
            const minutes = Math.floor(seconds / 60), rest = seconds % 60;
            const critical = minutes >= 2 && rest >= 50;
            this.screen.show("group_playtime", !critical);
            this.screen.show("group_playtime_color", critical);
            if (critical) {
                [Math.floor(minutes / 10), minutes % 10, Math.floor(rest / 10), rest % 10]
                    .forEach((digit, at) => {
                        const name = `my_number_time${at + 4}`;
                        this.screen.show(name, true);
                        this.screen.tile(name, digit);
                    });
                return;
            }
        }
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
// CTetSceneManager_Shadow::m_56f9e0: [minutes, seconds, text, font]
const PAINTING_WARNINGS: [number, number, string, number][] = [
    [0, 1, "(제한시간:3분)", 0],
    [1, 0, "1분 지났습니다.(120초 남았습니다)", 0],
    [2, 0, "2분 지났습니다.(60초 남았습니다)", 0],
    [2, 30, "30초 남았습니다.", 0],
    ...Array.from({ length: 10 }, (_, at): [number, number, string, number] =>
        [2, 50 + at, `${10 - at}초 남았습니다.`, 7]),
];
const HIDDEN = [
    "button_start", "button_practice", "button_practice_stop", "button_exit_reserve",
    "button_exit_cancel", "group_result", "group_my_result", "group_nextclose_ani",
    "group_collapsedline_ani", "selfexe_ani", "group_happycube", "group_map_wnd",
    "group_item_effect", "my_item_decr", "0224_tpacktopbtn", "button_invite_friend",
    "group_invitefriend", "point_tp_todaynoti", "happyc_effect_f",
];
const FIELD_LEFT = 418;                     // in the room; the places below go by it
// [x, y, width, height, size of a block]: the held piece, then the next ones
const PREVIEWS = [[319, 279, 67, 47, 12], [667, 105, 83, 111, 16], [676, 226, 67, 46, 12],
                  [676, 287, 67, 46, 12], [676, 348, 67, 46, 12], [676, 409, 67, 46, 12],
                  [676, 470, 67, 46, 12]];

const signed = (number) => number > 0 ? `+${number}` : number;
/** A piece in a message; its place can be less than nothing. */
const wire = ({ type, box, left, top }) => ({ _1: type, _2: plainCells(box),
                                               _3: left >>> 0, _4: top >>> 0 });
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
