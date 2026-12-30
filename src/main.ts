// From the sign-in to a channel's lobby.

import { loadBlocks } from "./blocks.ts";
import { loadMessages, pack, unpack } from "./codec.ts";
import { loadLetters } from "./language.ts";
import { Lobby } from "./lobby.ts";
import { Connection, ask } from "./net.ts";
import { loadPack } from "./screen.ts";
import { openSettings } from "./settings-window.ts";
import { setVolumes, startSound } from "./sound.ts";

const [ACCOUNTS, DIRECTORY] = [10455, 15000];       // ports
const NO_NICKNAME = 20005;                          // a login_result
const ERRORS = {
    "wrong name or password": "Incorrect account name or password.",
    "name taken": "That account name is taken.",
    "too many attempts, wait a minute": "Too many attempts. Try again in a minute.",
};

const game = document.querySelector("#game") as HTMLElement, account = document.forms.namedItem("account") as HTMLFormElement, nickname = document.forms.namedItem("nickname") as HTMLFormElement;
const tell = (form, text) => form.querySelector("output").textContent = text;

// The entry page and the settings window stay in English; the game itself
// keeps the language chosen in settings (Korean like the desktop by default).
document.documentElement.lang = "en";
document.title = "Tetris";
for (const button of document.querySelectorAll<HTMLButtonElement>("#entry .entry-settings")) {
    button.onclick = () => openSettings(() => setVolumes());
}

const files = Promise.all([loadPack("lobby"), loadMessages("/messages.txt"), loadLetters(), loadBlocks()]);  // while one types
files.catch(() => {});                              // the sign-in tells of it

for (const link of account.querySelectorAll<HTMLAnchorElement>(".entry-switch a")) {
    link.onclick = (event) => {
        event.preventDefault();
        const { dataset, elements } = account, login = dataset.op !== "login";
        dataset.op = login ? "login" : "register";
        elements.password.autocomplete = login ? "current-password" : "new-password";
        tell(account, "");
    };
}

account.onsubmit = async (event) => {
    event.preventDefault();
    const { op } = account.dataset, { gender, ...own } = Object.fromEntries(new FormData(account));
    const request = op === "login" ? { op, ...own } : { op, ...own, gender };
    account.inert = true;
    tell(account, "Connecting…");
    try {
        const answer = await ask(ACCOUNTS, JSON.stringify(request) + "\n") as Uint8Array;
        const { ok, ticket, error } = JSON.parse(new TextDecoder().decode(answer));
        if (!ok) return tell(account, ERRORS[error] ?? "Could not sign in. Please try again.");
        tell(account, "Loading the game…");
        const [pack] = await files;
        await enter(own.name, ticket, pack);
    } catch (error) {
        console.error(error);
        tell(account, "Could not load the game. Check the server and its game files.");
    } finally {
        account.inert = false;
    }
};

/** Only an account that has no nickname yet is asked for one. */
function chooseNickname(channel) {
    account.hidden = true;
    nickname.hidden = false;
    nickname.elements.member.focus();
    nickname.querySelector("[type=button]").onclick = () => location.reload();
    return new Promise((resolve) => nickname.onsubmit = async (event) => {
        event.preventDefault();
        const member = nickname.elements.member.value.trim();
        const { result } = await channel.ask("Channel_MakeUserIdToS", { member }, "Channel_MakeUserIdToC");
        if (!result) return resolve(member);
        tell(nickname, "That nickname is taken, or not of the right length.");
    });
}

async function enter(name, ticket, pack) {
    let current = null;
    const stay = (event) => event.preventDefault();
    addEventListener("beforeunload", stay);         // Ctrl turns pieces, and W closes tabs
    const leave = () => {
        removeEventListener("beforeunload", stay);
        location.reload();
    };
    const open = async (selected, first) => {
        let lobby;
        const channel = new Connection(selected.port, {},
            () => lobby ? lobby.lost() : location.reload());
        const { login_result } = await channel.ask("AuthToS", {
            key: { member: name, game_id: "TET4" }, ticket, method: "TicketAuthByMemberId",
        }, "AuthToC");
        if (login_result) throw new Error(`login_result ${login_result}`);
        const known: any = await channel.ask("Channel_GetUserIdByMemberIdToS", { member: name },
                                        "Channel_GetUserIdToC");
        const nickname = known.login_result === NO_NICKNAME
            ? await chooseNickname(channel) : known.member;
        lobby = new Lobby(pack, channel, selected.name, leave, {
            account: name, ticket, port: selected.port, subId: selected.sub,
            switchChannel: async (other, then = null) => {
                const old = current;
                old?.close();
                old?.screen.element.remove();
                current = null;
                try {
                    current = await open(other, false);
                    if (!current) leave();
                    else {
                        game.append(current.screen.element);
                        current.screen.element.hidden = false;
                        if (then) await then(current);
                    }
                } catch (error) {
                    console.error(error);
                    leave();
                }
            },
        });
        if (first) {
            game.append(lobby.screen.element);
            document.querySelector("#entry").hidden = true;
            game.hidden = false;
            startSound();
        }
        if (!await lobby.enter(nickname)) {
            if (first) leave();
            else lobby.close();
            return null;
        }
        return lobby;
    };
    const selected = choose(await channels());
    current = await open(selected, true);
    if (!current) leave();
}

async function channels() {
    const answer: any = await ask(DIRECTORY, pack("CDS_ReqSelect", { transaction: 1, table: "COMMON" }));
    const [[, { rows }]] = unpack(answer.subarray(4));
    return rows.map(([, sub, id, , port, name, most, , players]) => (
        { name, sub, id, port: Number(port), full: players / most }));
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

/** The screen keeps its size where there is room for it, and fills the monitor in full screen.
 *  visualViewport follows the collapsing address bar on phones so the board stays fitted. */
function fit() {
    const width = window.visualViewport?.width ?? innerWidth;
    const height = window.visualViewport?.height ?? innerHeight;
    const scale = Math.min(width / 1024, height / 768);
    game.style.zoom = String(document.fullscreenElement ? scale : Math.min(scale, 1));
}
addEventListener("resize", fit);
addEventListener("orientationchange", fit);
window.visualViewport?.addEventListener("resize", fit);
window.visualViewport?.addEventListener("scroll", fit);
fit();
