import assert from "node:assert/strict";
import test from "node:test";
import { GRADES } from "../src/grades.ts";
import {
    CHAT_HELP, FRIENDS_LINE, INVITE_TICK, INVITE_TIMEOUT, MAX_FRIENDS, WHISPER_ALL,
    WHISPER_FRIENDS, WHISPER_MAX, WHISPER_NONE, WHISPER_NOTICES, WHISPER_USAGE, FriendsState,
    decorationMission, decorationView, filterDecorations, formatFriendCancel, formatFriendReject,
    formatFriendRemove, formatFriendRequest, formatFriendRequestTitle, formatInviteTitle,
    formatMoveToFriend, formatWhisperIncoming, formatWhisperOutgoing, friendPlace, gradeForRating,
    inviteAnswer, inviteCandidates, inviteProgress, inviteRoomDetails, inviteSeconds, inviteState,
    matchRecord, missionEntries, missionView, parseServerLine, profileError, profileView,
    resolveItemName, singleRankText, singleRecord, sortInviteRows, splitLines, titleText, winPercent,
} from "../src/social-logic.ts";

test("constants match the client and server limits", () => {
    assert.equal(INVITE_TIMEOUT, 15000);
    assert.equal(INVITE_TICK, 100);
    assert.equal(WHISPER_MAX, 200);
    assert.equal(MAX_FRIENDS, 200);
    assert.equal(FRIENDS_LINE, "[Friends]");
    assert.deepEqual([WHISPER_ALL, WHISPER_FRIENDS, WHISPER_NONE], ["A", "F", "N"]);
    assert.equal(CHAT_HELP.length, 6);
    assert.ok(CHAT_HELP.includes("귓말:/w(/ㅈ) 닉네임 채팅내용 엔터"));
});

test("grades and places follow the tables", () => {
    assert.equal(GRADES.length, 26);
    assert.equal(gradeForRating(-5), 0);
    assert.equal(gradeForRating(0), 0);
    assert.equal(gradeForRating(999), 0);
    assert.equal(gradeForRating(1000), 1);
    assert.equal(gradeForRating(3499), 1);
    assert.equal(gradeForRating(3500), 2);
    assert.equal(gradeForRating(80000), 25);
    assert.equal(gradeForRating(999999), 25);
    assert.equal(gradeForRating(undefined), 0);
    assert.deepEqual(friendPlace(null), { kind: "offline", text: "" });
    assert.deepEqual(friendPlace({ online: false, room: 5 }), { kind: "offline", text: "" });
    assert.deepEqual(friendPlace({ online: true, room: null }), { kind: "lobby", text: "대기실" });
    assert.deepEqual(friendPlace({ online: true, room: 0 }), { kind: "single", text: "싱글" });
    assert.deepEqual(friendPlace({ online: true, room: 7 }), { kind: "room", text: "7" });
});

test("social lines are written as in the original", () => {
    assert.equal(formatWhisperIncoming("bob", "hi"), "[귓] bob: hi");
    assert.equal(formatWhisperOutgoing("bob", "hi"), "to bob : hi");
    assert.equal(formatFriendRequest("bob"),
        "[bob]님이 친구등록 요청을 했습니다.친구로 등록하시겠습니까?");
    assert.equal(formatFriendRequestTitle(3), "친구등록(총 요청건수:3건)");
    assert.equal(formatFriendRequestTitle(undefined), "친구등록(총 요청건수:0건)");
    assert.equal(formatFriendRemove("bob"), "[bob]님을 친구목록에서 삭제하시겠습니까?");
    assert.equal(formatFriendReject("bob"), "[bob]님의 친구요청을 거절하시겠습니까?");
    assert.equal(formatFriendCancel("bob"), "[bob]님에게 보낸 친구요청을 취소하시겠습니까?");
    assert.equal(formatInviteTitle("bob"), "bob 님의 게임 신청입니다.");
    assert.equal(formatMoveToFriend("bob"), "[bob]님이 있는 곳으로 이동합니다.");
    assert.equal(profileError.blocked("bob"), "bob님은 귓말거부 상대에 등록되어 있습니다.");
    assert.equal(profileError.emptyId, "아이디를 입력해 주세요.");
    assert.equal(WHISPER_NOTICES.A, "모든 귓말 허용 상태로 설정되었습니다.");
    assert.equal(WHISPER_USAGE, "사용법:/w(/ㅈ) [닉네임[채팅내용]");
});

test("invitation countdown, answers and room details", () => {
    assert.equal(inviteSeconds(15000), 15);
    assert.equal(inviteSeconds(14999), 14);
    assert.equal(inviteSeconds(1000), 1);
    assert.equal(inviteSeconds(999), 0);
    assert.equal(inviteSeconds(-50), 0);
    assert.equal(inviteProgress(15000), 1);
    assert.equal(inviteProgress(7500), 0.5);
    assert.equal(inviteProgress(0), 0);
    assert.equal(inviteProgress(-10), 0);
    assert.equal(inviteProgress(30000), 1);
    assert.equal(inviteProgress(NaN), 0);
    assert.deepEqual(inviteState(1000, 1000),
        { remaining: 15000, seconds: 15, progress: 1, expired: false });
    assert.deepEqual(inviteState(1000, 8000),
        { remaining: 8000, seconds: 8, progress: 8000 / 15000, expired: false });
    assert.deepEqual(inviteState(1000, 16000),
        { remaining: 0, seconds: 0, progress: 0, expired: true });
    assert.equal(inviteState(1000, 500).remaining, 15000);
    assert.equal(inviteAnswer("accept"), 0);
    assert.equal(inviteAnswer("reject"), 0);
    assert.equal(inviteAnswer("timeout"), 1);
    assert.equal(inviteAnswer("anything"), 1);
    assert.deepEqual(inviteRoomDetails(7, "N000MNN"),
        { room: 7, mode: "노템전", kind: "일반방", level: "1 Level" });
    assert.deepEqual(inviteRoomDetails(2, "Y000MP00005"),
        { room: 2, mode: "아이템전", kind: "플러스방", level: "6 Level" });
    assert.deepEqual(inviteRoomDetails(3, "N000MS0000"),
        { room: 3, mode: "노템전", kind: "슈퍼방", level: "1 Level" });
    assert.deepEqual(inviteRoomDetails(4, ""),
        { room: 4, mode: "", kind: "일반방", level: "1 Level" });
    assert.equal(inviteRoomDetails(5, "R000NN0009").mode, "레이스");
    assert.equal(inviteRoomDetails(5, "S000NN0009").mode, "서바이벌");
    assert.equal(inviteRoomDetails(5, "H000NN0000").mode, "페인팅");
});

test("invite candidates skip self, rooms and blocked players, and sort by every column", () => {
    const members = [
        { member: "me", room: 0, rating: 1 },
        { member: "bob", room: 0, gender: "M", grade_name: "초보", rating: 300, plays: 3 },
        { member: "alice", room: 0, gender: "F", grade_name: "고수", rating: 100, plays: 9 },
        { member: "roomed", room: 4 },
        { member: "blocked", room: 0 },
        null,
        {},
    ];
    const blocked = new Set(["blocked"]);
    const invited = inviteCandidates(members, "me", blocked);
    assert.deepEqual(invited.map((row) => row.member), ["alice", "bob"]);
    assert.deepEqual(sortInviteRows(invited, "id").map((row) => row.member), ["alice", "bob"]);
    assert.deepEqual(sortInviteRows(invited, "id", true).map((row) => row.member), ["bob", "alice"]);
    assert.deepEqual(sortInviteRows(invited, "gender").map((row) => row.member), ["alice", "bob"]);
    assert.deepEqual(sortInviteRows(invited, "gender", true).map((row) => row.member), ["bob", "alice"]);
    assert.deepEqual(sortInviteRows(invited, "level").map((row) => row.member), ["alice", "bob"]);
    assert.deepEqual(sortInviteRows(invited, "rating").map((row) => row.member), ["alice", "bob"]);
    assert.deepEqual(sortInviteRows(invited, "matchcount").map((row) => row.member), ["bob", "alice"]);
    assert.deepEqual(sortInviteRows(invited, "unknown").map((row) => row.member), ["alice", "bob"]);
});

test("friend connection lines are split and parsed", () => {
    const one = splitLines("", '{"event":"friend","name":"bob"}\n{"event":');
    assert.deepEqual(one.lines, ['{"event":"friend","name":"bob"}']);
    assert.equal(one.rest, '{"event":');
    const two = splitLines(one.rest, ' "whisper"}\r\n\n');
    assert.deepEqual(two.lines, ['{"event": "whisper"}', ""]);
    assert.equal(two.rest, "");
    assert.equal(parseServerLine(""), null);
    assert.equal(parseServerLine("   "), null);
    assert.equal(parseServerLine("not json"), null);
    assert.equal(parseServerLine("2"), null);
    assert.deepEqual(parseServerLine('{"event":"friend"}'), { event: "friend" });
});

test("friends, requests, asked and removals update the state", () => {
    const state = new FriendsState({ self: "me", blocked: ["bad"], whisperMode: WHISPER_FRIENDS });
    let result = state.applyEvent({ event: "friend", id: 7, name: "bob", gender: "M", rating: 1200,
        channel: 1, room: 3, options: "N000MNN" });
    assert.equal(result.kind, "friend");
    assert.equal(result.name, "bob");
    assert.equal(result.row.online, true);
    assert.equal(result.row.room, 3);
    assert.equal(result.row.channel, 1);
    assert.equal(state.isFriend("bob"), true);
    assert.deepEqual(state.counts(), { online: 1, offline: 0, blocked: 1, requests: 0 });
    state.applyEvent({ event: "friend", id: 8, name: "carol", gender: "F", rating: 300,
        channel: null, room: 0, options: "" });
    assert.deepEqual(state.counts(), { online: 1, offline: 1, blocked: 1, requests: 0 });
    result = state.applyEvent({ event: "request", id: 9, name: "dave", gender: "M",
        rating: 50, channel: 2, room: 0, options: "" });
    assert.equal(result.kind, "request");
    assert.equal(state.requests.has("dave"), true);
    assert.deepEqual(state.counts(), { online: 1, offline: 1, blocked: 1, requests: 1 });
    assert.deepEqual(state.visible("online").map((row) => row.name), ["bob", "dave"]);
    assert.equal(state.visible("online").find((row) => row.name === "dave").request, true);
    assert.deepEqual(state.visible("offline").map((row) => row.name), ["carol"]);
    assert.deepEqual(state.visible("black").map((row) => row.name), ["bad"]);
    assert.equal(state.visible("black")[0].blocked, true);
    result = state.applyEvent({ event: "asked", name: "erin" });
    assert.equal(result.kind, "asked");
    assert.equal(state.isAsked("erin"), true);
    result = state.applyEvent({ event: "friend", id: 10, name: "erin", gender: "F", rating: 10,
        channel: 1, room: 0 });
    assert.equal(state.isAsked("erin"), false);
    assert.equal(state.isFriend("erin"), true);
    result = state.applyEvent({ event: "no request", name: "dave" });
    assert.equal(result.kind, "noRequest");
    assert.equal(state.requests.has("dave"), false);
    result = state.applyEvent({ event: "no friend", name: "carol" });
    assert.equal(result.kind, "noFriend");
    assert.equal(state.isFriend("carol"), false);
    assert.equal(state.applyEvent(null), null);
    assert.equal(state.applyEvent({ event: "something" }).kind, "unknown");
    state.applyEvent({ event: "request", id: 1, name: "dave", rating: 100, gender: "M",
        channel: 1, room: 0 });
    state.applyEvent({ event: "friend", id: 2, name: "zoe", rating: 5000, gender: "F",
        channel: 1, room: 0 });
    assert.deepEqual(state.visible("online", { column: "rating" }).map((row) => row.name),
        ["dave", "erin", "bob", "zoe"]);
    assert.deepEqual(state.visible("online", { column: "rating", backwards: true })
        .map((row) => row.name), ["zoe", "bob", "dave", "erin"]);
    assert.deepEqual(state.visible("online", { column: "nickname", backwards: true })
        .map((row) => row.name).slice(0, 2), ["zoe", "erin"]);
});

test("blocking, whisper modes and whispers", () => {
    const state = new FriendsState({ self: "me" });
    state.applyEvent({ event: "friend", id: 1, name: "bob", gender: "M", rating: 0, channel: 1 });
    assert.equal(state.block("me"), false);
    assert.equal(state.block("bad"), true);
    assert.equal(state.block("bad"), false);
    assert.equal(state.isBlocked("bad"), true);
    assert.equal(state.unblock("bad"), true);
    assert.equal(state.unblock("bad"), false);
    assert.equal(state.block("bad"), true);
    assert.equal(state.setWhisperMode("X"), null);
    assert.equal(state.whisperMode, WHISPER_ALL);
    assert.equal(state.setWhisperMode(WHISPER_NONE), WHISPER_NOTICES.N);
    assert.equal(state.acceptsWhisper("bob"), false);
    assert.equal(state.acceptsWhisper(FRIENDS_LINE), true);
    state.setWhisperMode(WHISPER_FRIENDS);
    assert.equal(state.acceptsWhisper("bob"), true);
    assert.equal(state.acceptsWhisper("stranger"), false);
    assert.equal(state.acceptsWhisper("bad"), false);
    state.setWhisperMode(WHISPER_ALL);
    assert.equal(state.acceptsWhisper("stranger"), true);
    assert.equal(state.acceptsWhisper("bad"), false);
    let result = state.applyEvent({ event: "whisper", name: "bad", text: "hi" });
    assert.equal(result.kind, "ignoredWhisper");
    assert.equal(result.line, undefined);
    result = state.applyEvent({ event: "whisper", name: FRIENDS_LINE, text: "oops" });
    assert.equal(result.kind, "whisper");
    assert.equal(result.line, "[귓] [Friends]: oops");
    result = state.applyEvent({ event: "error", name: "bob", text: "is not a player" });
    assert.equal(result.kind, "error");
    assert.equal(result.line, "[귓] [Friends]: bob is not a player");
    state.setWhisperMode(WHISPER_FRIENDS);
    result = state.applyEvent({ event: "whisper", name: "stranger", text: "hi" });
    assert.equal(result.kind, "ignoredWhisper");
    result = state.applyEvent({ event: "whisper", name: "bob", text: "hi" });
    assert.equal(result.kind, "whisper");
    assert.equal(result.line, "[귓] bob: hi");
    assert.deepEqual(state.saved(), { blocked: ["bad"], whisperMode: "F" });
    const restored = new FriendsState({ self: "me", ...state.saved() });
    assert.equal(restored.whisperMode, "F");
    assert.equal(restored.isBlocked("bad"), true);
});

test("adding, removing and whispering build server lines and local refusals", () => {
    const state = new FriendsState({ self: "me", blocked: ["bad"] });
    state.applyEvent({ event: "friend", id: 1, name: "bob" });
    assert.deepEqual(state.buildAdd("  "), { ok: false, error: profileError.emptyId });
    assert.deepEqual(state.buildAdd("me"),
        { ok: false, error: "자신을 친구로 등록할 수 없습니다." });
    assert.deepEqual(state.buildAdd("bad"), { ok: false, error: profileError.blockedAdd });
    assert.deepEqual(state.buildAdd("bob"),
        { ok: false, error: "이미 친구로 등록되어 있습니다." });
    assert.deepEqual(state.buildAdd("  carol "), { ok: true, request: { op: "add", name: "carol" } });
    assert.deepEqual(state.buildRemove("  carol "),
        { ok: true, request: { op: "remove", name: "carol" } });
    assert.equal(state.buildRemove("").ok, false);
    assert.deepEqual(state.buildWhisper("", "hi"), { ok: false, error: WHISPER_USAGE });
    assert.deepEqual(state.buildWhisper("me", "hi"), { ok: false, error: profileError.self });
    assert.deepEqual(state.buildWhisper("bad", "hi"),
        { ok: false, error: profileError.blocked("bad") });
    assert.deepEqual(state.buildWhisper("bob", "   "), { ok: false, error: WHISPER_USAGE });
    const long = "가".repeat(250);
    const whisper = state.buildWhisper(" bob ", `  ${long}  `);
    assert.equal(whisper.ok, true);
    assert.equal(whisper.request.op, "whisper");
    assert.equal(whisper.request.name, "bob");
    assert.equal(Array.from(whisper.request.text).length, WHISPER_MAX);
    assert.equal(whisper.line, `to bob : ${"가".repeat(WHISPER_MAX)}`);
    assert.equal(whisper.name, "bob");
    const full = new FriendsState({ self: "me" });
    for (let at = 0; at < MAX_FRIENDS; at++)
        full.applyEvent({ event: "friend", name: `f${at}`, rating: 0 });
    assert.deepEqual(full.buildAdd("one-more"),
        { ok: false, error: "친구는 최대 200명까지 등록할 수 있습니다." });
});

test("chat commands parse whispers, modes and help", () => {
    const state = new FriendsState({ self: "me", blocked: ["bad"] });
    state.applyEvent({ event: "friend", name: "bob" });
    assert.equal(state.chatInput("   "), null);
    assert.deepEqual(state.chatInput("hello everyone"),
        { type: "chat", text: "hello everyone" });
    assert.deepEqual(state.chatInput("/unknown x"), { type: "chat", text: "/unknown x" });
    let action = state.chatInput("/w bob hello there");
    assert.equal(action.type, "whisper");
    assert.deepEqual(action.request, { op: "whisper", name: "bob", text: "hello there" });
    assert.equal(action.line, "to bob : hello there");
    assert.equal(action.name, "bob");
    action = state.chatInput("/ㅈ  bob   안녕");
    assert.equal(action.type, "whisper");
    assert.equal(action.request.text, "안녕");
    assert.deepEqual(state.chatInput("/w bob"), { type: "notice", text: WHISPER_USAGE });
    assert.deepEqual(state.chatInput("/w"), { type: "notice", text: WHISPER_USAGE });
    assert.deepEqual(state.chatInput("/w me hi"),
        { type: "notice", text: profileError.self });
    assert.deepEqual(state.chatInput("/w bad hi"),
        { type: "notice", text: profileError.blocked("bad") });
    for (const variant of ["/f", "/ㄹ"]) {
        action = state.chatInput(variant);
        assert.equal(action.type, "mode");
        assert.equal(action.mode, WHISPER_FRIENDS);
        assert.equal(state.whisperMode, WHISPER_FRIENDS);
        assert.equal(action.notice, WHISPER_NOTICES.F);
    }
    for (const variant of ["/r", "/ㄱ"]) {
        action = state.chatInput(variant);
        assert.equal(action.mode, WHISPER_NONE);
        assert.equal(state.whisperMode, WHISPER_NONE);
    }
    for (const variant of ["/a", "/ㅁ"]) {
        action = state.chatInput(variant);
        assert.equal(action.mode, WHISPER_ALL);
        assert.equal(state.whisperMode, WHISPER_ALL);
    }
    for (const variant of ["/h", "/?"]) {
        action = state.chatInput(variant);
        assert.equal(action.type, "help");
        assert.deepEqual(action.lines, CHAT_HELP);
    }
});

test("profile text helpers format records, ranks and titles", () => {
    assert.equal(resolveItemName([{ code: "A", name: "Alpha" }], "A"), "Alpha");
    assert.equal(resolveItemName([{ code: "A", name: "Alpha" }], "B", "fallback"), "fallback");
    assert.equal(resolveItemName(undefined, "A", "x"), "x");
    const titles = { items: [{ code: "T3", name: "(호칭) Dragon" }], shown: "T3" };
    assert.equal(titleText({ title: "T3" }, titles), "[Dragon]");
    assert.equal(titleText({ title: "" }, titles), "[Dragon]");
    assert.equal(titleText({ title: "" }, { items: [], shown: "" }), "[호칭없음]");
    assert.equal(titleText({ title: "T9" }, { items: [] }), "[T9]");
    assert.equal(matchRecord(10, 5), "15전 10승 5패");
    assert.equal(matchRecord(0, 0), "0전 0승 0패");
    assert.equal(matchRecord("3", "1"), "4전 3승 1패");
    assert.equal(winPercent(1, 3), "25.00 %");
    assert.equal(winPercent(0, 0), "0.00 %");
    assert.equal(singleRankText({ rank: 3 }), "3 위");
    assert.equal(singleRankText({ rank: 0 }), "--위");
    assert.equal(singleRankText(null), "--위");
});

test("a profile reply becomes every field of the four pages", () => {
    const reply = {
        member: "alice", kind: 0,
        basic: { best_grade: 5, wins: 10, losses: 5, rating: 12000, grade: 16,
                 grade_name: "초인(하)", gender: "F", age: 20, speed: 1500,
                 attack_speed: 1250, max_combo: 12, guild: "Owls" },
        profile: { member: "alice", emblem: "T20001", title: "T30001", grade: 16,
                   best_grade: 6, best_grade_name: "초인(중)", best_streak: 4,
                   single_modes: [{ mode: 0, rank: 2 }, { mode: 1, rank: 0 },
                                  { mode: 2, rank: 7 }],
                   school: { name: "Seoul", rank: 3 } },
        titles: { items: [{ code: "T30001", name: "(호칭) Dragon" }], shown: "T30001", slots: 2 },
        emblems: { items: [{ code: "T20001", name: "Star", mission: 5 }], shown: "T20001", slots: 1 },
        missions: [], mission_states: [],
    };
    const view = profileView(reply, { points: 12345 });
    assert.equal(view.member, "alice");
    assert.equal(view.title, "[Dragon]");
    assert.equal(view.ageSex, "(20세/여)");
    assert.equal(view.tp, "12,345");
    assert.equal(view.grade, 16);
    assert.equal(view.gradeName, "초인(하)");
    assert.equal(view.bestGrade, 6);
    assert.equal(view.bestGradeName, "초인(중)");
    assert.equal(view.rating, 12000);
    assert.equal(view.matchRecord, "15전 10승 5패");
    assert.equal(view.percentWin, "66.67 %");
    assert.equal(view.averageSpeed, "1.500");
    assert.equal(view.averageAttackSpeed, "1.250");
    assert.equal(view.maxCombo, "12");
    assert.equal(view.maxWin, "4연승");
    assert.deepEqual(view.rankings, { marathon: "2 위", forty: "--위", ultra: "7 위" });
    assert.equal(view.schoolName, "Seoul");
    assert.equal(view.schoolRanking, "3위");
    assert.equal(view.guild, "Owls");
    assert.equal(view.emblem, "T20001");
    assert.equal(view.titles, reply.titles);
    assert.equal(view.emblems, reply.emblems);
    assert.equal(profileView(reply).tp, "");
    const bare = profileView({ member: "bob", basic: { grade: 2, best_grade: 4 }, profile: {} });
    assert.equal(bare.title, "[호칭없음]");
    assert.equal(bare.tp, "");
    assert.equal(bare.ageSex, "(0세/--)");
    assert.equal(bare.gradeName, "평민(중)");
    assert.equal(bare.bestGrade, 4);
    assert.equal(bare.bestGradeName, "중수(하)");
    assert.equal(bare.matchRecord, "0전 0승 0패");
    assert.equal(bare.percentWin, "0.00 %");
    assert.equal(bare.averageSpeed, "0.000");
    assert.equal(bare.maxCombo, "0");
    assert.equal(bare.maxWin, "0연승");
    assert.deepEqual(bare.rankings, { marathon: "--위", forty: "--위", ultra: "--위" });
    assert.equal(bare.schoolName, "등록학교가 없습니다");
    assert.equal(bare.schoolRanking, "--위");
    assert.equal(bare.guild, "가입한 길드가 없습니다.");
    assert.equal(bare.emblem, "T20000");
    assert.equal(bare.gradeName.length > 0, true);
});

test("missions join their states and skip hidden numbers and states", () => {
    const reply = {
        missions: [
            { mission: 1, text: "First", stars: 2, benefit: { title: "T3", emblem: "T2" } },
            { mission: 16, text: "Skipped number", stars: 1, benefit: {} },
            { mission: 5, text: "Skipped state", stars: 1, benefit: {} },
            { mission: 2, text: "Second", stars: 1, benefit: {} },
            { mission: 24, text: "Skipped 24", stars: 3, benefit: {} },
        ],
        mission_states: [
            { mission: 1, state: 99, progress: "done" },
            { mission: 16, state: 99, progress: "x" },
            { mission: 5, state: 5, progress: "x" },
            { mission: 2, state: 10, progress: "3/5" },
            { mission: 24, state: 10, progress: "x" },
        ],
    };
    const entries = missionEntries(reply);
    assert.deepEqual(entries.map((mission) => mission.mission), [1, 2]);
    assert.equal(entries[0].done, true);
    assert.equal(entries[0].underway, false);
    assert.equal(entries[0].progress, "done");
    assert.equal(entries[0].state, 99);
    assert.equal(entries[1].done, false);
    assert.equal(entries[1].underway, true);
    assert.equal(entries[1].progress, "3/5");
    const all = missionView(reply, "all");
    assert.deepEqual(all.counts, { total: 2, success: 1, ing: 1 });
    assert.deepEqual(all.missions.map((mission) => mission.mission), [1, 2]);
    assert.deepEqual(missionView(reply, "success").missions.map((m) => m.mission), [1]);
    assert.deepEqual(missionView(reply, "ing").missions.map((m) => m.mission), [2]);
    assert.deepEqual(missionView(reply, "weird").missions.map((m) => m.mission), [1, 2]);
    assert.deepEqual(missionEntries({}), []);
});

test("emblems and titles keep their items, kinds, filters and defaults", () => {
    const NO = 0xFFFFFFFF;
    const reply = {
        profile: { emblem: "T20010", title: "T30010" },
        emblems: {
            items: [
                { code: "T20000", name: "Grade", mission: NO },
                { code: "T20000", name: "Grade again", mission: NO },
                { code: "T20010", name: "Star", mission: 5 },
                { code: "T20020", name: "Hat", mission: NO },
            ],
            shown: "", slots: 3,
        },
        titles: {
            items: [
                { code: "T30010", name: "Hero", mission: 5 },
                { code: "T30020", name: "Friend", mission: NO },
            ],
            shown: "", slots: 2,
        },
        missions: [{ mission: 5, text: "Win five", stars: 3 }],
    };
    const emblems = decorationView(reply, "emblem");
    assert.deepEqual(emblems.items.map((item) => [item.code, item.kind]),
        [["T20000", "deco"], ["T20010", "mission"], ["T20020", "deco"]]);
    assert.deepEqual(emblems.counts, { total: 3, mission: 1, deco: 2 });
    assert.equal(emblems.shown, "T20010");
    assert.equal(emblems.slots, 3);
    assert.deepEqual(filterDecorations(emblems, "mission").map((item) => item.code), ["T20010"]);
    assert.deepEqual(filterDecorations(emblems, "deco").map((item) => item.code),
        ["T20000", "T20020"]);
    assert.deepEqual(filterDecorations(emblems, "all").map((item) => item.code),
        ["T20000", "T20010", "T20020"]);
    const added = decorationView({ emblems: { items: [{ code: "T20010", mission: NO }] } },
        "emblem");
    assert.deepEqual(added.items.map((item) => item.code), ["T20000", "T20010"]);
    assert.equal(added.shown, "T20000");
    assert.equal(added.counts.total, 2);
    const titles = decorationView(reply, "title");
    assert.deepEqual(titles.items.map((item) => [item.code, item.kind]),
        [["T30010", "mission"], ["T30020", "deco"]]);
    assert.deepEqual(titles.counts, { total: 2, mission: 1, deco: 1 });
    assert.equal(titles.shown, "T30010");
    assert.deepEqual(decorationMission(reply.missions, emblems.items[1]),
        { mission: 5, text: "Win five", stars: 3 });
    assert.equal(decorationMission(reply.missions, emblems.items[0]), null);
    assert.equal(decorationMission(undefined, emblems.items[1]), null);
    const empty = decorationView({}, "title");
    assert.deepEqual(empty.items, []);
    assert.deepEqual(empty.counts, { total: 0, mission: 0, deco: 0 });
    assert.equal(empty.shown, "");
    assert.equal(singleRecord(reply, 0), null);
    assert.deepEqual(singleRecord({ single_modes: [{ mode: 2, rank: 9 }] }, 2),
        { mode: 2, rank: 9 });
    assert.equal(singleRecord({ single_modes: [{ mode: 2, rank: 9 }] }, 0), null);
});
