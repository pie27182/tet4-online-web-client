// The rules of Race (R), Survival (S) and Painting (H), as Tet4 1.3.4 plays them:
// target blocks, pattern maps, the survival timer and the painted ratio.

// ---- Race

export const TARGET_CELLS = [58, 59];      // ':' and ';' in a Race map
export const isTargetCell = (cell) => cell === 58 || cell === 59;

export function countTargets(cells) {
    let count = 0;
    for (let at = 0; at < 200; at++) if (isTargetCell(cells[at])) count++;
    return count;
}

/** Target blocks in the rows that a clear takes out (visible rows only). */
export function targetsInRows(cells: any, rows: Iterable<number>) {
    const index = new Set<number>();
    for (const row of rows) {
        if (row < 0 || row >= 20) continue;
        for (let col = 0; col < 10; col++) index.add(row * 10 + col);
    }
    let count = 0;
    for (const at of index) if (isTargetCell(cells[at])) count++;
    return count;
}

/** The race marker's y in tet4ui_Race.xml (0x1e8 - remaining * 0x10d / total). */
export function raceMarkerY(total, remaining) {
    if (!total) return 0x1e8;
    return 0x1e8 - Math.trunc((remaining * 0x10d) / total);
}

/** The vertical gauge's value: (total - remaining) * 1000 of total * 1000. */
export const raceBarValue = (total, remaining) => (total - remaining) * 1000;

/** The fields of Room_OrderTypeGageInfoTetris (13 u32, sender's seat filled). */
export function gageInfoFields(seat, total, remaining, team = 0) {
    const values = Array(6).fill(0xFFFFFFFF), teams = Array(6).fill(0);
    values[seat] = remaining >>> 0;
    teams[seat] = team >>> 0;
    const fields = { _0: total >>> 0 };
    values.forEach((value, at) => fields[`_${at + 1}`] = value);
    teams.forEach((value, at) => fields[`_${at + 7}`] = value);
    return fields;
}

export function parseGageInfo(message) {
    const values = [], teams = [];
    for (let at = 1; at <= 6; at++) values.push(message[`_${at}`] ?? 0);
    for (let at = 7; at <= 12; at++) teams.push(message[`_${at}`] ?? 0);
    return { total: message._0 ?? 0, values, teams };
}

/** The first seat that reported a value (0xffffffff, -1 in the C code, is none). */
export function gageSeat(values) {
    return values.findIndex((value) => value !== 0xFFFFFFFF);
}

/** The fields of Room_OrderTypeIAmClearTetris: u32 f0 (gamer+0x8bc hold-swap count), u8 seat, u8 f2. */
export const iAmClearFields = (seat, swaps, flag = 1) =>
    ({ _0: swaps >>> 0, seat, _2: flag });

// ---- The judge: pairs, PlacesRace and PlacesPainting

const SAME_PAIR = (a, b) => a[0] === b[0] && a[1] === b[1];
const isTop = (pair) => pair[0] === 0x10000 && pair[1] === 0;      // finished / cleared
const isSpecial = (pair) => pair[0] === 0xffff && pair[1] === 0;   // first place in Places

/** judge::Places (0x5714f0): sorts descending and gives group numbers from zero. */
export function judgePlaces(entries, teamMode = false) {
    const rows = entries.map((entry) => ({ ...entry, pair: [...entry.pair] }));
    if (teamMode) {
        const best = new Map();
        for (const entry of rows) {
            if (!entry.team) continue;
            const pair = entry.pair, was = best.get(entry.team);
            if (!was || pair[0] > was[0] || pair[0] === was[0] && pair[1] > was[1]) {
                best.set(entry.team, pair);
            }
        }
        for (const entry of rows) {
            if (entry.team && best.has(entry.team)) entry.pair = [...best.get(entry.team)];
        }
    }
    const order = rows.map((_, at) => at).sort((a, b) => {
        const one = rows[a].pair, other = rows[b].pair;
        return other[0] - one[0] || other[1] - one[1];
    });
    let place = 0xff, pair = null;
    for (const at of order) {
        const entry = rows[at], now = entry.pair;
        // Non-team Places increments for every entry (ties get successive places);
        // team mode groups equal pairs under the same place (0x5716a0, 0x5716d0).
        if (!teamMode || !pair || !SAME_PAIR(pair, now)) {
            place = (place + 1) & 0xff;
            pair = now;
        }
        entry.place = isSpecial(now) ? 0 : place;
    }
    return rows;
}

/** judge::PlacesRace (0x5887d0). Entries have pair, rank (+0x978), remaining, isMe. */
export function placesRace(entries, teamMode = false) {
    if (!entries.some(({ pair }) => isTop(pair))) return judgePlaces(entries, teamMode);
    const converted = entries.map((entry) => {
        let pair = [...entry.pair];
        if (isSpecial(pair)) {
            const value = 12 - (entry.rank ?? 1);
            pair = [value >>> 0, value >> 31];
        }
        if (isTop(pair)) pair = [0xffff, 0];
        if (entry.remaining === 0 && !entry.isMe) pair = [0xffff, 0];
        return { ...entry, pair };
    });
    return judgePlaces(converted, teamMode);
}

/** Race::vf74's pair test: hi >= 0 and either hi > 0 or lo >= 0xffff. */
export function racePairValid(pair) {
    if (!pair) return true;                 // no judge entry still has the default (0xffff, 0)
    const [lo, hi] = pair;
    return hi > 0 || hi === 0 && lo >= 0xffff;
}

/** CTetMainBody_Race::vf74 (0x58a960): live places, including the judge pairs. */
export function raceLiveRanks(entries) {
    let playing = 0;
    for (const entry of entries) if (entry.playing) playing++;
    const valid = entries.map((entry) => racePairValid(entry.pair));
    return entries.map((entry, at) => {
        let liveRank = 1;
        if (valid[at]) {
            for (let other = 0; other < entries.length; other++) {
                if (!entries[other].playing || !valid[other] || other === at) continue;
                if ((entries[other].remaining ?? 0) < (entry.remaining ?? 0)) liveRank++;
            }
        }
        return { ...entry, liveRank, playingCount: playing };
    });
}

/** judge::PlacesPainting (0x56ce70). Entries have pair and rank (+0x978). */
export function placesPainting(entries, teamMode = false) {
    if (!entries.some(({ pair }) => isTop(pair))) return judgePlaces(entries, teamMode);
    const converted = entries.map((entry) => {
        let pair = [...entry.pair];
        if (isSpecial(pair)) {
            const value = 12 - (entry.rank ?? 1);
            pair = [value >>> 0, value >> 31];
        }
        if (isTop(pair)) pair = [0xffff, 0];
        return { ...entry, pair };
    });
    return judgePlaces(converted, teamMode);
}

// ---- Survival: patterns

/** Slots of CTetMapFileManager at +0xb4 (0x58d5d0, 10 slots of 0x1e8 bytes). */
export const SURVIVAL_SLOTS = [
    { height: 8, period: 1, flag: 1, variant: 2, variants: 10 },   // A
    { height: 8, period: 1, flag: 0, variant: 2, variants: 9 },    // B
    { height: 8, period: 4, flag: 0, variant: 2, variants: 9 },    // C
    { height: 6, period: 3, flag: 0, variant: 2, variants: 8 },    // D
    { height: 6, period: 2, flag: 0, variant: 2, variants: 2 },    // E
    { height: 6, period: 2, flag: 0, variant: 2, variants: 2 },    // F
    { height: 8, period: 4, flag: 0, variant: 2, variants: 2 },    // G
    { height: 9, period: 3, flag: 0, variant: 2, variants: 3 },    // H
    { height: 8, period: 4, flag: 0, variant: 2, variants: 2 },    // I
    { height: 0, period: 0, flag: 0, variant: 0, variants: 2 },    // reserve
];
export const SURVIVAL_VARIANTS = [10, 9, 9, 8, 2, 2, 2, 3, 2, 2];
export const SURVIVAL_BASE = [4000, 5000, 7000, 6000, 10000, 8000, 7000, 5000, 6000];
export const SURVIVAL_BLOCK = 60;          // 0x3c

// '#' is a hole (local_1c8/local_2fc = 1), '.' is a block of colour 0x3c.
export const PATTERN_BITMAPS = {
    6: [
        ".......#..", "......##..", ".......#..", "......##..",
        "...##.....", "...#......", "...##.....", "...#......",
    ],
    7: [
        "....##....", "....##....", ".########.", "...##.....",
        "...##.....", ".########.", ".....##...", ".....##...",
        ".########.",
    ],
    8: [
        "##........", "####......", "####......", "####......",
        "........##", "......####", "......####", "......####",
    ],
};

const HOLE_SETS = {
    4: [[0, 1, 4, 5, 8, 9], [2, 3, 6, 7]],
    5: [[1, 2, 3, 4], [5, 6, 7, 8]],
};

const randomInt = (count, random) => Math.min(count - 1, Math.floor(random() * count));

/** A hole row for one pattern type (0..8) and variant/start column. */
export function patternHoles(type, variant, bitmapRow = null) {
    const holes = new Set();
    switch (type) {
    case 0: holes.add(variant); break;
    case 1: case 2: holes.add(variant); holes.add(variant + 1); break;
    case 3: holes.add(variant); holes.add(variant + 1); holes.add(variant + 2); break;
    case 4: case 5:
        if (variant === 0 || variant === 1) for (const col of HOLE_SETS[type][variant]) holes.add(col);
        break;
    default: {
        const bitmap = PATTERN_BITMAPS[type]?.[bitmapRow ?? 0] ?? "";
        for (let col = 0; col < 10; col++) if (bitmap[col] === "#") holes.add(col);
    }
    }
    return holes;
}

export function rowFromHoles(holes) {
    const row = new Uint8Array(10);
    for (let col = 0; col < 10; col++) row[col] = holes.has(col) ? 0 : SURVIVAL_BLOCK;
    return row;
}

/** The 10x20 cells of one map-generator slot (FUN_0058da10, phase 0). */
export function generatePatternSlot(slotIndex, state, random = Math.random) {
    const def = SURVIVAL_SLOTS[slotIndex];
    if (!def || !def.height) return { cells: new Uint8Array(200), variant: state?.variant ?? 0 };
    const slot = state ?? { flag: def.flag, variant: def.variant };
    const flag = slot.flag ?? def.flag, variants = def.variants;
    let variant;
    if (flag === 0 || randomInt(100, random) < 50) variant = randomInt(variants, random);
    else variant = slot.variant;
    slot.variant = variant;
    const cells = new Uint8Array(200);
    let since = 0;
    for (let row = 19; row >= 20 - def.height; row--) {
        if (since === def.period) {
            since = 0;
            if (slotIndex === 4 || slotIndex === 5) variant = slot.variant === 0 ? 1 : 0;
            else if (flag === 0 || randomInt(100, random) < 50) variant = randomInt(variants, random);
            else variant = slot.variant;
        }
        since++;
        slot.variant = variant;
        let holes;
        if (slotIndex >= 6) {
            const bitmapRow = row - (20 - def.height);
            holes = patternHoles(slotIndex, variant, bitmapRow);
        } else holes = patternHoles(slotIndex, variant);
        for (let col = 0; col < 10; col++) cells[row * 10 + col] = holes.has(col) ? 0 : SURVIVAL_BLOCK;
    }
    return { cells, variant: slot.variant };
}

/** The rows of a LineUp message (CTetMatrix_Survival::vf08): bottom row first. */
export function patternRows(type, start = 0, count = 0) {
    const rows = [];
    if (count <= 0) return rows;
    for (let at = 0; at < count; at++) {
        if ((type === 1 || type === 2) && start > 8) break;
        if (type === 3 && start > 7) break;
        let holes;
        if (type >= 6) holes = patternHoles(type, start, start * count + at);
        else holes = patternHoles(type, start);
        rows.push(rowFromHoles(holes));
    }
    return rows;
}

// ---- Survival: timer and LineUp choice

export function survivalThreshold(slot, level) {
    const base = SURVIVAL_BASE[slot] ?? SURVIVAL_BASE[0];
    return base - Math.trunc(base / 10) * level;
}

/** CTimerMgr::m_58d790: which variant of the current pattern a LineUp uses. */
export function chooseLineUpVariant(slotIndex, slot, random = Math.random) {
    const variants = SURVIVAL_VARIANTS[slotIndex] ?? 2;
    if (!slot || slot.flag === 0) {
        if (slotIndex === 4 || slotIndex === 5) return (slot?.variant ?? 0) === 0 ? 1 : 0;
        return randomInt(variants, random);
    }
    if (randomInt(100, random) > 49) return slot.variant ?? 0;
    return randomInt(variants, random);
}

/** The line-up fields of Room_OrderTypeLineUpTetris: slot, level, seat, variant, period. */
export const lineUpFields = (slot, level, seat, variant, period) =>
    ({ _0: slot >>> 0, _1: level >>> 0, _2: seat, _3: variant, _4: period });

export class SurvivalTimer {
    threshold: number;
    elapsed: number;
    acc: number;
    sum: number;
    alive: number;
    average: number;
    need: number;
    lines: number;
    level: number;
    sentLevel: number;
    practiceLines: number;
    lastLines: number;
    marker: { shown: boolean; x: number; y: number };

    constructor() {
        this.threshold = 3255;             // 0x454b7000, before the map's base time
        this.elapsed = 0;                  // seconds
        this.acc = 0;                      // +0xc8
        this.sum = 0;                      // +0xcc
        this.alive = 1;                    // +0xd4
        this.average = 0;                  // +0xd0
        this.need = 0;                     // +0xdc
        this.lines = 0;                    // +0xd8 (never written by 1.3.4)
        this.level = 0;                    // +0xe0
        this.sentLevel = 0;                // +0xe4
        this.practiceLines = 0;            // +0xe8
        this.lastLines = 0;                // +0xf0
        this.marker = { shown: false, x: 426, y: 566 };
    }

    /** m_5913f0 */
    reset() {
        this.threshold = 3255;
        this.elapsed = 0;
        this.acc = 0;
        this.practiceLines = 0;
        this.lastLines = 0;
        this.marker = { shown: false, x: 426, y: 566 };
    }

    /** FUN_00591460: a LineUp level sets the threshold of the current slot. */
    setLevel(slot, level) {
        const changed = this.sentLevel !== level;
        this.sentLevel = level;
        this.level = level;
        this.elapsed = 0;
        this.threshold = survivalThreshold(slot, level);
        return changed;
    }

    /** m_5915b0; dt in seconds. Calls the callbacks the game answers with. */
    update(dt: number, { slot, practice = false, getSum = () => 0, getAlive = () => 1,
                 period = 1, onLineUp = (info?: any) => {}, onPulse = () => {},
                 onLevel = (level?: any) => {} }: any = {}) {
        this.elapsed += dt;
        if (this.threshold <= this.elapsed * 1000) {
            if (!practice) {
                this.elapsed = 0;
                this.average = Math.trunc(this.sum / Math.max(this.alive, 1));
                this.need = this.average - this.acc;
                if (this.need > 2 && this.lines - this.lastLines > 5 && this.level + 1 < 10) {
                    this.level++;
                    this.lastLines = this.lines;
                }
                if (this.threshold !== 3255) {
                    if (!practice) {
                        this.sum = getSum();
                        this.alive = getAlive();
                    } else {
                        this.sum = this.practiceLines;
                        this.alive = 1;
                    }
                    this.acc += period;
                    onLineUp({ slot, level: this.level, period });
                }
                this.threshold = survivalThreshold(slot, this.level);
            } else {
                if (this.threshold !== 3255) {
                    onPulse();
                    this.acc += period;
                    this.sum = this.practiceLines;
                    this.alive = 1;
                    onLineUp({ slot, level: this.level, period, practice: true });
                }
                this.elapsed = 0;
                this.average = Math.trunc(this.sum / Math.max(this.alive, 1));
                this.need = this.average - this.acc;
                if (this.need >= 3 && this.lines - this.lastLines >= 6) {
                    const next = this.level + 1;
                    if (next > 9) return;
                    this.level = next;
                    if (this.sentLevel !== next) onLevel(next);
                    this.threshold = survivalThreshold(slot, this.level);
                    this.lastLines = this.lines;
                } else {
                    this.threshold = survivalThreshold(slot, this.level);
                }
            }
        } else if (this.threshold !== 3255) {
            this.marker = {
                shown: true,
                x: 426 + (this.elapsed * 182) / (this.threshold / 1000),
                y: 566,
            };
        }
    }
}

// ---- Painting

/** FUN_0056f1b0: total mask cells and (inside - outside) / total, clamped at zero. */
export function paintingStats(cells, mask) {
    let total = 0;
    for (let at = 0; at < 200; at++) if (mask[at]) total++;
    let inside = 0, outside = 0;
    for (let at = 0; at < 200; at++) {
        if (!cells[at]) continue;
        if (mask[at]) inside++;
        else outside++;
    }
    let ratio = total ? (inside - outside) / total : 0;
    if (ratio < 0) ratio = 0;
    return { total, inside, outside, ratio };
}

/** The whole field, hidden rows ignored; cells are 10x40 with the hidden rows first. */
export function paintingStatsOfField(field, mask) {
    const cells = new Uint8Array(200);
    for (let row = 0; row < 20; row++) for (let col = 0; col < 10; col++) {
        cells[row * 10 + col] = field.at(col, row);
    }
    return paintingStats(cells, mask);
}

/** FUN_00570290's percent: cvttsd2si truncates ratio * 100 (0x5b1850). */
export const paintingPercent = (ratio) => Math.trunc(ratio * 100);

/** The end button and the ShadowEnd command need strictly more than 0.8. */
export const paintingCanEnd = (ratio) => ratio > 0.8;

/** FUN_0056d6c0: is B better than A? Percent, seconds, then skipped pieces. */
export function paintingBetter(a, b) {
    const percentA = paintingPercent(a.ratio), percentB = paintingPercent(b.ratio);
    if (percentA < percentB) return true;
    if (percentA > percentB) return false;
    const secondsA = Math.trunc(a.time / 1000), secondsB = Math.trunc(b.time / 1000);
    if (secondsB < secondsA) return true;
    if (secondsB > secondsA) return false;
    return b.skips < a.skips;
}

export function paintingRank(self, others) {
    let rank = 1;
    for (const other of others) if (other !== self && paintingBetter(self, other)) rank++;
    return rank;
}

/** CTetMainBody_Shadow::vf40/vf00: the 3225 ms delay and the 3 minute timeover. */
export const SHADOW_DELAY = 3225;
export const SHADOW_TIME_LIMIT = 180000;   // (now - (start + 3225)) / 60000 > 2
export const SHADOW_PRACTICE_LIMIT = 180000;

export const skipCountFields = (seat, count) => ({ seat, _1: count >>> 0 });
export const shadowEndFields = (seat) => ({ seat });

/** The ten slots of the survival map manager (CTetMapFileManager at +0xb4). */
export class SurvivalPatterns {
    random: () => number;
    slots: { flag: number; variant: number; cells: Uint8Array }[];
    current: number;

    constructor(random = Math.random) {
        this.random = random;
        this.slots = SURVIVAL_SLOTS.map((def) => ({
            flag: def.flag, variant: def.variant, cells: new Uint8Array(200),
        }));
        this.current = -1;
    }

    /** FUN_0058da10: place 1..9 generates (or keeps the current) slot; place 0 clears all. */
    generate(place, phase = 0) {
        if (place === 0) {
            this.current = -1;
            for (const slot of this.slots) slot.cells.fill(0);
            return null;
        }
        const index = place - 1;
        if (!this.slots[index]) return null;
        if (phase === 1) this.current = 9;
        if (this.current === index) return this.slots[index].cells;
        this.current = index;
        const slot = this.slots[index];
        const generated = generatePatternSlot(index, slot, this.random);
        slot.variant = generated.variant;
        slot.cells = generated.cells;
        return slot.cells;
    }

    /** CTetMainBody_Survival::m_58e7f0 / vf58: cells of a relayed map by its name. */
    store(name, cells, maps = []) {
        if (!cells || cells.length < 200) return;
        const index = maps.findIndex((map) => map.name === name);
        if (index < 0 || index > 8) return;
        this.slots[index].cells = Uint8Array.from(cells.slice(0, 200));
        this.current = index;
    }

    cellsOf(name, maps = []) {
        const index = maps.findIndex((map) => map.name === name);
        if (index < 0 || index > 8) return null;
        return this.slots[index].cells;
    }

    get slot() {
        return this.slots[this.current] ?? SURVIVAL_SLOTS[0];
    }
}
