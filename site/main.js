// From the sign-in to a channel's lobby.

import { encode, loadMessages, pack, unpack } from "./codec.js";
import { Lobby } from "./lobby.js";
import { Connection, ask } from "./net.js";
import { Room } from "./room.js";
import { loadPack } from "./screen.js";
import { startSound } from "./sound.js";

const [ACCOUNTS, DIRECTORY] = [10455, 15000];       // ports
const NO_NICKNAME = 20005;
const ERRORS = {
    "wrong name or password": "Incorrect account name or password.",
    "name taken": "That account name is taken.",
    "too many attempts, wait a minute": "Too many attempts. Try again in a minute.",
};

const game = document.querySelector("#game"), form = document.querySelector("#account");
const submit = form.querySelector("button"), change = form.querySelector("[type=button]");
const tell = (text) => form.querySelector("output").textContent = text;

change.onclick = () => {
    const register = submit.value === "login";
    submit.value = register ? "register" : "login";
    form.querySelector("h1").textContent = register ? "Create an account" : "Sign in";
    submit.textContent = register ? "Create account" : "Sign in";
    change.textContent = register ? "Back to sign in" : "Create an account";
    form.querySelector("div").hidden = !register;
    form.elements.password.autocomplete = register ? "new-password" : "current-password";
    tell(register ? "Use at least 8 characters for the password." : "");
    form.elements.name.focus();
};

form.onsubmit = async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    if (!form.elements.name.validity.valid) {
        form.elements.name.focus();
        return tell("Use 3–12 lowercase letters, digits or underscores for your account name.");
    }
    if (!form.elements.password.validity.valid) {
        form.elements.password.focus();
        return tell("Use 8–128 characters for your password.");
    }
    submit.disabled = change.disabled = true;
    const { name, password, gender } = Object.fromEntries(new FormData(form)), op = submit.value;
    tell("Connecting…");
    try {
        const request = { op, name, password };
        if (op === "register") request.gender = gender;
        const answer = await ask(ACCOUNTS, new TextEncoder().encode(JSON.stringify(request) + "\n"));
        const { ok, ticket, error } = JSON.parse(new TextDecoder().decode(answer));
        if (!ok) return tell(ERRORS[error] ?? "Could not sign in. Please try again.");
        form.elements.password.value = "";
        tell("Loading game files…");
        const [pack] = await Promise.all([loadPack("lobby"), loadMessages("messages.txt")]);
        await play(name, ticket, pack);
    } catch (error) {
        console.error(error);
        tell("Could not load the game. Check the server and game files.");
    } finally {
        submit.disabled = change.disabled = false;
    }
};

/** Only for an account that has no nickname yet. */
function nickname(channel) {
    const dialog = document.querySelector("#nickname"), input = dialog.elements.nickname;
    const output = dialog.querySelector("output"), enter = dialog.querySelector("button");
    form.hidden = true;
    dialog.hidden = false;
    input.focus();
    dialog.querySelector("[type=button]").onclick = () => location.reload();
    return new Promise((resolve, reject) => {
        dialog.onsubmit = async (event) => {
            event.preventDefault();
            const member = input.value.trim(), length = encode(member).length;
            if (!/^[a-zA-Z0-9가-힣]+$/.test(member) || length < 4 || length > 12) {
                output.textContent = "Check your nickname and its length.";
                return;
            }
            enter.disabled = true;
            let reply;
            try {
                reply = await channel.ask("Channel_MakeUserIdToS", { member }, "Channel_MakeUserIdToC");
            } catch (error) {
                return reject(error);
            }
            enter.disabled = false;
            if (reply.result) output.textContent = "That nickname is unavailable.";
            else {
                dialog.hidden = true;
                resolve(member);
            }
        };
    });
}

async function play(account, ticket, pack) {
    const { name, port } = choose(await channels());
    const channel = new Connection(port, {}, () => {
        if (!game.hidden) lobby.dialogs.say("Connection lost. Please sign in again.").then(lobby.leave);
        else if (form.hidden) location.reload();
    });
    await channel.ready;
    const { login_result } = await channel.ask("AuthToS", {
        key: { member: account, game_id: "TET4" }, ticket, method: "TicketAuthByMemberId",
    }, "AuthToC");
    if (login_result) {
        channel.close();
        return tell("Sign-in failed. Please try again.");
    }
    const known = await channel.ask("Channel_GetUserIdByMemberIdToS", { member: account },
                                    "Channel_GetUserIdToC");
    const member = known.login_result === NO_NICKNAME ? await nickname(channel) : known.member;
    startSound();
    const roomPack = loadPack("room");
    const lobby = new Lobby(pack, async (entrance) => {
        const room = lobby.room = new Room(await roomPack, lobby, () => {
            lobby.room = null;
            lobby.screen.element.hidden = false;
        });
        if (!await room.enter(entrance)) return;
        lobby.screen.element.hidden = true;
        game.append(room.screen.element);
    });
    game.append(lobby.screen.element);
    document.querySelector("#entry").hidden = true;
    game.hidden = false;
    form.hidden = true;
    const leave = (event) => event.preventDefault();
    addEventListener("beforeunload", leave);        // Ctrl turns pieces, and W closes tabs
    lobby.leave = () => {
        removeEventListener("beforeunload", leave);
        location.reload();
    };
    lobby.channelName = name;
    lobby.screen.text("ch_Channel_Name", name);
    if (!await lobby.enter(channel, member)) lobby.leave();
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
        .sort((one, other) => other.full - one.full).slice(0, 3);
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
