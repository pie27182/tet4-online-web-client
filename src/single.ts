// Single Mode: Marathon, 40 lines and Ultra, each with the player's records. A room with one seat and
// other rules; nobody hears of the game but the server, and only of its end.

import { Animation } from "./animation.ts";
import { options } from "./options.ts";
import { lobbySound, play as sound, playMusic } from "./sound.ts";
import { Room, releaseFocus } from "./room.ts";
import { levelOf } from "./rules.ts";
import { SINGLE, Tips } from "./tips.ts";
import {
    MARATHON, FORTY, ULTRA, MARATHON_LINES, FORTY_LINES, ULTRA_CS,
    EFFECTS, landingScore, startTrack, trackChange, speedForMode, ultraGameCount, ultraLocked,
    marathonLevel,
    gateDigits, timeDigits, countdown, elapsedDigits, formatRecord, rankingText,
    resultPercent, finishState, recordChanged, lineDisplay, modeHud, reportMeta, flyingDigits,
    scoringKind,
    flyingX, flyingY,
} from "./single-logic.ts";

const RADIOS = ["s_radio_marathon", "s_radio_40lines", "s_radio_ulatra"];
const NO_LIMIT = 0xFFFFFFFF;
const WAITING_MUSIC = "te_bg_daegi";
const TABS = { tab_tip: "group_tip", tab_option: "group_option", tab_myrecord: "group_myrecord",
               tab_keysetting: "group_keysetting" };
const HIDDEN = [
    ...EFFECTS, "tab_map", "s_hsv_score", "s_time_effect", "group_line", "myinfor",
    "group_nextclose_ani", "group_collapsedline_ani", "group_happycube", "group_goldcube", "my_item_decr",
    "ev_pcba_hold", "point_tp_todaynoti", "happyc_effect_f", "s_button_exit_reserve", "s_button_exit_cancel",
    "ton10_main", "s_500popup", "s_result_effect", "s_scroll_gamespeed", "group_item_effect",
];
const LINE_NAMES = ["s_line0", "s_line1", "s_line2"];
const FLYING_ANIMATION = "tet4/images/single/score_num.hsv";


export class Single extends Room {
    [key: string]: any;
    constructor(pack, lobby) {
        super(pack, lobby, pack.screens.single, [0], "Z");
        this.mode = MARATHON;
        this.speed = 1;                     // of 40 lines, as the player chose it
        this.time = this.score = 0;
        this.value = 0;
        this.cleared = false;
        this.standing = null;
        this.newRecord = false;
        this.over = false;
        this.ending = false;
        this.lineState = null;
        this.timeEffectPlaying = false;
    }

    get records() {
        return this.lobby.records?.[this.mode] ?? {
            mode: this.mode, rank: 0, ranked: 0, values: [0, 0, 0, 0, 0],
            dates: ["", "", "", "", ""], result: 0, plays: 0,
        };
    }

    makeTips() {
        return new Tips(this.screen, SINGLE);
    }

    drawHead() {
        const { screen } = this;
        for (const name of ["group_main_ui", "group_single_main_ui", "s_gametip"]) screen.show(name);
        screen.show("room_title", false);
        screen.show("s_congratulation", !this.lobby.pcRoom);
        this.drawPcRoom();
    }

    makeButtons() {
        const { screen } = this;
        for (const name of HIDDEN) screen.show(name, false);
        for (const name of ["s_tile_mode", "group_single_time", "exe_text"]) {
            if (name in screen.items) screen.get(name).style.zIndex = "2";
        }
        screen.show("tab_myrecord");
        this.makeOptions(TABS, () => {}, "tab_myrecord");
        // Five copies of the score animation, as clones of s_hsv_score in 0x45ece0.
        const template = screen.get("s_hsv_score");
        this.flying = Array.from({ length: 5 }, () => {
            const element = document.createElement("div");
            element.className = template.className;
            Object.assign(element.style, { width: template.style.width, height: template.style.height, pointerEvents: "none" });
            element.hidden = true;
            template.parentElement.append(element);
            return { element, animation: new Animation(screen.pack, FLYING_ANIMATION, element) };
        });
        this.slider = Object.assign(document.createElement("input"),
                                    { type: "range", min: 1, max: 15, value: 1, className: "sg-speed" });
        this.slider.oninput = () => {
            this.speed = Math.min(15, Math.max(1, Number(this.slider.value)));
            this.drawNumbers();
        };
        screen.get("s_gamespeed").append(this.slider);
        screen.radio(RADIOS, (name) => this.pick(RADIOS.indexOf(name)));
        if ("s_button_option" in screen.items) screen.click("s_button_option", () => {
            sound("button_click_01");                   // 0x45cfc0
            const tab = screen.get("tab_option");
            if (tab) tab.click();                       // the in-room option panel
        });
        if ("s_button_capture" in screen.items) screen.click("s_button_capture", () => {
            sound("button_click_01");                   // 0x45cff0
        });
        if ("s_button_minimize" in screen.items) screen.click("s_button_minimize", () => {
            lobbySound("TETRIS_WAITING_MOUSE_CLICK");   // ui::onLUp_4f5030
            sound("button_click_01");                   // 0x45d030
        });
        screen.click("s_button_maximize", () => {
            lobbySound("TETRIS_WAITING_MOUSE_CLICK");   // ui::onLUp_4f7850 / 4f7820
            sound("button_click_01");                   // 0x45d060 / 0x45d0b0
            document.fullscreenElement ? document.exitFullscreen()
                : document.documentElement.requestFullscreen();
        });
        if ("s_button_window" in screen.items) screen.click("s_button_window", () => {
            lobbySound("TETRIS_WAITING_MOUSE_CLICK");
            sound("button_click_01");
            document.exitFullscreen?.();
        });
        screen.click("s_button_exit", () => { sound("button_click_01"); this.leave(); });
        screen.click("s_button_close", () => { sound("button_click_01"); this.leave(); });
        screen.click("s_button_start", () => { sound("button_click_01"); this.askToStart(); });
        screen.click("s_button_result_ok", () => this.wait());
        screen.click("s_button_result_retry", () => this.askToStart());
        for (const name of ["s_0224_tpack_topBTN", "0224_tpacktopbtn"]) {
            if (name in screen.items) screen.click(name, () => this.lobby.openPcBang());
        }
    }

    // ---- Before a game and after it

    count() {
        const own = this.lobby.members?.get?.(this.lobby.name) ?? {};
        return ultraGameCount(own, this.lobby.records ?? []);
    }

    lockedUltra() {
        if (this.mode !== ULTRA) return false;
        return ultraLocked({
            total: this.count(),
            pcRoom: !!this.lobby.pcRoom,
            hasItem: !!(this.lobby.day?.super || this.lobby.items?.has?.("T10006")),
        });
    }

    updateGate() {
        const { screen, mode } = this;
        if (mode !== ULTRA) {
            screen.show("s_500popup", false);
            screen.enable("s_button_start", true);
            return;
        }
        const total = this.count();
        const locked = this.lockedUltra();
        screen.show("s_500popup", locked);
        screen.enable("s_button_start", !locked);
        if (locked) {
            const [units, tens, hundreds] = gateDigits(total);
            screen.tile("s_500num_0", units);
            screen.tile("s_500num_1", tens);
            screen.tile("s_500num_2", hundreds);
        }
    }

    /** Shows the mode panel as it is for the chosen mode, without changing speed. */
    refreshMode() {
        const { screen, mode } = this;
        screen.check(RADIOS, RADIOS[mode]);
        screen.tile("s_tile_modetip", mode);
        screen.tile("s_tile_mode", mode);
        screen.tile("s_scoretime", modeHud(mode).scoretime);
        const timed = mode === FORTY;
        screen.show("s_score_large", !timed);
        screen.show("s_bestscore", !timed);
        screen.show("s_time_large", timed);
        screen.show("s_besttime", timed);
        screen.show("s_ranking_text", true);
        screen.show("s_ranking", false);
        screen.show("s_tile_modeselect", true);
        screen.show("s_tile_modetip", true);
        screen.show("s_button_start", true);
        screen.show("s_gamespeed", mode === FORTY);
        if (mode === FORTY && this.slider) this.slider.value = String(this.speed);
        this.updateGate();
        this.drawNumbers();
        this.drawRecords();
    }

    /** The player chooses a mode: 40 lines always begin with the first speed (0x4618f0). */
    pick(mode) {
        sound("button_click_01");           // FUN_00461020 / 00461050 / 004618f0
        this.mode = mode;
        this.speed = speedForMode(mode, this.speed);
        if (this.slider) this.slider.value = String(this.speed);
        this.time = this.score = 0;
        this.value = 0;
        this.cleared = false;
        this.standing = null;
        this.newRecord = false;
        this.over = false;
        this.shownScore = this.shownScoreDigits = undefined;
        this.refreshMode();
    }

    /** The choice of the mode. */
    wait() {
        const { screen } = this;
        this.ending = false;
        this.over = false;
        this.showResult(false);
        this.resetTimeEffect();
        this.stopFlying();
        this.time = this.score = 0;
        this.value = 0;
        this.cleared = false;
        this.standing = null;
        this.newRecord = false;
        this.shownScore = this.shownScoreDigits = undefined;
        this.me?.field.fill([]);
        this.me?.board.draw(this.me.field);
        this.previews[0](null);
        this.drawNext(0);
        screen.show("group_single_ui");
        this.refreshMode();
        this.overlay(1);
        this.drawButtons();
        document.activeElement?.blur?.();
        playMusic(WAITING_MUSIC);
    }

    /** What the box under the field says of the keys; undefined: nothing. */
    overlay(part?: any) {
        this.screen.show("_overlay", part !== undefined);
        if (part !== undefined) this.screen.tile("_overlay", part);
    }

    drawButtons() {
        this.screen.enable("s_button_exit", !this.play);
        this.screen.enable("s_button_close", !this.play);
    }

    press(event) {
        const { code, target } = event;
        if (event.defaultPrevented || target.closest("dialog, .room-range")) return;
        const enter = code === "Enter" || code === "NumpadEnter";
        if (this.play) {
            if (this.keys.press(event)) event.preventDefault();
            else if (code === "KeyG" && !event.repeat) this.choose({ ghost: !options.ghost });
            return;
        }
        if (this.ending) return;
        if (this.over) {
            if (event.repeat) return;
            if (enter) {
                this.askToStart();          // retry (0x463780 -> onLUp_45c1a0)
                event.preventDefault();
            } else if (code === "Escape") {
                this.wait();                // OK (0x463880 -> onLUp_45c160)
                event.preventDefault();
            }
            return;
        }
        if (event.repeat) return;
        const at = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].indexOf(code);
        if (enter) {
            this.askToStart();
            event.preventDefault();
        } else if (at >= 0 && at < 2) {
            const next = Math.min(Math.max(this.mode + (at ? 1 : -1), MARATHON), ULTRA);
            if (next !== this.mode) this.pick(next);
            event.preventDefault();
        } else if (at >= 2 && this.mode === FORTY && target !== this.slider) {
            const value = Math.min(15, Math.max(1, this.speed + (at === 2 ? -1 : 1)));
            this.slider.value = String(value);
            this.slider.oninput();
            event.preventDefault();
        }
    }

    drawPlates() {
        super.drawPlates();
        for (const name of ["host", "number"]) this.plates[0].show(name, false);
    }

    say() {}                                // there is no chat

    startMusic() {}                         // Single Mode picks its own track (startGame)

    askToStart() {
        if (this.play || this.ending || this.channel.socket.readyState !== WebSocket.OPEN) return;
        if (!this.over && this.lockedUltra()) return;
        this.startGame();
    }

    startGame() {
        if (this.play || this.ending || this.channel.socket.readyState !== WebSocket.OPEN) return;
        const { screen } = this;
        this.over = false;
        this.showResult(false);
        screen.show("s_tile_modeselect", false);
        for (const name of ["s_tile_modetip", "s_button_start", "s_gamespeed", "s_500popup"]) screen.show(name, false);
        this.overlay();
        releaseFocus();
        this.score = 0;
        this.time = 0;
        this.value = 0;
        this.cleared = false;
        this.standing = null;
        this.newRecord = false;
        this.musicRaw = 0;
        this.shownScore = this.shownScoreDigits = undefined;
        this.resetTimeEffect();
        this.stopFlying();
        this.practising = true;             // the server hears nothing of the pieces
        this.channel.send("Room_StartNewGameToS");
        this.me.field.fill([]);
        this.me.board.draw(this.me.field);
        this.begin();
        this.play.holds.most = NO_LIMIT;
        this.play.level = this.mainLevel = this.mode === FORTY ? this.speed - 1 : 0;
        playMusic(startTrack(this.mode));
        this.drawHold();
        this.drawNumbers();
        this.drawRecords();
        this.drawButtons();
    }

    // ---- The game

    tick(now) {
        super.tick(now);
        if (!this.play) return;
        this.drawScore();
        if (this.mode === ULTRA && this.countdown <= 0 && Math.floor(this.time / 10) >= ULTRA_CS) {
            this.finish("s_hsv_timeover");
        }
    }

    softDropped(rows = 1) {
        this.score += rows;
        if (this.mode !== FORTY) this.drawScore();
    }

    landed(me, piece, landing) {
        const { play } = this, { rows, hardRows = rows, lines, spin, kind, combo } = landing;
        // 0x580190: clear sound (vf08), combo sound (vf0c), level (vf14), then score.
        super.landed(me, piece, landing);
        // 0x57c8e0's score table has no entry for a mini T-spin double or triple:
        // the attack keeps 0x4e1cd0's kind, but the base score is NOTHING (0).
        const { base, total } = landingScore(scoringKind(kind, spin, lines.length),
                                             this.mainLevel ?? play.level, combo, hardRows);
        this.score += total;
        if (this.mode !== FORTY && base) this.showFlyingScore(piece.top, base);
        this.drawRecords();
        const goal = [MARATHON_LINES, FORTY_LINES][this.mode];
        if (!goal || play.tally.lines < goal) return;
        play.over = true;
        this.finish("s_hsv_clear", true);
    }

    raiseLevel(lines) {
        if (this.mode !== MARATHON || !this.play) return;
        // CTetMatrix::vf14 stores floor(lines / 10) in +0x224, and every gravity tick
        // (FUN_004c08f0) reads that stored level. It is both the gravity and the
        // shown/scoring level; the raw line total only drives the music change in
        // FUN_00461130 (raw 5, 8 and 12, clamped to 14).
        const level = levelOf(lines);
        if (level > (this.mainLevel ?? 0)) {
            this.mainLevel = level;
            this.showLevel();
        }
        this.play.level = this.mainLevel ?? level;
        const raw = marathonLevel(lines);
        if (raw !== this.musicRaw) {
            this.musicRaw = raw;
            const track = trackChange(raw);
            if (track) playMusic(track);
        }
    }

    attack() {}

    finish(effect = "s_hsv_gameover", cleared = false) {
        const { play, screen, mode } = this;
        if (!play) return;
        const level = play.level;
        const value = mode === FORTY ? Math.floor(this.time / 10) : this.score;
        const oldBest = this.records.values?.[0] ?? 0;
        const state = finishState(mode, effect, cleared, value, oldBest);
        const report = {
            member: this.lobby.name, sub_id: "0015A", channel_id: this.lobby.channelId ?? "",
            room: "0", mode, value, completed: Number(state.completed),
            ...reportMeta({ mode, level, speed: this.speed, lines: play.tally.lines,
                            field: this.me.field }),
        };
        this.practising = false;
        this.ending = true;
        this.value = value;
        this.cleared = state.completed;
        if (mode === FORTY) this.time = value * 10;
        this.stopPlay();
        this.drawButtons();
        playMusic();
        for (const name of EFFECTS) {
            if (name !== state.effect) screen.items[name].animation.stop();
        }
        screen.items[state.effect].animation.play(0, 1, { stay: true });
        sound(state.sound);
        this.drawScore();
        this.drawTime();
        this.channel.ask("Room_OrderTypeSingleModeGameReportTetrisToS", report,
            "Room_OrderTypeSingleModeGameReportTetrisToC").then((reply: any = {}) => {
            const { records } = reply;
            const recordMode = records?.mode ?? mode;
            const previous = this.lobby.records?.[recordMode]?.values?.[0] ?? 0;
            if (!Array.isArray(this.lobby.records)) this.lobby.records = [];
            if (records) this.lobby.records[recordMode] = records;
            this.standing = records ?? null;
            this.newRecord = records ? recordChanged(previous, records.values?.[0] ?? 0) : false;
            this.ending = false;
            this.over = true;
            this.drawRecords();
            this.showResult(true);
            this.overlay(2);
            this.drawButtons();
        }, () => {});                       // the connection has ended, and the room with it
    }

    showResult(on) {
        const { screen } = this;
        screen.show("group_single_result", on);
        for (const name of ["s_button_result_ok", "s_button_result_retry", "s_result_ranking", "s_result_percent"]) {
            screen.show(name, on);
        }
        if (!on) {
            screen.show("group_jumnum", false);
            screen.show("group_timenum", false);
            screen.text("s_result_ranking", "");
            screen.text("s_result_percent", "");
            screen.items.s_result_effect.animation.stop();
            for (const name of EFFECTS) screen.items[name].animation.stop();
            return;
        }
        const record = this.standing ?? {};
        const resultMode = record.mode ?? this.mode;
        const result = record.result ?? (this.cleared ? this.value : 0);
        screen.show("group_jumnum", resultMode !== FORTY);
        screen.show("group_timenum", resultMode === FORTY);
        this.drawResultDigits(resultMode, Math.max(Math.floor(result), 0));
        const isRecord = !!this.newRecord;
        screen.text("s_result_ranking", isRecord ? String(record.rank ?? 0) : "");
        screen.text("s_result_percent", isRecord ? resultPercent(record.rank ?? 0, record.ranked ?? 0) : "");
        screen.show("s_result_effect", true);
        screen.items.s_result_effect.animation.play(isRecord ? 0 : 1, 1, { stay: true });
    }

    /** The original's ending digits. */
    drawResultDigits(mode, value) {
        const { screen } = this;
        if (mode === FORTY) {
            timeDigits(value).forEach((digit, at) => {
                screen.show(`ending_time${at}`, true);
                screen.tile(`ending_time${at}`, digit);
            });
            return;
        }
        for (let at = 0; at < 7; at++) {
            const power = 10 ** at, shown = value >= power;
            screen.show(`ending_jum${at}`, shown || (!value && at === 0));
            screen.tile(`ending_jum${at}`, Math.floor(value / power) % 10);
        }
    }

    // ---- What the panels show

    drawRecords() {
        const { screen, records, mode } = this;
        const values = records.values ?? [], dates = records.dates ?? [];
        for (let at = 0; at < 5; at++) {
            const value = values[at] ?? 0;
            screen.text(`my_record_${at}`, formatRecord(mode, value));
            screen.text(`my_date_${at}`, value ? (dates[at] ?? "") : "");
        }
        const best = mode === FORTY ? (values[0] ?? 0) : Math.max(values[0] ?? 0, this.score ?? 0);
        if (mode === FORTY) {
            timeDigits(best).forEach((digit, at) => screen.tile(`s_btime${at}`, digit));
        } else {
            const value = Math.max(0, Math.floor(Math.min(best, 9999999)));
            for (let power = 0; power < 7; power++) {
                const name = `s_score${power}`;
                screen.show(name, value >= 10 ** power || power === 0);
                if (value >= 10 ** power || power === 0) screen.tile(name, Math.floor(value / 10 ** power) % 10);
            }
        }
        screen.text("s_ranking_text", rankingText(records.rank ?? 0, records.ranked ?? 0));
    }

    drawNumbers() {
        const { screen, play, mode, speed } = this, lines = play?.tally.lines ?? 0;
        const hud = modeHud(mode);
        screen.show("group_collapsedline", hud.lines);
        screen.show("group_playtime", hud.playtime);
        screen.show("group_line", hud.remaining);
        this.drawDigits("my_number_line", 3, lines);
        this.drawDigits("my_number_speed_level", 2,
            play ? (this.mainLevel ?? play.level) + 1 : mode === FORTY ? speed : 1);
        if (!play) this.drawDigits("hold_num", 4, 0);
        this.drawLimit(NO_LIMIT);
        this.drawLine();
        this.shownSeconds = undefined;
        this.drawTime();
        this.drawScore();
    }

    drawScore() {
        const { screen, mode } = this;
        if (mode === FORTY) {
            const digits = timeDigits(Math.floor((this.time ?? 0) / 10));
            const key = digits.join("");
            if (key === this.shownScoreDigits) return;
            this.shownScoreDigits = key;
            digits.forEach((digit, at) => screen.tile(`s_time${at}`, digit));
            return;
        }
        const value = Math.max(0, Math.floor(Math.min(this.score ?? 0, 9999999)));
        if (value === this.shownScore) return;
        this.shownScore = value;
        for (let at = 0; at < 7; at++) {
            const power = 6 - at, name = `score_number${at}`;
            const shown = value >= 10 ** power || at === 6;
            screen.show(name, shown);
            if (shown) screen.tile(name, Math.floor(value / 10 ** power) % 10);
        }
    }

    /** The remaining lines of 40 lines, with the yellow last ten (0x45c850). */
    drawLine() {
        const { screen, mode } = this;
        if (mode !== FORTY) {
            screen.show("group_line", false);
            if (this.lineState) {
                for (const name of [...LINE_NAMES, "s_line_cri0"]) screen.items[name].animation.stop();
                this.lineState = null;
            }
            return;
        }
        const remaining = Math.max(FORTY_LINES - (this.play?.tally.lines ?? 0), 0);
        const state = lineDisplay(remaining), previous = this.lineState;
        screen.show("group_line", true);
        if (state.critical) {
            if (!previous || !previous.critical || previous.digit !== state.digit) {
                for (const name of LINE_NAMES) screen.items[name].animation.stop();
                screen.items.s_line_cri0.animation.play(state.digit, 1, { stay: true });
            }
            this.lineState = state;
            return;
        }
        if (!previous || previous.critical) screen.items.s_line_cri0.animation.stop();
        const prior = previous && !previous.critical ? previous.digits : [null, null, null];
        for (let at = 0; at < LINE_NAMES.length; at++) {
            const name = LINE_NAMES[at];
            if (!state.shown[at]) {
                screen.items[name].animation.stop();
                continue;
            }
            screen.show(name, true);
            if (prior[at] !== state.digits[at]) screen.items[name].animation.play(state.digits[at], 1, { stay: true });
        }
        this.lineState = state;
    }

    stopTimeEffect() {
        this.screen.items.s_time_effect.animation.stop();
        this.timeEffectPlaying = false;
    }

    resetTimeEffect() {
        this.stopTimeEffect();
        this.shownSeconds = undefined;
    }

    stopFlying() {
        for (const { animation } of this.flying ?? []) animation.stop();
    }

    /** Ultra counts down; Marathon and 40 lines show their elapsed clock. */
    drawTime() {
        const { screen, mode } = this;
        const time = this.time ?? 0;
        if (mode !== ULTRA) {
            screen.show("group_time_normal", false);
            screen.show("group_time_critical", false);
            if (this.timeEffectPlaying) this.stopTimeEffect();
            const seconds = Math.floor(time / 1000);
            if (seconds !== this.shownSeconds) {
                this.shownSeconds = seconds;
                elapsedDigits(time).forEach((digit, at) => screen.tile(`my_number_time${at}`, digit));
            }
            return;
        }
        const state = countdown(time);
        const base = state.critical ? "s_time_critical_" : "s_time_normal_";
        screen.show("group_time_normal", !state.critical);
        screen.show("group_time_critical", state.critical);
        state.digits.forEach((digit, at) => screen.tile(`${base}${at}`, digit));
        if (state.critical) {
            const animation = screen.items.s_time_effect.animation;
            if (!animation.running) {
                screen.show("s_time_effect", true);
                animation.play(0, 1);
                this.timeEffectPlaying = true;
            }
        } else if (this.timeEffectPlaying) {
            this.stopTimeEffect();
        }
    }

    /** The score that flies up from the piece (0x45d7d0), in Marathon and Ultra only. */
    showFlyingScore(row, score) {
        const [parentX, parentY] = this.screen.items.group_single_main_ui.at;
        for (const { place, digit } of flyingDigits(score)) {
            const clone = this.flying[place];
            if (!clone) continue;
            clone.element.style.left = `${flyingX(place) - parentX}px`;
            clone.element.style.top = `${flyingY(row) - parentY}px`;
            clone.animation.play(digit, 1, { stay: false });
        }
    }
}
