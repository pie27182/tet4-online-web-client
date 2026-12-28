// From the sign-in to a channel's lobby.

import { decode, loadMessages, pack, unpack } from "./codec.js";
import { Lobby } from "./lobby.js";
import { Connection, ask } from "./net.js";
import { Room } from "./room.js";
import { loadPack } from "./screen.js";
import { startSound } from "./sound.js";

const [ACCOUNTS, DIRECTORY] = [10455, 15000];       // ports
const NO_NICKNAME = 20005;
const ERRORS = {                                    // of the account service
    "wrong name or password": "아이디 또는 비밀번호가 맞지 않습니다.",
    "name taken": "이미 사용 중인 아이디입니다.",
    "too many attempts, wait a minute": "시도가 너무 많습니다. 1분 후에 다시 시도해 주세요.",
};

const game = document.querySelector("#game"), form = document.querySelector("form");
const files = Promise.all([loadPack("lobby"), loadMessages("messages.txt")]);   // meanwhile

form.onsubmit = async (event) => {
    event.preventDefault();
    const op = event.submitter?.value ?? "login";
    if (op === "register" && !form.dataset.registering) {
        form.dataset.registering = true;            // it shows one more question
        return;
    }
    const { name, password, gender } = Object.fromEntries(new FormData(form));
    tell("");
    try {
        const request = JSON.stringify({ op, name, password, ...op === "register" && { gender } });
        const answer = await ask(ACCOUNTS, new TextEncoder().encode(`${request}\n`));
        const { ok, ticket, error } = JSON.parse(decode(answer));
        if (!ok) return tell(ERRORS[error] ?? error);
        await play(name, ticket);
    } catch (error) {
        console.error(error);
        tell("서버에 연결할 수 없습니다.");
    }
};

function tell(text) {
    form.querySelector("output").textContent = text;
}

async function play(account, ticket) {
    tell("불러오는 중...");
    startSound();
    const [pack] = await files, roomPack = loadPack("room");
    const lobby = new Lobby(pack, async (entrance) => {
        const room = lobby.room = new Room(await roomPack, lobby, () => {
            lobby.room = null;
            lobby.screen.element.hidden = false;
        });
        await room.enter(entrance);
        lobby.screen.element.hidden = true;
        game.append(room.screen.element);
    });
    game.append(lobby.screen.element);
    form.hidden = true;
    const leave = (event) => event.preventDefault();
    addEventListener("beforeunload", leave);        // Ctrl turns pieces, and W closes tabs
    lobby.leave = () => {
        removeEventListener("beforeunload", leave);
        location.reload();
    };
    if (!await enterChannel(lobby, account, ticket)) lobby.leave();
}

/** Logs in at a channel, with a nickname that is new or known, and goes into its lobby. */
async function enterChannel(lobby, account, ticket) {
    const { name, port } = choose(await channels());
    const channel = new Connection(port, {}, () => {
        lobby.dialogs.say("서버와의 연결이 끊어졌습니다.").then(lobby.leave);
    });
    await channel.ready;
    const { login_result } = await channel.ask("AuthToS", {
        key: { member: account, game_id: "TET4" }, ticket, method: "TicketAuthByMemberId",
    }, "AuthToC");
    if (login_result) return false;
    const known = await channel.ask("Channel_GetUserIdByMemberIdToS", { member: account },
                                    "Channel_GetUserIdToC");
    const member = known.login_result === NO_NICKNAME ? await lobby.dialogs.nickname(channel)
        : known.member;
    lobby.channelName = name;
    lobby.screen.text("ch_Channel_Name", name);
    return member && lobby.enter(channel, member);
}

async function channels() {
    const answer = await ask(DIRECTORY, pack("CDS_ReqSelect", { transaction: 1, table: "COMMON" }));
    const [[, { rows }]] = unpack(answer.subarray(4));
    return rows.map(([, , , , port, name, most, , players]) => (
        { name, port: Number(port), full: players / most }));
}

/** As the original does: one of the three fullest between 10% and 75%, by chance, the more free
 *  places the likelier; or else of the three fullest below 10%. */
function choose(channels) {
    const busy = channels.filter(({ full }) => full >= 0.1 && full < 0.75);
    const calm = channels.filter(({ full }) => full < 0.1);
    const three = [busy, calm, channels].find((some) => some.length)
        .toSorted((one, other) => other.full - one.full).slice(0, 3);
    let chance = Math.random() * three.reduce((sum, { full }) => sum + 1 - full, 0);
    return three.find(({ full }) => (chance -= 1 - full) < 0) ?? three[0];
}

/** The screen keeps its size where there is room for it, and fills the monitor in full screen. */
function fit() {
    const scale = Math.min(innerWidth / 1024, innerHeight / 768);
    game.style.zoom = document.fullscreenElement ? scale : Math.min(scale, 1);
}
addEventListener("resize", fit);
fit();
