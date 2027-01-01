// The parts of the lobby's social side that need no screen: friends and requests, whispers and
// their commands, the details of a profile, and the countdown of an invitation.

import { GRADES } from "./grades.ts";

export const INVITE_TIMEOUT = 15000;        // milliseconds, both dialogs of 0x470c60 and 0x4716c0
export const INVITE_TICK = 100;             // and their timers
export const WHISPER_MAX = 200;             // characters, tet4server/settings.py WHISPER_LENGTH
export const MAX_FRIENDS = 200;             // the original's limit
export const FRIENDS_LINE = "[Friends]";
export const [WHISPER_ALL, WHISPER_FRIENDS, WHISPER_NONE] = ["A", "F", "N"];

export const WHISPER_NOTICES = {
    A: "모든 귓말 허용 상태로 설정되었습니다.",
    F: "친구만 귓말 허용 상태로 설정되었습니다.",
    N: "모든 귓말 거부 상태로 설정되었습니다.",
};
export const CHAT_HELP = [
    "귓말:/w(/ㅈ) 닉네임 채팅내용 엔터",
    "친구만 귓말허용:/f(/ㄹ) 엔터",
    "모든 귓말거부:/r(/ㄱ) 엔터",
    "모든 귓말허용:/a(/ㅁ) 엔터",
    "채팅 도움말 (/?, /h)",
    "[팁]/w 입력 후 방향키 입력하면 최근 대화한 닉네임 자동입력",
];
export const WHISPER_USAGE = "사용법:/w(/ㅈ) [닉네임[채팅내용]";

export const profileError = {
    self: "본인에게는 귓말을 보낼 수 없습니다.",
    blocked: (name) => `${name}님은 귓말거부 상대에 등록되어 있습니다.`,
    blockedAdd: "귓말거부상대에서 삭제 후 친구 추가를 할 수 있습니다.",
    emptyId: "아이디를 입력해 주세요.",
    maxFriends: "친구는 최대 200명까지 등록할 수 있습니다.",
};

/** The title of a grade, from the 26 in grades.js. */
export function gradeForRating(rating) {
    const value = Number(rating) || 0;
    for (let at = GRADES.length - 1; at >= 0; at--) {
        if (value >= Number(GRADES[at][1])) return at;
    }
    return 0;
}

/** The place where a friend is: a lobby, Single Mode, a room or offline. */
export function friendPlace(friend) {
    if (!friend?.online) return { kind: "offline", text: "" };
    // The account port says null for the lobby, 0 for Single Mode and the number of a room.
    if (friend.room === null || friend.room === undefined) return { kind: "lobby", text: "대기실" };
    if (Number(friend.room) === 0) return { kind: "single", text: "싱글" };
    if (Number(friend.room) > 0) return { kind: "room", text: String(friend.room) };
    return { kind: "lobby", text: "대기실" };
}

// ---- Whisper and system lines

export const formatWhisperIncoming = (name, text) => `[귓] ${name}: ${text}`;
export const formatWhisperOutgoing = (name, text) => `to ${name} : ${text}`;
export const formatFriendRequest = (name) =>
    `[${name}]님이 친구등록 요청을 했습니다.친구로 등록하시겠습니까?`;
export const formatFriendRequestTitle = (count) => `친구등록(총 요청건수:${Number(count) || 0}건)`;
export const formatFriendRemove = (name) => `[${name}]님을 친구목록에서 삭제하시겠습니까?`;
export const formatFriendReject = (name) => `[${name}]님의 친구요청을 거절하시겠습니까?`;
export const formatFriendCancel = (name) => `[${name}]님에게 보낸 친구요청을 취소하시겠습니까?`;
export const formatInviteTitle = (name) => `${name} 님의 게임 신청입니다.`;
export const formatMoveToFriend = (name) => `[${name}]님이 있는 곳으로 이동합니다.`;

// ---- Invitations: 15 seconds, 100 ms a tick, 15000 on the bar

export const inviteSeconds = (remaining) => Math.max(0, Math.floor(Math.max(0, remaining) / 1000));
export const inviteProgress = (remaining) =>
    Math.min(1, Math.max(0, (Number(remaining) || 0) / INVITE_TIMEOUT));

/** The state of an invitation or its answer, started at `startedAt`, at the time `now`. */
export function inviteState(startedAt, now = startedAt) {
    const elapsed = Math.max(0, (Number(now) || 0) - (Number(startedAt) || 0));
    const remaining = Math.max(0, INVITE_TIMEOUT - elapsed);
    return { remaining, seconds: inviteSeconds(remaining), progress: inviteProgress(remaining),
             expired: remaining <= 0 };
}

/** What goes into Channel_ResponseInviteGameToS. Yes and no are both 0; 1 means no answer. */
export const inviteAnswer = (choice) => choice === "accept" || choice === "reject" ? 0 : 1;

/** The room of an invitation, from its options as the lobby knows them. */
export function inviteRoomDetails(room, options = "") {
    const modes = { Y: "아이템전", N: "노템전", R: "레이스", S: "서바이벌", H: "페인팅" };
    const kinds = { N: "일반방", P: "플러스방", S: "슈퍼방" };
    const level = Number(String(options).slice(10)) + 1 || 1;
    return {
        room: room ?? 0,
        mode: modes[options[0]] ?? "",
        kind: kinds[options[5]] ?? "일반방",
        level: `${level} Level`,
    };
}

/** The players of the lobby who may be invited, in the column order of the dialog. */
export function inviteCandidates(members, self, blocked = new Set()) {
    const rows = [];
    for (const member of members) {
        if (!member || member.member === self || member.member === undefined) continue;
        if (member.room) continue;                  // only a player in the lobby
        if (blocked.has(member.member)) continue;
        rows.push(member);
    }
    return rows.sort((one, other) => one.member.localeCompare(other.member));
}

export function sortInviteRows(rows, column, backwards = false) {
    const keys = {
        id: (row) => row.member ?? "",
        gender: (row) => row.gender ?? "",
        level: (row) => row.grade_name ?? "",
        rating: (row) => Number(row.rating) || 0,
        matchcount: (row) => Number(row.plays) || 0,
    };
    const key = keys[column] ?? keys.id, sign = backwards ? -1 : 1;
    return [...rows].sort((one, other) => {
        const a = key(one), b = key(other);
        const order = typeof a === "number" ? a - b : String(a).localeCompare(String(b));
        return sign * order || String(one.member ?? "").localeCompare(String(other.member ?? ""));
    });
}

// ---- Channel lines of the friends' connection: JSON objects, one to a line

/** Splits complete lines off a buffer; keeps the unfinished end. */
export function splitLines(buffer, chunk = "") {
    const text = String(buffer ?? "") + String(chunk ?? "");
    const parts = text.split("\n");
    return { lines: parts.slice(0, -1).map((line) => line.replace(/\r$/, "")), rest: parts.at(-1) };
}

export function parseServerLine(line) {
    if (!line.trim()) return null;
    try {
        const value = JSON.parse(line);
        return value && typeof value === "object" ? value : null;
    } catch {
        return null;
    }
}

// ---- Friends, requests, the block list and the whisper setting

export class FriendsState {
    [key: string]: any;
    constructor({ self = "", blocked = [], whisperMode = WHISPER_ALL } = {}) {
        this.self = self;
        this.friends = new Map();       // name -> row
        this.requests = new Map();      // name -> row of a player who asks
        this.asked = new Map();         // name -> row of a player we asked
        this.blocked = new Set(blocked);
        this.whisperMode = [WHISPER_ALL, WHISPER_FRIENDS, WHISPER_NONE].includes(whisperMode)
            ? whisperMode : WHISPER_ALL;
    }

    setSelf(name) {
        this.self = name ?? "";
    }

    isFriend(name) {
        return this.friends.has(name);
    }

    isBlocked(name) {
        return this.blocked.has(name);
    }

    isAsked(name) {
        return this.asked.has(name);
    }

    /** What a row of the server has, in the shape this client keeps. */
    static rowOf(event) {
        return {
            id: event.id ?? 0,
            name: event.name ?? "",
            gender: event.gender ?? "",
            rating: Number(event.rating) || 0,
            online: event.channel !== null && event.channel !== undefined,
            channel: event.channel ?? null,
            room: event.room === null || event.room === undefined ? null : Number(event.room) || 0,
            options: event.options ?? "",
        };
    }

    /** Applies one event of the account port; returns what the screen should do about it. */
    applyEvent(event) {
        if (!event || typeof event !== "object") return null;
        const kind = event.event;
        const name = event.name ?? "";
        switch (kind) {
        case "friend": {
            const row = FriendsState.rowOf(event);
            this.friends.set(name, row);
            this.requests.delete(name);
            this.asked.delete(name);
            return { kind: "friend", name, row, becameFriend: true, refresh: true };
        }
        case "no friend":
            this.friends.delete(name);
            return { kind: "noFriend", name, refresh: true };
        case "request": {
            const row = FriendsState.rowOf(event);
            this.requests.set(name, row);
            return { kind: "request", name, row, refresh: true };
        }
        case "no request":
            this.requests.delete(name);
            return { kind: "noRequest", name, refresh: true };
        case "asked": {
            const row = FriendsState.rowOf(event);
            this.asked.set(name, row);
            return { kind: "asked", name, row, refresh: true };
        }
        case "whisper": {
            const text = event.text ?? "";
            if (name !== FRIENDS_LINE && !this.acceptsWhisper(name)) {
                return { kind: "ignoredWhisper", name, text };
            }
            return { kind: "whisper", name, text, line: formatWhisperIncoming(name, text) };
        }
        case "error": {
            const line = formatWhisperIncoming(FRIENDS_LINE,
                [name, event.text ?? ""].filter(Boolean).join(" "));
            return { kind: "error", name, text: event.text ?? "", line };
        }
        default:
            return { kind: "unknown", event };
        }
    }

    /** May a whisper of this player be shown with the current settings? */
    acceptsWhisper(name) {
        if (name === FRIENDS_LINE) return true;
        if (this.blocked.has(name)) return false;
        if (this.whisperMode === WHISPER_NONE) return false;
        if (this.whisperMode === WHISPER_FRIENDS) return this.friends.has(name);
        return true;
    }

    setWhisperMode(mode) {
        if (![WHISPER_ALL, WHISPER_FRIENDS, WHISPER_NONE].includes(mode)) return null;
        this.whisperMode = mode;
        return WHISPER_NOTICES[mode];
    }

    block(name) {
        if (!name || name === this.self) return false;
        const had = this.blocked.has(name);
        this.blocked.add(name);
        return !had;
    }

    unblock(name) {
        return this.blocked.delete(name);
    }

    /** The line to send for adding a friend, or the words that say why not. */
    buildAdd(name) {
        const target = String(name ?? "").trim();
        if (!target) return { ok: false, error: profileError.emptyId };
        if (target === this.self) return { ok: false, error: "자신을 친구로 등록할 수 없습니다." };
        if (this.blocked.has(target)) return { ok: false, error: profileError.blockedAdd };
        if (this.friends.has(target)) return { ok: false, error: "이미 친구로 등록되어 있습니다." };
        if (this.friends.size >= MAX_FRIENDS) return { ok: false, error: profileError.maxFriends };
        return { ok: true, request: { op: "add", name: target } };
    }

    buildRemove(name) {
        const target = String(name ?? "").trim();
        if (!target) return { ok: false, error: profileError.emptyId };
        return { ok: true, request: { op: "remove", name: target } };
    }

    /** The line to send for a whisper, or the reason it is refused. */
    buildWhisper(name, text, max = WHISPER_MAX) {
        const target = String(name ?? "").trim();
        let message = String(text ?? "").trim();
        if (!target) return { ok: false, error: WHISPER_USAGE };
        if (target === this.self) return { ok: false, error: profileError.self };
        if (this.blocked.has(target)) return { ok: false, error: profileError.blocked(target) };
        if (!message) return { ok: false, error: WHISPER_USAGE };
        message = Array.from(message).slice(0, max).join("");
        return { ok: true, request: { op: "whisper", name: target, text: message },
                 line: formatWhisperOutgoing(target, message), name: target, text: message };
    }

    /** A line typed into the chat: a command, a whisper, or an ordinary message. */
    chatInput(text) {
        const message = String(text ?? "").trim();
        if (!message) return null;
        if (message.startsWith("/")) {
            const [word, ...rest] = message.split(/\s+/);
            const restText = message.slice(word.length).trim();
            if (word === "/w" || word === "/ㅈ") {
                const space = restText.search(/\s/);
                if (!restText || space < 0) return { type: "notice", text: WHISPER_USAGE };
                const name = restText.slice(0, space);
                const said = restText.slice(space).trim();
                const whisper = this.buildWhisper(name, said);
                if (!whisper.ok) return { type: "notice", text: whisper.error };
                return { type: "whisper", ...whisper };
            }
            if (word === "/f" || word === "/ㄹ") return this.changeMode(WHISPER_FRIENDS);
            if (word === "/a" || word === "/ㅁ") return this.changeMode(WHISPER_ALL);
            if (word === "/r" || word === "/ㄱ") return this.changeMode(WHISPER_NONE);
            if (word === "/h" || word === "/?") return { type: "help", lines: CHAT_HELP };
        }
        return { type: "chat", text: message };
    }

    changeMode(mode) {
        const notice = this.setWhisperMode(mode);
        return { type: "mode", mode, notice };
    }

    /** The rows of a tab of the friends' list, sorted by a column. */
    visible(tab = "online", { column = "nickname", backwards = false } = {}) {
        let rows;
        if (tab === "black") {
            rows = [...this.blocked].filter((name) => name !== this.self)
                .map((name) => ({ name, blocked: true, online: false, room: 0, rating: 0,
                                  gender: "" }));
        } else if (tab === "offline") {
            rows = [...this.friends.values()].filter((row) => !row.online)
                .map((row) => ({ ...row }));
        } else {
            rows = [...this.friends.values()].filter((row) => row.online).map((row) => ({ ...row }));
            for (const row of this.requests.values()) rows.push({ ...row, request: true });
        }
        const keys = {
            nickname: (row) => row.name ?? "",
            roomno: (row) => friendPlace(row).text,
            gender: (row) => row.gender ?? "",
            rating: (row) => gradeForRating(row.rating),
        };
        const key = keys[column] ?? keys.nickname, sign = backwards ? -1 : 1;
        return rows.sort((one, other) => {
            const a = key(one), b = key(other);
            const order = typeof a === "number" ? a - b : String(a).localeCompare(String(b));
            return sign * order || String(one.name).localeCompare(String(other.name));
        });
    }

    counts() {
        const all = [...this.friends.values()];
        return { online: all.filter((row) => row.online).length,
                 offline: all.filter((row) => !row.online).length,
                 blocked: this.blocked.size,
                 requests: this.requests.size };
    }

    /** What is kept in this browser between visits. */
    saved() {
        return { blocked: [...this.blocked], whisperMode: this.whisperMode };
    }
}

// ---- Profiles: basic figures, single-mode ranks, missions, emblems and titles

const SINGLE_KEYS = ["marathon", "forty", "ultra"];

export function resolveItemName(items, code, fallback = "") {
    if (!code) return fallback;
    return items?.find?.((item) => item?.code === code)?.name || fallback;
}

export function titleText(profile, titles) {
    const code = profile?.title || titles?.shown || "";
    if (!code) return "[호칭없음]";
    const name = resolveItemName(titles?.items, code, "");
    return `[${(name || code).replace(/^\(호칭\)\s*/, "")}]`;
}

export function matchRecord(wins, losses) {
    const w = Number(wins) || 0, l = Number(losses) || 0;
    return `${w + l}전 ${w}승 ${l}패`;
}

export function winPercent(wins, losses) {
    const w = Number(wins) || 0, l = Number(losses) || 0, plays = w + l;
    return `${plays ? (100 * w / plays).toFixed(2) : "0.00"} %`;
}

export const singleRankText = (entry) =>
    Number(entry?.rank) > 0 ? `${Number(entry.rank)} 위` : "--위";

/** The text of the four pages of a profile window, from a GetDisplayMemberInfo reply. */
export function profileView(reply, { points = null } = {}) {
    const basic = reply?.basic ?? {}, profile = reply?.profile ?? {};
    const modes = new Map((profile.single_modes ?? []).map((entry) => [Number(entry.mode), entry]));
    const rankings = {};
    for (const [at, key] of SINGLE_KEYS.entries()) rankings[key] = singleRankText(modes.get(at));
    const school = profile.school ?? {};
    return {
        member: reply?.member ?? profile.member ?? "",
        title: titleText(profile, reply?.titles),
        ageSex: `(${Number(basic.age) || 0}세/${
            basic.gender === "F" ? "여" : basic.gender === "M" ? "남" : "--"})`,
        tp: points === null || points === undefined ? "" : `${Number(points).toLocaleString("en")} TP`,
        grade: Number(basic.grade) || 0,
        gradeName: basic.grade_name ?? GRADES[Number(basic.grade) || 0]?.[0] ?? "",
        bestGrade: Number(profile.best_grade ?? basic.best_grade) || 0,
        bestGradeName: profile.best_grade_name
            ?? GRADES[Number(profile.best_grade ?? basic.best_grade) || 0]?.[0] ?? "",
        rating: Number(basic.rating) || 0,
        matchRecord: matchRecord(basic.wins, basic.losses),
        percentWin: winPercent(basic.wins, basic.losses),
        averageSpeed: ((Number(basic.speed) || 0) / 1000).toFixed(3),
        averageAttackSpeed: ((Number(basic.attack_speed) || 0) / 1000).toFixed(3),
        maxCombo: String(Number(basic.max_combo) || 0),
        maxWin: `${Number(profile.best_streak) || 0}연승`,
        rankings,
        schoolName: school.name || "등록학교가 없습니다",
        schoolRanking: school.rank > 0 ? `${school.rank}위` : "--위",
        guild: basic.guild || "길드가입하기",
        guildName: basic.guild || "",
        emblem: profile.emblem || reply?.emblems?.shown || "T20000",
        titles: reply?.titles ?? { items: [], shown: profile.title ?? "", slots: 0 },
        emblems: reply?.emblems ?? { items: [], shown: profile.emblem ?? "", slots: 0 },
        missions: reply?.missions ?? [],
        missionStates: reply?.mission_states ?? [],
        profile,
        basic,
    };
}

const NO_MISSION = 0xFFFFFFFF;
const SKIPPED_MISSIONS = new Set([16, 17, 18, 19, 24]);    // 0x004885c0

/** The missions of a profile, joined with how far the player is. */
export function missionEntries(reply) {
    const states = new Map<number, any>((reply?.mission_states ?? []).map((state: any) => [Number(state.mission), state]));
    return (reply?.missions ?? []).map((mission) => {
        const state: any = states.get(Number(mission.mission)) ?? { progress: "", state: 10 };
        return { ...mission, progress: state.progress ?? "", state: Number(state.state),
                 done: Number(state.state) === 99, underway: Number(state.state) === 10 };
    }).filter((mission) => !SKIPPED_MISSIONS.has(Number(mission.mission)) && mission.state !== 5);
}

/** The list of the mission page, by its filter: all, done or underway. */
export function missionView(reply, filter = "all") {
    const all = missionEntries(reply);
    const counts = {
        total: all.length,
        success: all.filter((mission) => mission.done).length,
        ing: all.filter((mission) => mission.underway).length,
    };
    const shown = filter === "success" ? all.filter((mission) => mission.done)
        : filter === "ing" ? all.filter((mission) => mission.underway) : all;
    return { counts, missions: shown, all };
}

/** Emblems or titles of a profile: their items, filters and counts. */
// 0x485640 and 0x4ed9d0 know these emblems by their codes.
const GRADE_EMBLEMS = new Set(["T20000", "T20001"]);
const MISSION_EMBLEMS = new Set(["T20042", "T20043", "T20044", "T20045"]);

export function decorationView(reply, kind) {
    const key = kind === "title" ? "titles" : "emblems";
    const source = reply?.[key] ?? { items: [], shown: "", slots: 0 };
    const seen = new Set(), items = [];
    for (const item of source.items ?? []) {
        if (!item?.code) continue;
        const code = item.code;
        if (kind === "emblem" && code === "T20000" && seen.has(code)) continue;
        if (seen.has(code)) continue;
        seen.add(code);
        const mission = Number(item.mission) === NO_MISSION || item.mission === undefined
            ? -1 : Number(item.mission);
        items.push({ code, name: item.name ?? "", mission, kind: GRADE_EMBLEMS.has(code) ? "grade"
            : mission >= 0 || MISSION_EMBLEMS.has(code) ? "mission" : "deco" });
    }
    if (kind === "emblem" && !seen.has("T20000")) {
        items.unshift({ code: "T20000", name: "등급 엠블럼", mission: -1, kind: "grade" });
    }
    const shown = source.shown || (kind === "emblem"
        ? (reply?.profile?.emblem || "T20000") : (reply?.profile?.title || ""));
    const counts = {
        total: items.length,
        mission: items.filter((item) => item.kind === "mission").length,
        deco: items.filter((item) => item.kind === "deco").length,
    };
    return { items, shown, slots: Number(source.slots) || 0, counts };
}

export function filterDecorations(view, filter = "all") {
    if (filter === "mission") return view.items.filter((item) => item.kind === "mission");
    if (filter === "deco") return view.items.filter((item) => item.kind === "deco");
    return view.items;
}

/** The mission record for a decoration code, when it has one. */
export function decorationMission(missionList, item) {
    if (!item || item.mission < 0) return null;
    return (missionList ?? []).find((mission) => Number(mission.mission) === item.mission) ?? null;
}

/** The line of a single-mode ranking of a profile, as the list in 통계 shows it. */
export function singleRecord(profile, mode) {
    return (profile?.single_modes ?? []).find((entry) => Number(entry.mode) === Number(mode)) ?? null;
}
