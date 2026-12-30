// The rules and the figures of Single Mode that do not need a screen: points, records, the
// countdown, the tracks and the gate of Ultra. The desktop client's addresses are beside them.

export const [MARATHON, FORTY, ULTRA] = [0, 1, 2];
export const [MARATHON_LINES, FORTY_LINES, ULTRA_CS] = [150, 40, 12000];   // 0x460ed0 to 0x460f80
export const ULTRA_GAMES = 500;                                      // 0x460230
export const POINTS = [100, 300, 500, 800, 1200, 800, 1200, 1600, 1200, 1800, 2400, 400, 100, 200, 300, 0];
export const [COMBO_POINTS, DROP_POINTS] = [50, 2];                  // 0x57da90
export const NEW_TRACK = [5, 8, 12];                                 // 0x462600, 0-based levels
/** The raw line counter returned by 0x461130 (clamped to 0..14): it drives Marathon's music
 *  changes and the report's _7. Actual gravity/display level is levelOf(lines) via vf14. */
export const marathonLevel = (lines) => clamp(Math.floor(Number(lines) || 0), 0, 14);

// The eight streams of Single Mode, in the order of 0x4b8e40: the first four are also among the
// nineteen of multiplayer; the last four are shared with it.
export const TRACKS = [
    "te_bg_single_02_fallingstar_mr", "te_bg_single_04_yayayaya_mr",
    "te_bg_single_06_katsusha", "te_bg_single_12_lastkiss_mr",
    "te_bg_multi_13_lonelytime", "te_bg_multi_14_fallingblocks",
    "te_bg_multi_15_karobayniki", "te_bg_multi_16_rollingblocks2",
];
export const EFFECTS = ["s_hsv_gameover", "s_hsv_timeover", "s_hsv_clear", "s_hsv_record"];
export const SOUNDS = ["TE_BG_lose1", "TE_BG_win1", "TE_BG_win1", "TE_SE_NewRecord"];

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
const integer = (value) => Math.max(Math.floor(Number(value) || 0), 0);

/** The tracks a mode starts with: Marathon with Falling Star; 40 lines and Ultra with any of the eight. */
export function startTrack(mode, random = Math.random) {
    if (mode === MARATHON) return TRACKS[0];
    return TRACKS[clamp(Math.floor(random() * TRACKS.length), 0, TRACKS.length - 1)];
}

/** The track of Marathon at a 0-based level: 5, 8 and 12 bring the next one. */
export function marathonTrack(level) {
    if (level < 5) return TRACKS[0];
    if (level < 8) return TRACKS[1];
    if (level < 12) return TRACKS[2];
    return TRACKS[3];
}

/** The track to change to when entering this 0-based level, or null. */
export function trackChange(level) {
    return NEW_TRACK.includes(level) ? TRACKS[NEW_TRACK.indexOf(level) + 1] : null;
}

/** Points of one landing; level is 0-based, combo is the count after the clear. */
export function landingScore(kind, level, combo, rows = 0) {
    const factor = level + 1;
    const base = POINTS[kind] * factor + Math.max(combo - 1, 0) * COMBO_POINTS * factor;
    const drop = rows * DROP_POINTS;
    return { base, drop, total: base + drop };
}

/** 0x57c8e0's table leaves a mini T-spin double/triple unscored (NOTHING). */
export function scoringKind(kind, spin, lines) {
    return spin === 1 && lines >= 2 ? 15 : kind;
}

/** 40 lines always begin at level 1; the other modes keep a speed for when 40 lines returns. */
export function speedForMode(mode, speed) {
    return mode === FORTY ? 1 : speed;
}

/** The number of games a player has played: battles won, lost and drawn, and the three modes. */
export function ultraGameCount(own: any = {}, records: any[] = []) {
    const plays = Array.from(records ?? []).reduce((sum, record) => sum + (Number(record?.plays) || 0), 0);
    return (Number(own?.wins) || 0) + (Number(own?.losses) || 0) + (Number(own?.k29e) || 0) + plays;
}

/** Ultra opens after 500 games, in a PC room, or with T10006 (the super room item). */
export function ultraLocked({ total = 0, pcRoom = false, hasItem = false } = {}) {
    return !(total >= ULTRA_GAMES || pcRoom || hasItem);
}

/** Units, tens and hundreds of the number in the 500-game popup. */
export function gateDigits(count) {
    const value = clamp(integer(count), 0, 999);
    return [value % 10, Math.floor(value / 10) % 10, Math.floor(value / 100) % 10];
}

/** The six digits of a time in centiseconds: mm:ss:cc, all shown, minutes wrapping at 60. */
export function timeDigits(value) {
    const v = integer(value) % 360000;
    const minutes = Math.floor(v / 6000);
    const seconds = Math.floor((v % 6000) / 100);
    const cs = v % 100;
    return [cs % 10, Math.floor(cs / 10), seconds % 10, Math.floor(seconds / 10),
            minutes % 10, Math.floor(minutes / 10)];
}

/** The four digits of the Ultra countdown and whether it is in its last 9.99 seconds. */
export function countdown(timeMs) {
    const cs = Math.floor(integer(timeMs) / 10);
    const remaining = Math.max(ULTRA_CS - cs, 0);
    const minutes = Math.floor((remaining % 360000) / 6000);
    const seconds = Math.floor((remaining % 6000) / 100);
    return {
        remaining, critical: remaining <= 999,
        digits: [seconds % 10, Math.floor(seconds / 10), minutes % 10, Math.floor(minutes / 10)],
    };
}

/** The four digits of the ordinary elapsed clock (mm:ss), left to right. */
export function elapsedDigits(timeMs) {
    const seconds = Math.floor(integer(timeMs) / 1000);
    return [Math.floor(seconds / 600), Math.floor(seconds / 60) % 10,
            Math.floor((seconds % 60) / 10), seconds % 10];
}

const two = (number) => String(number).padStart(2, "0");

/** A time as the panels show it: 00:00:00, minutes wrapping at 60. */
export function clock(value) {
    const digits = timeDigits(value);
    return `${digits[5]}${digits[4]}:${digits[3]}${digits[2]}:${digits[1]}${digits[0]}`;
}

/** A time as the record list shows it: %d:%d:%.2d (0x461fa0). */
export function recordTime(value) {
    const digits = timeDigits(value);
    const minutes = digits[5] * 10 + digits[4];
    const seconds = digits[3] * 10 + digits[2];
    const cs = digits[1] * 10 + digits[0];
    return `${minutes}:${seconds}:${two(cs)}`;
}

export const formatRecord = (mode, value) => !integer(value) ? "기록없음"
    : mode === FORTY ? recordTime(value) : `${integer(value)}점`;
export const formatBest = (mode, value) => mode === FORTY ? clock(value) : `${integer(value)}점`;
export const formatResult = formatBest;

/** The percentage of a rank, as the score panel and the result show it. */
export function percent(rank, ranked) {
    if (!ranked) return "0.00";
    return (100 * rank / ranked).toFixed(2);
}
export function resultPercent(rank, ranked) {
    if (!ranked) return "";
    return (100 * rank / ranked).toFixed(2);
}
export function rankingText(rank, ranked) {
    return rank ? `${rank}위 (${percent(rank, ranked)}%)` : "기록이 없습니다.";
}

/** Was a finished game a new first record, as 0x461cc0 checks locally? */
export function isNewRecord(mode, value, oldBest, completed = true) {
    if (!completed) return false;
    if (mode === FORTY) return !oldBest || value < oldBest;
    return value > (oldBest || 0);
}

/** The sound, effect and record state at the end of a game (0..3, 0x461cc0). */
export function finishState(mode, effect, cleared, value, oldBest) {
    const state = effect === "s_hsv_record" ? 3 : effect === "s_hsv_clear" ? 2
        : effect === "s_hsv_timeover" ? 1 : 0;
    const completed = mode !== FORTY || !!cleared;
    const newRecord = completed && isNewRecord(mode, value, oldBest, true);
    const final = newRecord ? 3 : state;
    return { completed, newRecord, state: final, effect: EFFECTS[final], sound: SOUNDS[final] };
}

/** The result reply changes the top record when its best value changed. */
export const recordChanged = (oldTop, newTop) => (Number(oldTop) || 0) !== (Number(newTop) || 0);

/** The line counter of 40 lines (0x45c850): yellow below ten, places above it. */
export function lineDisplay(remaining) {
    const value = Math.max(Math.floor(Number(remaining) || 0), 0);
    if (value < 10) return { critical: true, digit: value, shown: [false, false, false], digits: [0, 0, 0] };
    return {
        critical: false, digit: 0,
        shown: [value >= 1, value >= 10, value >= 100],
        digits: [value % 10, Math.floor(value / 10) % 10, Math.floor(value / 100) % 10],
    };
}

/** What each mode shows on the shared HUD (0x4631e0, 0x463240, 0x4632a0). */
export function modeHud(mode) {
    return {
        lines: mode !== FORTY,          // group_collapsedline / my_number_line
        playtime: mode !== ULTRA,       // group_playtime / my_number_time
        remaining: mode === FORTY,      // group_line
        countdown: mode === ULTRA,      // group_time_normal / group_time_critical
        scoretime: mode,              // Marathon 0, 40 lines 1, Ultra 2 (0x4631e0/240/2a0)
        gamespeed: mode === FORTY,
    };
}

/** The first occupied visible row (0..19), or 20 when empty (0x461170). */
export function stackHeight(field) {
    if (!field?.at) return 20;
    for (let row = 0; row < 20; row++) {
        for (let column = 0; column < 10; column++) if (field.at(column, row)) return row;
    }
    return 20;
}

/** The report's three figures: level, speed of 40 lines, stack height (0x461770). */
export function reportMeta({ mode, level, speed = 1, lines = 0, field }) {
    return {
        // 0x461130 returns the raw line total clamped to 14 for every mode (the report's _7);
        // the actual gravity/display level is floor(lines / 10), clamped to 14.
        _7: marathonLevel(lines),
        _8: mode === FORTY ? speed - 1 : 0,
        _9: stackHeight(field),
    };
}

/** The digits that fly up after a clear (0x45d7d0): up to five, right to left. */
export function flyingDigits(score) {
    const value = integer(score), digits = [];
    for (let place = 0; place < 5; place++) {
        const power = 10 ** place;
        if (Math.floor(value / power) === 0) continue;
        digits.push({ place, digit: Math.floor(value / power) % 10 });
    }
    return digits;
}
export const flyingX = (place) => 540 - 20 * place;
export const flyingY = (row) => row * 22 + 100;
