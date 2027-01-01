// Formats and visibility rules of the multiplayer result board (CTetMainBody result code).

import { GRADES } from "./grades.ts";

const int = (value) => Number(value) || 0;
const pad2 = (value) => String(Math.max(0, Math.trunc(value))).padStart(2, "0");

/** `%+d` of a report's TP. */
export function resultTp(tp) {
    const value = Math.trunc(int(tp));
    return value >= 0 ? `+${value}` : String(value);
}

/** `%02d:%02d:%02d` with the client's total minutes (minutes are not wrapped at 60). */
export function resultClock(ms) {
    const seconds = Math.max(0, Math.trunc(int(ms) / 1000));
    return `00:${pad2(Math.floor(seconds / 60))}:${pad2(seconds % 60)}`;
}

/** The columns a mode's result board writes and shows (m_405600). */
export function resultColumns(mode, report, reports = [], ownMember = null) {
    const r = report ?? {};
    const base = {
        id: r.member ?? "",
        level: r.grade_name ?? "",
        rating: String(int(r.rating_after)),
        tp: resultTp(r.tp),
        speed: "", attackline: "", attackspeed: "", combo: "", block: "", list: "",
        columns: {
            speed: true, attackline: false, attackspeed: false, combo: false,
            block: false, list: false,
        },
    };
    if (mode === "R") {
        const team = int(r.team) > 0;
        const index = reports.indexOf(report);
        const own = ownMember == null
            ? report
            : reports.find((row) => (row?.member ?? "") === ownMember) ?? report;
        const ownTeam = int(own?.team);
        const teamSize = team
            ? Math.max(1, reports.filter((row) => int(row?.team) === ownTeam).length) : 1;
        // 0x4057be: in team Race only rows whose index is a multiple of the local
        // player's team size reach the list formatting/show path; the other rows
        // leave the column hidden.
        const showList = !team || index < 0 || index % teamSize === 0;
        base.columns = { speed: true, attackline: false, attackspeed: false, combo: false,
                         block: true, list: showList };
        base.speed = (Number(r.speed) || 0).toFixed(1);
        base.block = String(int(r.cleared)).padStart(3, " ");
        let cleared = int(r.cleared);
        if (team) {
            cleared = reports.filter((row) => int(row?.team) === int(r.team))
                .reduce((sum, row) => sum + int(row?.cleared), 0);
        }
        if (showList) {
            const remaining = int(r.attack_lines) - cleared;
            base.list = remaining > 0
                ? `${String(remaining).padStart(3, " ")}개 남음`
                : resultClock(r.time);
        }
        return base;
    }
    if (mode === "S") {
        base.columns = { speed: true, attackline: false, attackspeed: false, combo: false,
                         block: true, list: true };
        base.speed = (Number(r.speed) || 0).toFixed(1);
        base.block = String(int(r.cleared)).padStart(3, " ");
        const index = reports.indexOf(report);
        base.list = index === 0 ? "-" : resultClock(r.time);
        return base;
    }
    if (mode === "H") {
        base.columns = { speed: true, attackline: true, attackspeed: false, combo: true,
                         block: false, list: false };
        base.speed = `${Math.trunc((Number(r.percent) || 0) * 100)}%`;
        base.attackline = String(int(r.skips));
        base.combo = resultClock(r.time);
        return base;
    }
    // N (no item) and Y (item): the standard performance columns.
    base.columns = { speed: true, attackline: true, attackspeed: true, combo: true,
                     block: false, list: false };
    base.speed = (Number(r.speed) || 0).toFixed(1);
    base.attackline = String(int(r.attack_lines));
    base.attackspeed = (Number(r.attack_speed) || 0).toFixed(1);
    base.combo = String(int(r.max_combo)).padStart(3, "\u00a0");     // "%3d"
    return base;
}

/** The parent column groups shown for a mode. */
export function resultColumnGroups(mode) {
    const columns = resultColumns(mode, {}).columns;
    return {
        group_speed: true,
        group_TP: true,
        group_attackline: columns.attackline,
        group_attackspeed: columns.attackspeed,
        group_combo: columns.combo,
        group_block: columns.block,
        group_list: columns.list,
    };
}

/** Own-row rating gauge: the thresholds, remaining rating, medals and fill width (m_406fe0). */
export function levelGaugeView(grade, rating, grades = GRADES) {
    const g = Math.max(0, Math.min(grades.length - 1, Math.trunc(int(grade))));
    const r = Math.trunc(int(rating));
    if (g === grades.length - 1) {
        return {
            god: true, grade: g, rating: r, least: 0, max: 0, remaining: 0,
            left: "", right: "", nextName: "", progressX: 805,
            barWidth: 805 - 244, balloonLeft: 805 - 18 - 183,
            recentMedal: g, nextMedal: g, levelText: String(r), nextText: "",
        };
    }
    const least = grades[g][1];
    const max = grades[g + 1][1];
    const span = max - least;
    const progressX = Math.trunc(257 + 548 * ((r - least) / span));
    return {
        god: false, grade: g, rating: r, least, max, remaining: max - r,
        left: String(least), right: String(max), nextName: grades[g + 1][0],
        progressX, barWidth: progressX - 244,
        balloonLeft: progressX - 18 - 183,
        recentMedal: g, nextMedal: g + 1,
        levelText: String(max - r), nextText: grades[g + 1][0],
    };
}

/** What the level-up reward panel and the chat lines say (m_405e60). */
export function levelupRewardView(rewards = [], rewardTp = 0) {
    const tp = Math.trunc(int(rewardTp));
    const tpText = `TP +${String(tp).padStart(2, "0")}`;
    const items = Array.isArray(rewards) ? rewards : [];
    if (!items.length) {
        const sentence = `레벨업으로 ${tpText} 이(가) 지급되었습니다.^^`;
        return {
            kind: "tp", tpText, basic: "", item: "", onlyTpText: tpText,
            header: "★★★ 축하합니다! ★★★", sentence,
        };
    }
    const itemText = items.length > 1 ? `${items[0]}, ${items[1]}` : String(items[0] ?? "");
    const sentence = `레벨업으로 ${tpText}와 ${itemText} 아이템이 지급되었습니다.^^ 선물함을 확인하세요`;
    return {
        kind: "items", tpText, basic: "", item: itemText, onlyTpText: "",
        header: "★★★ 축하합니다! ★★★", sentence,
    };
}

/** The bonus total and the badge animation (m_406a20). */
export function bonusView(report) {
    const superBonus = int(report?.super_bonus);
    const plusBonus = int(report?.plus_bonus);
    const speedBonus = int(report?.speed_bonus);
    const base = superBonus || plusBonus;
    const total = base + speedBonus;
    let animation = "";
    let repeat = 0;
    if (base) {
        if (int(report?.pc_room) === 4) { animation = "pcplus"; repeat = 2; }
        else if (superBonus) { animation = "superplus"; repeat = 1; }
        else { animation = "pplus"; repeat = 1; }
    }
    return { total, visible: total > 0, animation, repeat, speedAnimation: speedBonus !== 0 };
}
