import { t } from "./language.js";

// The tips beside the field; painting has its own, not written yet. The original has them as pictures; here they are text.
// *blue*, _pink_, ^white and larger^.

const TIPS = [
    "*테트리미노*는\n시계방향 (↑키), 또는\n반시계 방향 (ctrl키) 으로\n회전할 수 있습니다.",
    "*홀드키*(Shift키) 를 눌러\n테트리미노를 저장했다가\n필요한 순간에 사용할 수 있습니다.",
    "*고스트옵션*(G키) 을 사용하면\n테트리미노가 낙하할 지점을\n미리 알 수 있습니다.",
    "*10줄 단위*로 라인을\n클리어할 때마다 게임속도가\n*1레벨씩* 상승합니다.",
    "아이템전, 노템전 각각\n*50여개의 맵*을 지원합니다.",
    "*T-spin* 기술을 성공시키면\n더 높은 점수를 획득할 수\n있습니다.",
    "연속해서 *테트리스*를 하거나\n또는 *T-스핀*을 하면\n^백투백^ 보너스를 받아\n추가 공격이 이뤄집니다.",
    "*아이템*을 사용하려면\n해당 플레이어의 *고유번호*를\n눌러 주세요.",
    "*아이템*은\n제일 앞에 있는 것부터\n차례대로 사용할 수 있습니다.",
    "*아이템*은 ~ 키를 누를때마다\n_공격형_과 *수비형*에 따라\n자동으로 적절하게 사용됩니다.",
    "옵션에서 테트리미노의\n*회전방향*을\n설정할 수 있습니다.",
];
// The second part of the original's tip picture (tip_text.hsv): its pages for Single Mode.
const SINGLE_TIPS = [
    "*테트리미노*는\n시계방향 (↑키), 또는\n반시계 방향 (ctrl키) 으로\n회전할 수 있습니다.",
    "*홀드키*(Shift키) 를 눌러\n테트리미노를 저장했다가\n필요한 순간에 사용할 수 있습니다.",
    "*고스트옵션*(G키) 을 사용하면\n테트리미노가 낙하할 지점을\n미리 알 수 있습니다.",
    "*마라톤 모드*에서는\n*10개*의 라인을 클리어할 때마다\n게임속도가 레벨업 됩니다.",
    "*울트라 모드*는 2분 동안\n최대한 많은 점수를 내야\n하는 게임 모드입니다.",
    "*울트라 모드*에서는\n게임 속도가 *1레벨*로\n고정 되어 있습니다.",
    "*40라인 모드*는\n최대한 빠른 시간 내에 40라인을\n없애는 게임 모드입니다.",
    "*40라인 모드*에서는\n게임시작 전에 게임 속도를\n선택할 수 있으며,\n게임 도중 변화하지 않습니다.",
    "*T-스핀* 기술을\n성공 시키면 더 높은 점수를\n획득 할 수 있습니다.",
    "*테트리스 또는 T-스핀*을\n연속으로 하면 50%의\n추가 점수를 획득할 수 있습니다.",
    "옵션에서 테트리미노의\n*회전방향*을\n설정할 수 있습니다.",
];
const NEXT = 3300, AFTER_CLICK = 5000;      // milliseconds, from the client (0x40e5f0)
const MARKS = { "*": "blue", "_": "pink", "^": "large" };

export class Tips {
    /** `alone`: the pages of Single Mode (tip_text.hsv, part 1). */
    constructor(screen, alone) {
        this.screen = screen;
        this.tips = alone ? SINGLE_TIPS : TIPS;
        this.element = screen.get("hsv_tip");
        this.element.classList.add("tips");
        this.element.hidden = false;
        screen.click("tip_arrow_left", () => this.show(this.shown - 1, AFTER_CLICK));
        screen.click("tip_arrow_right", () => this.show(this.shown + 1, AFTER_CLICK));
        this.show(Math.floor(Math.random() * this.tips.length));
    }

    show(number, time = NEXT) {
        const { length } = this.tips;
        this.shown = (number + length) % length;
        this.element.replaceChildren(...t(this.tips[this.shown]).split(/([*_^][^*_^]+[*_^])/).map((text) => {
            const span = document.createElement("span");
            span.className = MARKS[text[0]] ?? "";
            span.textContent = MARKS[text[0]] ? text.slice(1, -1) : text;
            return span;
        }));
        this.screen.text("tippage", `${this.shown + 1}/${length}`);
        this.stop();
        this.timer = setTimeout(() => {
            if (getSelection().isCollapsed) this.show(this.shown + 1);
            else this.show(this.shown);     // someone is copying it
        }, time);
    }

    stop() {
        clearTimeout(this.timer);
    }
}
