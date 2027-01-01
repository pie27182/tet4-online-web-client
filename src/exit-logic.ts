// What the channel-exit popup (CDlgChannelExit / ch_exitpopup) puts on its MyRecord panel:
// the counts since entering the channel, and the grade gauge the same as the lobby's own record.

import { GRADES } from "./grades.ts";
import { format } from "./language.ts";
import { formatNumber } from "./shop-logic.ts";

const number = (value) => Number(value) || 0;

/** The four lobby numbers the session deltas are measured from (FUN_004d1030). */
export function sessionBaseline(own: any = {}) {
    return {
        rating: number(own?.rating),
        plays: number(own?.plays),
        wins: number(own?.wins),
        losses: number(own?.losses),
    };
}

/** What the lobby's chat says of the games played in a room (HGF5V's OnUserExitGameRoom, 0x60a06080). */
export function roomRecordLine(text, before, own: any = {}) {
    const now = sessionBaseline(own), since = (key) => now[key] - before[key];
    const [plays, wins, losses, rating] = ["plays", "wins", "losses", "rating"].map(since);
    return plays ? format(text, plays, wins, plays - wins - losses, losses, `${rating < 0 ? "" : "+"}${rating}`) : "";
}

/** The session's counters and the snapshot they started from. */
export function newSession(own: any = null) {
    return { tp: 0, missions: 0, cubes: 0, baseline: own ? sessionBaseline(own) : null };
}

/** Takes the snapshot once, as soon as the player's member data is here. */
export function ensureSessionBaseline(session, own: any = null) {
    if (session && !session.baseline && own) session.baseline = sessionBaseline(own);
    return session?.baseline ?? sessionBaseline(own);
}

/** The grade line: next grade, remaining rating, medal frame and 169 px gauge (m_48c1d0). */
export function exitLevelView(own: any = {}, grades = GRADES) {
    const last = number(own?.grade) >= grades.length - 1;
    const grade = Math.max(0, Math.min(Math.trunc(number(own?.grade)), grades.length - 1));
    const rating = number(own?.rating);
    if (last) return { last: true, medal: grade, next: "", remaining: 0, gauge: 169 };
    const [, least] = grades[grade], [next, needed] = grades[grade + 1];
    const part = needed === least ? 1 : (rating - least) / (needed - least);
    return {
        last: false, medal: grade + 1, next,
        remaining: needed - rating, gauge: Math.trunc(169 * part),
    };
}

/** Every text and value of the popup's group_mygameinfo. */
export function exitSessionView(session: any, own: any = {}, grades = GRADES) {
    const baseline = session?.baseline ?? sessionBaseline(own);
    const rating = number(own?.rating);
    const ratingDelta = rating - baseline.rating;
    const plays = number(own?.plays) - baseline.plays;
    const wins = number(own?.wins) - baseline.wins;
    const losses = number(own?.losses) - baseline.losses;
    const decided = wins + losses;
    const winPercent = decided ? (wins / decided) * 100 : 0;
    return {
        tp: `${formatNumber(session?.tp ?? 0)} TP획득`,       // "%s획득" with FUN_0052b1f0's " TP"
        ratingDelta, plusRating: ratingDelta >= 1,
        ratingText: ratingDelta >= 1 ? `+${ratingDelta}` : String(ratingDelta),  // "+%d" / "%d"
        record: `${plays}전 ${wins}승 ${losses}패`,
        winPercent: `${winPercent.toFixed(2)}%`,                // "%2.2f%%"
        missions: `${number(session?.missions)}개`,
        cubes: `${number(session?.cubes)}개`,
        ...exitLevelView(own, grades),
    };
}
