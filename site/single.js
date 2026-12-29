// Single Mode: Marathon, 40 lines and Ultra, each with the player's records. A room with one seat and
// other rules; nobody hears of the game but the server, and only of its end.

import { play as sound, playMusic, warn } from "./sound.js";
import { levelOf } from "./rules.js";
import { Room } from "./room.js";
import { Tips } from "./tips.js";

const [MARATHON, FORTY, ULTRA] = [0, 1, 2];
const RADIOS = ["s_radio_marathon", "s_radio_40lines", "s_radio_ulatra"];
const [MARATHON_LINES, FORTY_LINES, ULTRA_TIME] = [150, 40, 120000];   // the client: 0x460ed0 to 0x460f80
const POINTS = [100, 300, 500, 800, 1200, 800, 1200, 1600, 1200, 1800, 2400, 400, 100, 200, 300, 0];
const [COMBO_POINTS, DROP_POINTS] = [50, 2];                           // 0x57da90
const LAST_SECONDS = 10;                    // of Ultra are red
const EFFECT_TIME = 2000;                   // from the end until the result
const NEW_TRACK = [5, 8, 12];               // levels of Marathon (0x462600)
const TRACKS = ["te_bg_single_02_fallingstar_mr", "te_bg_single_04_yayayaya_mr", "te_bg_single_06_katsusha",
                "te_bg_single_12_lastkiss_mr"];
const NO_LIMIT = 0xFFFFFFFF;
const TABS = { tab_tip: "group_tip", tab_option: "group_option", tab_myrecord: "group_myrecord",
               tab_keysetting: "group_keysetting" };
const EFFECTS = ["s_hsv_gameover", "s_hsv_timeover", "s_hsv_clear", "s_hsv_record"];
const HIDDEN = [
    ...EFFECTS, "tab_map", "s_congratulation", "s_0224_tpack_topBTN", "s_hsv_score", "s_time_effect", "group_line", "myinfor",
    "group_nextclose_ani", "group_collapsedline_ani", "group_happycube", "group_goldcube", "my_item_decr",
    "ev_pcba_hold", "point_tp_todaynoti", "happyc_effect_f", "s_button_exit_reserve", "s_button_exit_cancel",
    "ton10_main", "field_back_main", "s_500popup", "s_result_effect", "s_scroll_gamespeed", "group_item_effect",
    // numbers that are text here
    "s_bestscore", "s_score_large", "s_ranking", "s_time_large", "s_besttime", "group_jumnum", "group_timenum",
];
// [x, y, width]
const NUMBERS = { best: [880, 283, 104], score: [797, 321, 170], result: [425, 378, 158] };

const TILES = `<svg width="1024" height="768"><path fill="url(#tiles)" d="M0 0h1024v768H0z"/></svg>`;

const clock = (value) => {                  // 1/100 s
    const two = (number) => String(Math.floor(number)).padStart(2, "0");
    return `${two(value / 6000)}:${two(value / 100 % 60)}:${two(value % 100)}`;
};
const share = ({ rank, ranked }) => (100 * rank / Math.max(ranked, 1)).toFixed(2);

export class Single extends Room {
    constructor(pack, lobby) {
        super(pack, lobby, pack.screens.single, [0]);
        this.mode = MARATHON;
        this.speed = 1;                     // of 40 lines, as the player chose it
    }

    get records() {
        return this.lobby.records[this.mode];
    }

    makeTips() {
        return new Tips(this.screen, true);
    }

    drawHead() {
        const { screen } = this;
        for (const name of ["group_main_ui", "room_title", "group_single_main_ui"]) screen.show(name);
        screen.text("room_title", "싱글모드 : 오늘도 내 최고 기록에 도전!!!!!");
    }

    makeButtons() {
        const { screen } = this;
        for (const name of HIDDEN) screen.show(name, false);
        screen.show("tab_myrecord");
        screen.get("s_background").innerHTML = TILES;
        this.makeOptions(TABS);
        this.numbers = {};
        for (const [name, [left, top, width]] of Object.entries(NUMBERS)) {
            const element = this.numbers[name] = document.createElement("div");
            element.className = `Text sg-number sg-${name}`;
            Object.assign(element.style, { left: `${left}px`, top: `${top}px`, width: `${width}px` });
            screen.element.append(element);
        }
        this.digits = document.createElement("span");
        this.digits.className = "digits d36";
        this.numbers.score.append(this.digits);
        this.slider = Object.assign(document.createElement("input"),
                                    { type: "range", min: 1, max: 15, value: 1, className: "sg-speed" });
        this.slider.oninput = () => { this.speed = Number(this.slider.value); this.drawNumbers(); };
        screen.get("s_gamespeed").append(this.slider);
        screen.radio(RADIOS, (name) => this.pick(RADIOS.indexOf(name)));
        screen.click("s_button_start", () => this.askToStart());
        screen.click("s_button_exit", () => this.leave());
        screen.click("s_button_close", () => this.leave());
        screen.click("s_button_maximize", () => document.fullscreenElement ? document.exitFullscreen()
            : document.documentElement.requestFullscreen());
        screen.click("s_button_result_ok", () => this.wait());
        screen.click("s_button_result_retry", () => this.askToStart());
    }

    pick(mode) {
        const { screen } = this;
        this.mode = mode;
        this.time = this.score = 0;
        screen.check(RADIOS, RADIOS[mode]);
        screen.tile("s_tile_modetip", mode);
        screen.tile("s_tile_mode", mode);
        screen.tile("s_scoretime", Number(mode === FORTY));
        screen.show("s_gamespeed", mode === FORTY);
        this.drawNumbers();
        this.drawRecords();
    }

    // ---- Before a game and after it

    /** The choice of the mode. */
    wait() {
        const { screen } = this;
        clearTimeout(this.resultTimer);
        this.over = false;
        this.showResult(false);
        this.me?.field.fill([]);
        this.me?.board.draw(this.me.field);
        this.previews[0](null);
        this.drawNext(0);
        screen.show("group_single_ui");
        screen.show("s_tile_modeselect");
        for (const name of ["s_tile_modetip", "s_button_start"]) screen.show(name);
        this.pick(this.mode);
        this.overlay(1);
        this.drawButtons();
    }

    /** What the box under the field says of the keys; undefined: nothing. */
    overlay(part) {
        this.screen.show("_overlay", part !== undefined);
        if (part !== undefined) this.screen.tile("_overlay", part);
    }

    drawButtons() {
        this.screen.enable("s_button_exit", !this.play);
        this.screen.enable("s_button_close", !this.play);
    }

    press(event) {
        const { code, target } = event;
        if (!this.play && !this.ending) {
            const at = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].indexOf(code);
            if (code === "Enter") this.askToStart();
            else if (code === "Escape" && this.over) this.wait();
            else if (at >= 0 && at < 2 && !this.over) this.pick(Math.min(Math.max(this.mode + (at ? 1 : -1), 0), ULTRA));
            else if (at >= 2 && this.mode === FORTY && target !== this.slider) {
                this.slider.value = this.speed + (at === 2 ? -1 : 1);
                this.slider.oninput();
            } else return;
            event.preventDefault();
            return;
        }
        super.press(event);
    }

    drawPlates() {
        super.drawPlates();
        for (const name of ["host", "number"]) this.plates[0].show(name, false);
    }

    say() {}                                // there is no chat

    askToStart() {
        if (this.play || this.ending || this.channel.socket.readyState !== WebSocket.OPEN) return;
        const { screen } = this;
        this.over = false;
        this.showResult(false);
        screen.show("s_tile_modeselect", false);
        for (const name of ["s_tile_modetip", "s_button_start", "s_gamespeed"]) screen.show(name, false);
        this.overlay();
        this.score = 0;
        this.practising = true;             // the server hears nothing of the pieces
        this.channel.send("Room_StartNewGameToS");
        this.me.field.fill([]);
        this.me.board.draw(this.me.field);
        this.begin();
        this.play.holds.most = NO_LIMIT;
        this.play.level = this.mode === FORTY ? this.speed - 1 : 0;
        this.shut = Infinity;
        playMusic(TRACKS[Math.floor(Math.random() * TRACKS.length)]);
        this.drawHold();
        this.drawNumbers();
        this.drawButtons();
    }

    // ---- The game

    tick(now) {
        super.tick(now);
        if (this.mode === FORTY && this.play) this.drawScore();
        if (this.mode === ULTRA && this.play && this.time >= ULTRA_TIME) this.finish("s_hsv_timeover");
    }

    landed(me, piece, landing) {
        const { play } = this, { rows, kind, combo } = landing, level = play.level + 1;
        this.score += POINTS[kind] * level + Math.max(combo - 1, 0) * COMBO_POINTS * level + rows * DROP_POINTS;
        super.landed(me, piece, landing);
        const goal = [MARATHON_LINES, FORTY_LINES][this.mode];
        if (play.tally.lines < goal || !goal) return;
        play.over = true;
        this.finish("s_hsv_clear", true);
    }

    raiseLevel(lines) {
        if (this.mode !== MARATHON) return;
        const { level } = this.play;
        super.raiseLevel(lines);
        const now = levelOf(lines) + 1;
        if (now > level + 1 && NEW_TRACK.includes(now)) playMusic(TRACKS[NEW_TRACK.indexOf(now) + 1]);
    }

    attack() {}

    finish(effect = "s_hsv_gameover", cleared = false) {
        const { play, screen, mode } = this;
        if (!play) return;
        this.play = null;
        this.practising = false;
        this.stopClock();
        this.drawPiece();
        this.me.board.warn(false);
        warn(false);
        playMusic();
        screen.items[effect].animation.play(0, 1);
        sound(cleared ? "TE_BG_win1" : "TE_BG_lose1");
        this.value = mode === FORTY ? Math.round(this.time / 10) : this.score;
        if (mode === FORTY) this.time = this.value * 10;
        this.cleared = mode !== FORTY || cleared;
        this.drawScore();
        this.best = this.records.values[0];
        this.ending = true;
        const shown = new Promise((resolve) => this.resultTimer = setTimeout(resolve, EFFECT_TIME));
        const report = this.channel.ask("Room_OrderTypeSingleModeGameReportTetrisToS", {
            member: this.lobby.name, sub_id: "0015A", room: "0", mode, value: this.value, completed: Number(this.cleared),
            _8: play.level + 1, _9: mode === FORTY ? this.speed : 0,
        }, "Room_OrderTypeSingleModeGameReportTetrisToC");
        Promise.all([report, shown]).then(([{ records, day }]) => {
            this.lobby.records[mode] = records;
            if (day.member) this.lobby.day = day;
            this.ending = false;
            this.over = true;
            this.me.field.fill([]);
            this.me.board.draw(this.me.field);
            this.drawNext(0);
            this.drawRecords();
            this.showResult(true);
            this.overlay(2);
            this.drawButtons();
        }, () => {});                       // the connection has ended, and the room with it
    }

    showResult(on) {
        const { screen, records, value } = this;
        screen.show("group_single_result", on);
        this.numbers.result.hidden = !on;
        for (const name of ["s_button_result_ok", "s_button_result_retry", "s_result_ranking", "s_result_percent"]) {
            screen.show(name, on);
        }
        if (!on) {
            for (const name of EFFECTS) screen.items[name].animation.stop();
            return;
        }
        const { mode } = this, record = this.cleared && value > 0
            && (!this.best || (mode === FORTY ? value < this.best : value > this.best));
        this.numbers.result.textContent = !this.cleared ? "—" : mode === FORTY ? clock(value) : value;
        screen.text("s_result_ranking", records.rank || "—");
        screen.text("s_result_percent", records.rank ? share(records) : "—");
        if (record) {
            for (const name of EFFECTS) screen.items[name].animation.stop();
            screen.items.s_hsv_record.animation.play(0, 1, { stay: true });
        }
    }

    // ---- What the panels show

    drawRecords() {
        const { screen, records, mode, numbers } = this;
        const show = (value) => mode === FORTY ? clock(value) : value;
        for (let at = 0; at < 5; at++) {
            const value = records.values[at];
            screen.text(`my_record_${at}`, value ? show(value) : "기록없음");
            screen.text(`my_date_${at}`, value ? records.dates[at] : "");
        }
        numbers.best.textContent = records.values[0] ? show(records.values[0]) : 0;
        screen.text("s_ranking_text", records.rank ? `${records.rank}위 (${share(records)}%)` : "기록이 없습니다");
    }

    drawNumbers() {
        const { play, mode, speed } = this, lines = play?.tally.lines ?? 0;
        this.drawDigits("my_number_line", 3, mode === FORTY ? Math.max(FORTY_LINES - lines, 0) : lines);
        this.drawDigits("my_number_speed_level", 2, play ? play.level + 1 : mode === FORTY ? speed : 1);
        if (!play) this.drawDigits("hold_num", 4, 0);
        this.drawLimit(NO_LIMIT);
        this.shownSeconds = undefined;
        this.drawTime();
        this.drawScore();
    }

    drawScore() {
        const { numbers, mode } = this;
        const text = mode === FORTY ? clock((this.time ?? 0) / 10) : String(this.score ?? 0);
        if (this.digits.textContent !== text) this.digits.dataset.words = this.digits.textContent = text;
    }

    /** Ultra counts down. */
    drawTime() {
        const time = this.time ?? 0, ultra = this.mode === ULTRA;
        const seconds = ultra ? Math.ceil(Math.max(ULTRA_TIME - time, 0) / 1000) : Math.floor(time / 1000);
        if (seconds === this.shownSeconds) return;
        this.shownSeconds = seconds;
        const red = ultra && !!this.play && seconds <= LAST_SECONDS;
        this.screen.show("group_time_critical", red);
        this.screen.show("group_time_normal", !red);
        const digits = [seconds % 10, seconds % 60 / 10, seconds / 60 % 10, seconds / 600];
        digits.forEach((digit, at) => this.screen.tile(`s_time_${red ? "critical" : "normal"}_${at}`, Math.floor(digit)));
    }
}
