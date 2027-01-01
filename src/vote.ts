// The vote on sending a player away: the host asks, everyone else answers within ten seconds, and
// the player has to go when all agree (0x4bfcd0, 0x4bff40). The server only passes the words on.

import { format } from "./language.ts";

const TIME = 10_000, STEP = 100, GAUGE = 203;       // CForceBanish, CForceBanishResponse
const MOST_VOTES = 3, FONT = 5;
const ASK = "Room_OrderTypeRequestBanishMemberTetris", ANSWER = "Room_OrderTypeResponseBanishMemberTetris";
const [HOST, VOTER] = ["ch_forcebanish_request", "ch_forcebanish_response"];

export class Vote {
    [key: string]: any;
    constructor(room) {
        this.room = room;
        this.failed = new Map();            // how often each player was to go, and stayed
        this.agreed = new Set();
        this.open = null;                   // the window that is open
    }

    tell(text, ...values) {
        this.room.tell(format(text, ...values), FONT);
    }

    /** The host's button. With a room item there is no vote, nor between two players. */
    start(target) {
        const { room } = this, { day, pcRoom, name } = room.lobby;
        if (!room.idle) return this.tell("게임중에는 강퇴를 하실 수 없습니다.");
        this.target = target;
        this.needed = room.members.filter(Boolean).length - 2;
        if (pcRoom || day?.super) return this.banish();
        if (this.failed.get(target) >= MOST_VOTES) {
            return this.tell("동일 인물에게 한번에 3회 이상 추방하기 기능을 사용할 수 없습니다.");
        }
        if (this.needed < 1) return this.banish();
        this.agreed.clear();
        this.asker = name;
        room.channel.send(ASK, { member: name, target, _2: TIME / 1000 });
        this.show(HOST, { cancel: () => this.fail() }, () => this.fail());
    }

    /** Somebody's vote begins, or is over when there is no time for it. */
    asked({ member, target, _2: time }) {
        const { name } = this.room.lobby;
        if (member === name || target === name) return;
        if (!time) {
            if (this.open === VOTER) this.tell("%s님의 추방이 취소되었습니다", target);
            return this.close();
        }
        Object.assign(this, { asker: member, target });
        this.show(VOTER, { yes: () => this.answer(1), no: () => this.answer(0) }, () => this.close());
    }

    answer(yes) {
        this.close();
        this.room.channel.send(ANSWER,
            { _0: this.asker, _1: this.target, _2: this.room.lobby.name, _3: yes });
        this.tell(yes ? "%s님의 추방에 찬성하셨습니다." : "%s님의 추방에 반대하셨습니다.", this.target);
    }

    answered({ _1: target, _2: voter, _3: yes }) {
        const counting = this.open === HOST && target === this.target;
        if (!yes || !this.room.members.some((member) => member?.member === target)) {
            if (counting) this.fail();
            return this.tell("%s님의 추방이 기각되었습니다.", target);
        }
        if (counting && this.agreed.add(voter).size >= this.needed) this.banish();
    }

    banish() {
        this.close();
        this.failed.clear();
        this.room.channel.send("Room_ReqBanishMemberToS", { member: this.target });
    }

    fail() {
        this.close();
        this.failed.set(this.target, (this.failed.get(this.target) ?? 0) + 1);
        this.room.channel.send(ASK, { member: this.asker, target: this.target, _2: 0 });
    }

    show(group, buttons, timeout) {
        this.close();
        const { screen, social } = this.room.lobby;
        this.open = group;
        screen.text(`${group}_id`, this.target);
        for (const [name, action] of Object.entries(buttons)) screen.click(`${group}_${name}`, action);
        let left = TIME;
        const draw = () => screen.get(`${group}_prog`).style.width = `${GAUGE * left / TIME}px`;
        draw();
        social.openModal(group);
        this.timer = setInterval(() => {
            if (!left) return timeout();
            left -= STEP;
            draw();
        }, STEP);
    }

    close() {
        clearInterval(this.timer);
        if (this.open) this.room.lobby.social.closeModal(this.open);
        this.open = null;
    }
}
