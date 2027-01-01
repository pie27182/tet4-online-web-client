// The shop and My Items: goods, buying, gifts, emblems, titles and clubs.

import { Screen } from "./screen.ts";
import { lobbyClick } from "./sound.ts";
import { SHOP_DESCRIPTIONS } from "./english.ts";
import { t } from "./language.ts";
import { options } from "./options.ts";
import {
    ITEMS_PER_PAGE, SHOP_TABS, MYITEM_TABS, PRODUCT_RADIOS, NO_MISSION, GRADE_EMBLEM,
    FAILED, MARKED, PLAIN, SMALL, HAMMER, EXCEPTION_ITEM_MESSAGE, CLUB_GROUPS, USING_ROWS, GIFT_ROWS, HAMMER_GROUP,
    parseProductCode, periodText, productPeriodName, formatPrice, formatNumber,
    boardGroups, listPage, findGroup, parseMarkup, itemStatus, activeItems, exceptionGifts,
    giftsView, giftView, giftUseFields, giftQuestion, isExceptionGift, itemName, itemIcon, cleanDecorationName,
    missionProducts, missionRows, missionCounts,
    clampQuantity, purchaseSummary, buyRequestFields, localRefusal, buyResultView,
    buyInfoLayout, membershipView, paymentPage, decorationItems, wearFields,
    canWearDecoration, canDeleteDecoration, deleteMessageName,
    inventoryPoints, inventoryNow, nicknameChangeAvailable, hammerCount, prizeName, formatDateMs,
} from "./shop-logic.ts";
import { GRADES } from "./grades.ts";
import { gradeForRating } from "./social-logic.ts";

/** What a product is called, such as "넥스트(3일)" (0x52a1c0). */
export function productName(group, product, metadata) {
    return group.products.length > 1
        ? `${t(group.name)}(${t(productPeriodName(product, metadata))})` : t(group.name);
}

const PURCHASE_PANELS = [
    "ts_buyinfo_panel", "ts_payprice_panel", "ts_payresult_panel", "ts_sendgift_panel",
    "ts_sendresult_panel", "ts_autopayinfo_panel", "ts_autopayprice_panel",
    "ts_autopayresult_panel",
];
const CLUB_PANELS = [
    "withdraw_reserve_panel", "withdraw_reserveresult_panel", "withdraw_cancel_panel",
    "withdraw_cancelresult_panel",
];
/** A window in the middle of the screen. */
const WINDOW = { left: "345px", top: "178px", width: "335px", height: "411px" };
const SHOP_ROW_COLS = 5;
const OVER_PURCHASE: [number, number] = [673, 367];     // the middle of the purchase window
const NOT_IN_ITEMS = /^PF0HT1001[6-9]/;
const NO_RECEIVER = `${MARKED}테트리스 닉네임${PLAIN}을 입력해 주세요.`;
const WRONG_RECEIVER = `${MARKED}잘못된 닉네임${PLAIN}입니다.\n다시 확인하고 입력해 주세요.`;
const UNCHECKED_RECEIVER = `${MARKED}[닉네임 확인]${PLAIN} 버튼을 클릭하시어\n입력하신 닉네임을 확인해 주세요.`;
const GIFT_FRIENDS = 6;                 // rows of the friends to give something to
const SUPERMAN = 16;                    // the grade that a rating item is of no use to
const SHOP_ROW_SIZE = [118, 157];
const MY_ROW_HEIGHT = 50;
const [TOOLTIP_WAIT, TOOLTIP_TIME, TOOLTIP_OFFSET] = [700, 7000, 15];  // CTooltipTimer::Logic

export class Shop {
    [key: string]: any;
    constructor(pack, lobby) {
        this.pack = pack;
        this.lobby = lobby;
        this.channel = lobby.channel;
        this.meta = pack.goods ?? { groups: {}, products: {}, items: {} };
        this.lobby.shopMeta = this.meta;
        this.state = {
            open: false, mode: "shop", tab: 0, page: 0, selected: null,
            myTab: 0, payPage: 0, scroll: { using: 0, gift: 0 },
            group: null, product: null, productIndex: 0, quantity: 1, gift: false,
            canResponse: null, receiver: null, checkMember: "",
            purchasePanel: null, waiting: false, usingGift: null, clubAction: null,
            resultKind: "item",
        };
        this.screen = new Screen(pack, pack.screens.shop);
        this.screen.element.classList.add("shop-overlay");
        this.screen.element.hidden = true;
        lobby.screen.element.append(this.screen.element);

        for (const name of ["ts_shop_banner", "ts_myitem_banner"]) {
            const poster = this.screen.get(name);
            poster.style.setProperty("--pack-poster", poster.style.backgroundImage || "none");
            poster.style.removeProperty("background-image");
            poster.style.pointerEvents = "auto";
            poster.onclick = () => this.buyPopup("PM0HT10001");
        }

        this.purchase = new Screen(pack, pack.screens.purchase);
        this.purchase.element.classList.add("shop-purchase");
        this.purchase.element.hidden = true;
        this.screen.items.ts_shop_itembuy_panel.element.append(this.purchase.element);

        // The same window can open over any other screen, with a frame (CItemBuyDlg, 0x559b20).
        this.popup = new Screen(pack, [
            { name: "back", type: "Tile", at: [0, 0], size: [345, 421], picture: "tet4/shop/dialog/popup_itembuy_bg.png" },
            { name: "close", type: "Button", at: [312, 13], size: [19, 19],
              picture: "tet4/shop/dialog/popup_btn_close.png" },
        ]);
        this.popup.element.classList.add("modal");
        Object.assign(this.popup.element.style, { left: "339px", top: "173px", zIndex: "4600" });
        this.popup.element.hidden = true;
        this.popup.click("close", () => this.hidePurchase());

        this.club = new Screen(pack, pack.screens.club);
        this.club.element.classList.add("club-panel");
        this.club.element.hidden = true;
        this.screen.element.append(this.club.element);

        this.timer = null;
        this.setupOrder();
        this.setupLists();
        this.setupPurchase();
        this.setupClub();
        this.setupButtons();
        this.refreshHeader();
    }

    // ---- What the server sent

    get goods() {
        return this.lobby.shopData ?? { boards: [], groups: [], products: [], missions: [] };
    }

    get catalog() {
        const goods = this.goods;
        const done = missionRows(this.lobby.missions, this.lobby.missionStates)
            .filter((row) => row.done).map((row) => row.mission);
        const { byItem, byCode } = missionProducts(goods);
        return { ...this.meta, missionDone: done, missionByItem: byItem, missionByCode: byCode };
    }

    get inventory() {
        return this.lobby.inventoryData ?? {
            items: { items: [] }, emblems: { items: [], shown: GRADE_EMBLEM, slots: 4 },
            titles: { items: [], shown: "", slots: 4 }, gifts: { items: [] },
            membership: { payments: [] }, points: [],
        };
    }

    get points() {
        return Number(this.lobby.points ?? inventoryPoints(this.inventory, "TP")) || 0;
    }

    get hancoin() {
        return Number(this.lobby.hancoin ?? inventoryPoints(this.inventory, "HANCOIN")) || 0;
    }

    get now() {
        return inventoryNow(this.inventory) + performance.now() - (this.lobby.inventoryTime ?? 0);
    }

    get ownMember() {
        return this.lobby.members.get(this.lobby.name) ?? { member: this.lobby.name };
    }

    get missionDone() {
        return new Set(this.catalog.missionDone.map(Number));
    }

    // ---- Building the screen once

    setupOrder() {
        const { screen, purchase } = this;
        const reparent = (which, name, ancestor) => {
            const item = which.items[name], parent = which.items[ancestor];
            if (!item || !parent) return;
            parent.element.append(item.element);
            item.element.style.left = `${item.at[0] - parent.at[0]}px`;
            item.element.style.top = `${item.at[1] - parent.at[1]}px`;
        };
        // Tabs are written inside one another in the XML: put them beside each other.
        for (const name of SHOP_TABS.slice(1).concat("ts_shop_tabbtn_sponsor")) {
            reparent(screen, name, "tetshop_itemshop_panel");
        }
        for (const name of MYITEM_TABS.slice(1)) {
            reparent(screen, name, "tetshop_myitem_panel");
        }
        for (const name of PRODUCT_RADIOS.slice(1)) {
            reparent(purchase, name, "ts_buyinfo_panel_item");
        }
        for (const prefix of ["ts_buyinfo_txt_productname_", "ts_buyinfo_txt_productprice_"]) {
            for (const suffix of ["1", "2"]) reparent(purchase, prefix + suffix, "ts_buyinfo_panel_item");
        }
        for (const name of PURCHASE_PANELS) if (name in purchase.items) purchase.show(name, false);
        for (const name of [
            "ts_buyinfo_selectcoupon_panel", "ts_sendgift_selectfriend_panel",
            "ts_autopayinfo_rewardhelp_panel", "ts_autopayinfo_rewarddetail_panel",
            "ts_autopayinfo_selectcoupon_panel", "ts_autopayprice_rewardhelp_panel",
        ]) if (name in purchase.items) purchase.show(name, false);
        if ("ts_shop_tabbtn_sponsor" in screen.items) screen.show("ts_shop_tabbtn_sponsor", false);
        screen.show("ts_shop_tooltip_panel", false);
        for (const name of ["ts_myitem_tabbtn_coupon", "ts_myitem_coupon_board", "ts_myitem_coupon"]) {
            screen.show(name, false);           // as in the desktop client, there are no coupons
        }
        this.club.get("back_ground").hidden = true;
        for (const name of CLUB_PANELS) this.club.show(name, false);
        Object.assign(this.club.element.style, { ...WINDOW, zIndex: "900" });
        Object.assign(this.screen.element.style, {
            left: "0px", top: "0px", width: "1024px", height: "768px", zIndex: "500",
        });
        Object.assign(purchase.element.style, {
            left: "0px", top: "0px", width: "335px", height: "411px",
        });
    }

    setupLists() {
        const { screen } = this;
        for (const name of [
            "ts_shop_itemelem_panel", "usingitem_itemelem_panel",
            "gift_itemelem_panel",
        ]) if (name in screen.items) screen.get(name).hidden = true;
        this.shopRows = [];
        for (let index = 0; index < ITEMS_PER_PAGE; index++) {
            const row = screen.copy(["ts_shop_itemelem_panel"]);
            row.element.hidden = true;
            Object.assign(row.element.style, {
                left: `${(index % SHOP_ROW_COLS) * SHOP_ROW_SIZE[0]}px`,
                top: `${Math.floor(index / SHOP_ROW_COLS) * SHOP_ROW_SIZE[1]}px`,
                width: `${SHOP_ROW_SIZE[0]}px`, height: `${SHOP_ROW_SIZE[1]}px`, cursor: "pointer",
            });
            const action = row.action = document.createElement("button");
            action.type = "button";
            action.className = "shop-item-action";
            row.element.prepend(action);
            row.show("ts_shop_itemelem_over", false);
            row.show("ts_shop_itemelem_select", false);
            row.show("ts_shop_itemelem_missionicon", false);
            const trackPointer = ({ clientX, clientY }) => this.tooltipPointer = [clientX, clientY];
            row.element.onpointermove = trackPointer;
            row.element.onpointerenter = (event) => {
                if (event.pointerType === "touch" || !row.group) return;
                trackPointer(event);
                row.show("ts_shop_itemelem_over", true);
                this.tooltipTimer = setTimeout(() => this.showTooltip(row.group), TOOLTIP_WAIT);
            };
            row.element.onpointerleave = () => {
                row.show("ts_shop_itemelem_over", false);
                this.hideTooltip();
            };
            row.element.onclick = () => { if (row.group) { lobbyClick(); this.pickGroup(row.group.code); } };
            screen.items.ts_shop_itemlist_panel.element.append(row.element);
            this.shopRows.push(row);
        }
        const view = (host, height) => {
            const panel = screen.get(host);
            Object.assign(panel.style, { width: "561px", height: `${height}px`, overflow: "hidden" });
            const outer = document.createElement("div");
            Object.assign(outer.style, { left: "0px", top: "0px", width: "561px",
                                         height: `${height}px`, overflow: "hidden" });
            const inner = document.createElement("div");
            Object.assign(inner.style, { left: "0px", top: "0px", width: "561px" });
            outer.append(inner);
            panel.append(outer);
            return { outer, inner };
        };
        this.myViews = {
            using: view("usingitem_list_panel", USING_ROWS * MY_ROW_HEIGHT),
            gift: view("gift_list_panel", GIFT_ROWS * MY_ROW_HEIGHT),
        };
        const bar = screen.items.ts_myitem_list_scroll.bar;
        bar.wheel(this.myViews.using.outer);
        bar.wheel(this.myViews.gift.outer);
    }

    setupGiftFriends() {
        const { purchase } = this, item = "ts_sendgift_friendelem_panel";
        purchase.show(item, false);
        const host = purchase.get("ts_sendgift_friendslist_panel");
        const bar = purchase.items.ts_sendgift_friendslist_scroll.bar;
        this.giftFriends = Array.from({ length: GIFT_FRIENDS }, (_, index) => {
            const row = purchase.copy([item]);
            row.element.style.top = `${index * purchase.items.ts_sendgift_friendelem_bg.size[1]}px`;
            row.element.onclick = () => {
                if (!row.friend) return;
                this.nickEdit.value = row.friend;
                purchase.show("ts_sendgift_selectfriend_panel", false);
                this.checkReceiver();
            };
            host.append(row.element);
            return row;
        });
        bar.wheel(host);
        bar.changed = () => this.drawGiftFriends();
        purchase.click("ts_sendgift_btn_friendslist", () => {
            const panel = purchase.get("ts_sendgift_selectfriend_panel");
            panel.hidden = !panel.hidden;
            this.drawGiftFriends();
        });
        purchase.click("ts_sendgift_btn_close_selectfriend",
                       () => purchase.show("ts_sendgift_selectfriend_panel", false));
    }

    drawGiftFriends() {
        const friends = [...this.lobby.social?.state.friends.values() ?? []];
        const bar = this.purchase.items.ts_sendgift_friendslist_scroll.bar;
        bar.range(friends.length - GIFT_FRIENDS);
        bar.element.hidden = bar.most === 0;
        for (const [index, row] of this.giftFriends.entries()) {
            const friend = friends[Math.floor(bar.value) + index];
            row.friend = friend?.name;
            row.text("ts_sendgift_friendelem_txt_nickname", friend?.name ?? "");
            row.text("ts_sendgift_friendelem_txt_sex", !friend ? "" : friend.gender === "F" ? "여" : "남");
            row.text("ts_sendgift_friendelem_txt_level",
                     friend ? GRADES[gradeForRating(friend.rating)][0] : "");
        }
    }

    setupPurchase() {
        const { purchase } = this;
        for (const name of ["ts_buyinfo_panel_coupon", "ts_buyinfo_btn_selectcoupon",
                            "ts_autopayinfo_panel_coupon", "ts_payprice_discount_panel",
                            "ts_sendgift_discount_panel"]) {
            if (name in purchase.items) purchase.show(name, false);
        }
        this.nickEdit = purchase.get("ts_sendgift_edit_nicknameinput");
        this.msgEdit = purchase.get("ts_sendgift_edit_messageinput");
        this.nickEdit.placeholder = t("닉네임을 입력하세요.");
        this.msgEdit.placeholder = t("메시지를 입력하세요. (한글 30자 이내)");
        this.nickEdit.oninput = () => this.showChecked();
        // There are no coupons, so what is below their row moves up (0x54f310, 0x550980).
        for (const kind of ["payprice", "sendgift"]) {
            const { [`ts_${kind}_discount_panel`]: discount, [`ts_${kind}_bottom_panel`]: bottom } = purchase.items;
            bottom.element.style.top = `${bottom.at[1] - discount.size[1]}px`;
        }
        this.setupGiftFriends();
        purchase.radio(PRODUCT_RADIOS, (name) => {
            const index = PRODUCT_RADIOS.indexOf(name);
            const products = this.state.group?.products ?? [];
            if (index >= products.length) return;
            this.state.productIndex = index;
            this.state.quantity = 1;
            this.renderBuyInfo();
        });
        purchase.click("ts_buyinfo_btn_quantityup", () => this.setQuantity(this.state.quantity + 1));
        purchase.click("ts_buyinfo_btn_quantitydown", () => this.setQuantity(this.state.quantity - 1));
        purchase.click("ts_buyinfo_btn_buy", () => this.beginBuy(false));
        purchase.click("ts_buyinfo_btn_send", () => this.beginBuy(true));
        purchase.click("ts_payprice_btn_pay", () => this.submitBuy());
        purchase.click("ts_payprice_btn_cancel", () => this.renderBuyInfo());
        purchase.click("ts_sendgift_btn_checknickname", () => this.checkReceiver());
        purchase.click("ts_sendgift_btn_send", () => this.submitBuy());
        purchase.click("ts_sendgift_btn_cancel", () => this.renderBuyInfo());
        purchase.click("ts_payresult_btn_ok", () => this.hidePurchase());
        purchase.click("ts_payresult_btn_myitem", () => {
            this.hidePurchase();
            this.switchMode("items");
            this.setMyTab(0);
        });
        purchase.click("ts_payresult_btn_embleminventory", () => {
            this.hidePurchase();
            this.lobby.openProfile("emblems");
        });
        purchase.click("ts_payresult_btn_titleinventory", () => {
            this.hidePurchase();
            this.lobby.openProfile("titles");
        });
        purchase.click("ts_sendgift_btn_ok", () => this.hidePurchase());
        purchase.click("ts_autopayinfo_btn_join", () => this.joinClub());
        purchase.click("ts_autopayinfo_btn_upgrade", () => this.joinClub());
        purchase.click("ts_autopayinfo_btn_ok", () => this.hidePurchase());
        purchase.click("ts_autopayprice_btn_agreecheck", () => {
            purchase.checked("ts_autopayprice_btn_agreecheck",
                !purchase.checked("ts_autopayprice_btn_agreecheck"));
            this.updateAutoPayPriceState();
        });
        purchase.click("ts_autopayprice_btn_pay", () => {
            if (!purchase.checked("ts_autopayprice_btn_agreecheck")) {
                return this.say("자동결제에 동의해주세요.", false, OVER_PURCHASE);
            }
            this.submitBuy();
        });
        purchase.click("ts_autopayprice_btn_cancel", () => this.renderAutoPayInfo());
        for (const name of ["ts_payprice_btn_rulecancel", "ts_autopayprice_btn_rulecancel"]) {
            if (name in purchase.items) purchase.click(name, () => {
                window.open("http://tetris.hangame.com/common/cancelRule.nhn", "_blank", "noopener");
            });
        }
        for (const name of ["ts_autopayinfo_btn_reward_help", "ts_autopayprice_btn_rewardhelp"]) {
            purchase.click(name, () => purchase.show("ts_autopayinfo_rewardhelp_panel", true));
        }
        for (const name of ["ts_autopayinfo_rewardhelp_btn_close", "ts_autopayinfo_rewardhelp_btn_ok",
                            "ts_autopayprice_rewardhelp_btn_close", "ts_autopayprice_rewardhelp_btn_ok"]) {
            purchase.click(name, () => {
                purchase.show("ts_autopayinfo_rewardhelp_panel", false);
                purchase.show("ts_autopayprice_rewardhelp_panel", false);
            });
        }
        purchase.click("ts_autopayinfo_btn_reward_detail", () => this.renderAutoPayRewards());
        for (const name of ["ts_autopayinfo_rewarddetail_btn_close",
                            "ts_autopayinfo_rewarddetail_btn_ok"]) {
            purchase.click(name, () => purchase.show("ts_autopayinfo_rewarddetail_panel", false));
        }
        purchase.click("ts_autopayresult_btn_ok", () => this.hidePurchase());
        purchase.click("ts_autopayresult_btn_myitem", () => {
            this.hidePurchase();
            this.switchMode("items");
            this.setMyTab(1);
        });
    }

    setupClub() {
        const { club } = this;
        club.click("withdraw_reserve_btn_no", () => this.hideClub());
        club.click("withdraw_reserve_btn_yes", () => this.sendClubSurrender("N"));
        club.click("withdraw_cancel_btn_no", () => this.hideClub());
        club.click("withdraw_cancel_btn_yes", () => this.sendClubSurrender("Y"));
        club.click("withdraw_reserveresult_btn_ok", () => this.hideClub());
        club.click("withdraw_cancelresult_btn_ok", () => this.hideClub());
    }

    setupButtons() {
        const { screen } = this;
        screen.radio(SHOP_TABS, (name) => {
            lobbyClick();                       // CItemShop::onLUp_5077f0
            this.state.tab = SHOP_TABS.indexOf(name);
            this.state.page = 0;
            this.state.selected = null;
            this.hidePurchase();
            this.drawShopList();
        });
        screen.check(SHOP_TABS, SHOP_TABS[0]);
        screen.click("ts_shop_btn_prevpage", () => {
            this.state.page = Math.max(0, this.state.page - 1);
            this.drawShopList();
        });
        screen.click("ts_shop_btn_nextpage", () => {
            this.state.page = this.state.page + 1;
            this.drawShopList();
        });
        screen.radio(MYITEM_TABS, (name) => {
            lobbyClick();                       // CShopMyItem::onLUp_526580
            this.setMyTab(MYITEM_TABS.indexOf(name));
        });
        screen.check(MYITEM_TABS, MYITEM_TABS[0]);
        screen.click("ts_frame_btn_myitem", () => this.switchMode("items"));
        screen.click("ts_frame_btn_shop", () => { lobbyClick(); this.switchMode("shop"); });
        for (const name of ["ts_frame_btn_exitshop", "ts_frame_btn_exitmyitem"]) {
            screen.click(name, () => { lobbyClick(); this.close(); });
        }
        screen.click("ts_frame_btn_close", () => this.close());
        screen.click("ts_frame_btn_nickchange", () => {
            if (nicknameChangeAvailable(this.inventory, this.now)) this.lobby.openNicknameChange();
            else this.say("닉네임 바꾸기 아이템이 없습니다.");
        });
        screen.click("ts_frame_btn_soundon", () => {
            this.lobby.screen.get("ch_MainFrame_SoundOnBut").click();
            this.refreshSound();
        });
        screen.click("ts_frame_btn_soundoff", () => {
            this.lobby.screen.get("ch_MainFrame_SoundOffBut").click();
            this.refreshSound();
        });
        screen.click("ts_frame_btn_full", () => { lobbyClick(); document.documentElement.requestFullscreen(); });
        screen.click("ts_frame_btn_window", () => { lobbyClick(); document.exitFullscreen(); });
        if ("ts_frame_btn_minimize" in screen.items)
            screen.click("ts_frame_btn_minimize", () => lobbyClick());
        screen.click("ts_frame_btn_help_tp", () => this.lobby.showHelp("TP"));
        screen.click("ts_frame_btn_help_happycube", () => this.lobby.showHelp("HappyCube"));
        screen.click("shop_myinfo_btn_happycube", () => this.lobby.openHappyCube());
        screen.click("myitem_myinfo_btn_happycube", () => { lobbyClick(); this.lobby.openHappyCube(); });
        screen.click("shop_myinfo_btn_missiondata", () => { lobbyClick(); this.lobby.openProfile("mission"); });
        screen.click("myitem_myinfo_btn_emblemlist", () => { lobbyClick(); this.lobby.openProfile("emblems"); });
        screen.click("shop_myinfo_btn_refillhancoin", () => { lobbyClick(); this.lobby.showHelp("TP"); });
        // My Items: club buttons
        screen.click("autopayitem_btn_reservewithdraw", () => this.openReserve());
        screen.click("autopayitem_btn_cancelwithdraw", () => this.openCancel());
        screen.click("autopayitem_btn_changepaymethod", () => this.changeLiquid());
        screen.click("autopayitem_btn_upgraderoyalclub", () => this.buyPopup("PM0HT10001"));
        screen.click("autopayiteminfo_btn_freeclubjoin", () => this.buyPopup("PM0HT10002"));
        screen.click("autopayiteminfo_btn_royalclubjoin", () => this.buyPopup("PM0HT10001"));
        screen.click("autopayitem_btn_prev_paylist", () => {
            this.state.payPage = Math.max(0, this.state.payPage - 1);
            this.drawAutopay();
        });
        screen.click("autopayitem_btn_next_paylist", () => {
            this.state.payPage = this.state.payPage + 1;
            this.drawAutopay();
        });
        this.refreshSound();
    }

    refreshSound() {
        const music = !!options.lobbyMusic;
        this.screen.show("ts_frame_btn_soundon", music);
        this.screen.show("ts_frame_btn_soundoff", !music);
    }

    // ---- Opening, closing, switching

    open(mode = "shop", target: any = {}) {
        this.state.open = true;
        this.screen.element.hidden = false;
        if (target.myTab != null) this.state.myTab = target.myTab;
        if (target.tab != null && mode === "shop" && target.tab >= 0 && target.tab < SHOP_TABS.length) {
            this.state.tab = target.tab;
            this.state.page = 0;
            this.screen.check(SHOP_TABS, SHOP_TABS[this.state.tab]);
        }
        this.channel.send("Shop_GetInventoryInfoToS", {});
        this.channel.send("Shop_GetPointInfoToS", { kind: "TP" });
        if (!this.lobby.shopData) this.channel.send("Shop_GetShopInfoToS", {});
        this.switchMode(mode === "items" ? "items" : "shop");
        this.startTimer();
    }

    close() {
        this.state.open = false;
        this.screen.element.hidden = true;
        this.hideTooltip();
        this.hidePurchase();
        this.hideClub();
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
    }

    startTimer() {
        if (this.timer) clearInterval(this.timer);
        this.timer = setInterval(() => {
            if (!this.state.open) return;
            if (this.state.mode === "items" && (this.state.myTab === 0 || this.state.myTab === 2)) {
                this.drawMyItems();
            }
        }, 1000);
    }

    switchMode(mode) {
        this.state.mode = mode;
        this.hideTooltip();
        const shop = mode === "shop";
        this.screen.show("tetshop_itemshop_panel", shop);
        this.screen.show("tetshop_myitem_panel", !shop);
        this.screen.show("ts_frame_panel_shop", shop);
        this.screen.show("ts_frame_panel_myitem", !shop);
        if (shop) {
            this.hideClub();
            this.drawShopList();
        } else {
            this.hidePurchase();
            this.drawMyItems();
        }
        this.refreshHeader();
    }

    setMyTab(index) {
        this.state.myTab = Math.max(0, Math.min(MYITEM_TABS.length - 1, index));
        this.screen.check(MYITEM_TABS, MYITEM_TABS[this.state.myTab]);
        this.drawMyItems();
    }

    refreshAll() {
        this.refreshHeader();
        if (this.state.open && this.state.mode === "shop") this.drawShopList();
        else if (this.state.open) this.drawMyItems();
        this.refreshPurchase();
    }

    /** The purchase window may also be open over another screen. */
    refreshPurchase() {
        const { purchasePanel: panel, autoResultView } = this.state;
        if (panel === "ts_buyinfo_panel") this.renderBuyInfo();
        else if (panel === "ts_payprice_panel") this.renderSummary();
        else if (panel === "ts_autopayresult_panel" && autoResultView) this.renderAutoPayResult(autoResultView);
    }

    // ---- Messages from the lobby

    onGoods() {
        if (!this.state.open) return;
        this.drawShopList();
    }

    onInventory() {
        this.refreshAll();
    }

    onPoints() {
        this.refreshHeader();
        this.refreshPurchase();
    }

    onCanPurchase(info) {
        if (info.code !== this.state.product?.code) return;
        this.state.canResponse = {
            result: Number(info.result) || 0, refunds: info.refunds ?? [],
            credit: Number(info.credit) || 0, causes: info.causes ?? [],
        };
        if (this.state.purchasePanel === "ts_autopayinfo_panel") this.renderAutoPayInfo();
    }

    onBuyResult(info) {
        this.state.waiting = false;
        const product = this.state.product;
        const view = buyResultView({ ...info, code: info.code || product?.code || "" }, this.catalog);
        if (!view.ok) {
            if (Number(info.result) === 0 && info.status === "R") {
                const url = String(info.notice || "");
                if (/^https?:\/\//i.test(url)) window.open(url, "_blank", "noopener");
                else if (url) this.say(url);
                this.hidePurchase();
                return;
            }
            if (info.status === "R") this.say(info.notice || "웹 페이지에서 처리해 주세요.");
            else this.say(info.error || FAILED);
            if (product?.monthly) this.updateAutoPayPriceState();
            else this.renderSummary();          // the window stays as it is
            return;
        }
        this.state.canResponse = null;
        if (this.state.gift) this.renderSendResult(view, info);
        else this.renderPayResult(view, info);
    }

    onUseGift(info) {
        this.state.usingGift = null;
        if (Number(info.result) !== 0) this.say(info.error || "사용할 수 없습니다.");
    }

    onReserveSurrender(info) {
        const action = this.state.clubAction;
        this.state.clubAction = null;
        if (!action) return;
        if (Number(info.result) !== 0) {
            this.hideClub();
            this.say("해지 예약을 처리하지 못했습니다.");
            return;
        }
        const view = membershipView(this.inventory?.membership, this.now);
        if (action.renew === "N") {
            this.showClubPanel("withdraw_reserveresult_panel");
            this.club.text("withdraw_reserveresult_txt_attention", [
                "해지 예약일로부터 남은 이용 기간 동안은",
                "현재 이용 중인 상품을 그대로 이용하실 수 있습니다.",
                "이용 기간이 끝나면 자동 결제가 진행되지 않습니다.",
            ].join("\n"));
            const list = this.club.items.withdraw_reserveresult_txt_checklist.window;
            list.clear();
            for (const line of [
                `· 이용 상품: ${view.club?.name || action.name || ""}`,
                `· 이용 만료일: ${view.endText || action.endText || ""}`,
                "· 남은 기간 동안 해지 예약을 취소할 수 있습니다.",
            ]) list.add(line);
        } else {
            this.showClubPanel("withdraw_cancelresult_panel");
            this.club.text("withdraw_cancelresult_txt_attention", [
                "해지 예약이 취소되어 현재 이용 중인 상품이",
                "계속 유지되며, 다음 결제일에 자동 결제가 진행됩니다.",
            ].join("\n"));
        }
    }

    changeLiquid() {
        const club = this.clubView?.club;
        if (!club) return;
        this.channel.send("Shop_RequestChangeLiqidMethodToS", { id: club.id });
    }

    onChangeLiquid(info) {
        if (Number(info.result) === 0 && info.url) {
            window.open(info.url, "_blank", "noopener");
            return;
        }
        this.say("결제 수단을 변경할 수 없습니다.");
    }

    // ---- The shop list

    iconForGroup(group) {
        return group.icon || itemIcon(group.itemCode, this.meta) ||
            (String(group.itemCode || "").startsWith("T3") ? "tet4/shop/icons/alias.gif" : "");
    }

    drawShopList() {
        if (!this.state.open) return;
        const { screen } = this;
        const tab = this.state.tab;
        const page = listPage(this.goods, this.catalog, tab, this.state.page);
        this.state.page = page.page;
        screen.text("ts_shop_txt_page", `${page.page + 1}/${page.pages}`);
        screen.enable("ts_shop_btn_prevpage", page.page > 0);
        screen.enable("ts_shop_btn_nextpage", page.page < page.pages - 1);
        for (const [index, row] of this.shopRows.entries()) {
            const group = page.items[index];
            row.group = group;
            row.element.hidden = !group;
            if (!group) continue;
            row.action.setAttribute("aria-label", t(group.name));
            row.text("ts_shop_itemelem_txt_name", group.name);
            row.text("ts_shop_itemelem_txt_price", group.priceText);
            this.drawIcon(row.get("ts_shop_itemelem_iconlayer"), this.iconForGroup(group), false);
            row.show("ts_shop_itemelem_missionicon", group.mission !== NO_MISSION);
            if (group.mission !== NO_MISSION) {
                row.tile("ts_shop_itemelem_missionicon", group.missionDone ? 1 : 0);
            }
            row.show("ts_shop_itemelem_select", this.state.selected === group.code);
            row.show("ts_shop_itemelem_over", false);
        }
        this.hideTooltip();
    }

    descriptionFor(group) {
        if (options.english && SHOP_DESCRIPTIONS[group?.code]) return SHOP_DESCRIPTIONS[group.code];
        return group?.description || group?.tooltip || "";
    }

    showTooltip(group) {
        const panel = this.screen.get("ts_shop_tooltip_panel");
        const bounds = this.screen.element.getBoundingClientRect();
        const scale = bounds.width / this.screen.element.offsetWidth;
        const parent = panel.parentElement.getBoundingClientRect();
        const [x, y] = this.tooltipPointer;
        panel.style.left = `${(x - parent.left) / scale}px`;
        panel.style.top = `${(y - parent.top) / scale + TOOLTIP_OFFSET}px`;
        this.screen.show("ts_shop_tooltip_panel", true);
        this.screen.text("ts_shop_tooltip_txt_name", group.name);
        const info = this.screen.items.ts_shop_tooltip_txt_info.window;
        info.clear();
        const lines = parseMarkup(this.descriptionFor(group));
        for (const line of lines) info.addLine(line);
        if (!lines.length) info.add(group.tooltip || "");
        this.tooltipTimer = setTimeout(() => this.hideTooltip(), TOOLTIP_TIME);
    }

    hideTooltip() {
        clearTimeout(this.tooltipTimer);
        this.screen.show("ts_shop_tooltip_panel", false);
    }

    pickGroup(groupCode) {
        const goods = this.goods;
        const boardIndex = (goods.boards ?? []).findIndex((board) => (board.groups ?? []).includes(groupCode));
        if (boardIndex >= 0) {
            this.state.tab = boardIndex;
            this.screen.check(SHOP_TABS, SHOP_TABS[boardIndex]);
            const groups = boardGroups(goods, this.catalog, boardIndex);
            const index = groups.findIndex((group) => group.code === groupCode);
            this.state.page = Math.floor(Math.max(0, index) / ITEMS_PER_PAGE);
        }
        if (this.choose(groupCode)) this.drawShopList();
    }

    /** What the purchase window is for. */
    choose(groupCode) {
        const group = findGroup(this.goods, this.catalog, groupCode);
        if (!group || !group.products.length) {
            this.say("존재하지 않는 상품입니다.");
            return false;
        }
        Object.assign(this.state, {
            selected: group.code, group, product: group.products[0], productIndex: 0,
            quantity: 1, gift: false, canResponse: null, receiver: null, checkMember: "", waiting: false,
        });
        this.renderProduct();
        return true;
    }

    /** The purchase window over the screen that the player is on. */
    async buyPopup(groupCode) {
        this.hidePurchase();
        if (!this.lobby.shopData) await this.channel.ask("Shop_GetShopInfoToS", {}, "Shop_GetShopInfoToC");
        if (!this.lobby.inventoryData) await this.channel.ask("Shop_GetInventoryInfoToS", {}, "Shop_GetInventoryInfoToC");
        document.querySelector("#game").append(this.popup.element);
        this.popup.get("back").after(this.purchase.element);
        Object.assign(this.purchase.element.style, { left: "5px", top: "5px" });
        this.popup.element.hidden = false;
        if (!this.choose(groupCode)) this.hidePurchase();
    }

    /** A club has a page of its own in the place of the prices (0x54de30). */
    renderProduct() {
        if (!this.state.product?.monthly) return this.renderBuyInfo();
        this.renderAutoPayInfo();
        this.askCanPurchase();
    }

    // ---- The buy window

    showPurchase(panel) {
        this.state.purchasePanel = panel;
        this.purchase.element.hidden = !panel;
        for (const name of PURCHASE_PANELS) this.purchase.show(name, name === panel);
        this.screen.show("ts_shop_banner_panel", !panel || !this.popup.element.hidden);
    }

    hidePurchase() {
        this.state.purchasePanel = null;
        this.state.canResponse = null;
        this.state.autoResultView = null;
        this.state.waiting = false;
        this.state.gift = false;
        this.purchase.element.hidden = true;
        this.popup.element.hidden = true;
        this.screen.items.ts_shop_itembuy_panel.element.append(this.purchase.element);
        Object.assign(this.purchase.element.style, { left: "0px", top: "0px" });
        for (const name of PURCHASE_PANELS) this.purchase.show(name, false);
        this.screen.show("ts_shop_banner_panel", true);
    }

    localRefusal(product) {
        const own = this.lobby.members?.get?.(this.lobby.name) ?? this.ownMember;
        return localRefusal(product, {
            grade: Number(this.ownMember.grade ?? this.lobby.ownProfile?.grade) || 0,
            losses: Number(this.ownMember.losses) || 0,
            inventory: this.inventory, points: this.points, metadata: this.catalog,
            missionDone: this.missionDone, quantity: this.state.quantity,
            gender: own?.gender || this.ownMember.gender || "",
        });
    }

    renderBuyInfo() {
        const group = this.state.group;
        if (!group) return;
        this.showPurchase("ts_buyinfo_panel");
        const { purchase } = this;
        const products = group.products.slice(0, 3);
        const index = Math.min(Math.max(0, this.state.productIndex), products.length - 1);
        this.state.productIndex = index;
        const product = this.state.product = products[index];
        purchase.show("ts_buyinfo_btn_product_0", !!products[0]);
        purchase.show("ts_buyinfo_btn_product_1", !!products[1]);
        purchase.show("ts_buyinfo_btn_product_2", !!products[2]);
        if (products.length) {
            purchase.check(PRODUCT_RADIOS.slice(0, products.length), PRODUCT_RADIOS[index]);
        }
        purchase.text("ts_buyinfo_txt_itemname", group.name);
        purchase.show("ts_buyinfo_txt_sale", false);
        this.drawIcon(purchase.get("ts_buyinfo_panel_icon"), this.iconForGroup(group), false);
        const info = purchase.items.ts_buyinfo_txt_iteminfo.window;
        info.clear();
        const lines = parseMarkup(this.descriptionFor(group));
        for (const line of lines) info.addLine(line);
        if (!lines.length) info.add(group.tooltip || "");
        for (let i = 0; i < 3; i++) {
            const one = products[i];
            for (const prefix of ["ts_buyinfo_btn_product_", "ts_buyinfo_txt_productname_",
                                  "ts_buyinfo_txt_productprice_"]) {
                purchase.show(prefix + i, !!one);
            }
            if (!one) continue;
            purchase.text(`ts_buyinfo_txt_productname_${i}`, productPeriodName(one, this.meta));
            purchase.text(`ts_buyinfo_txt_productprice_${i}`, formatPrice(one.price, one.currency));
            for (const text of ["name", "price"]) {
                purchase.get(`ts_buyinfo_txt_product${text}_${i}`).style.fontWeight = i === index ? "bold" : "";
            }
        }
        const summary = this.currentSummary();
        purchase.show("ts_buyinfo_quantity_panel", !!product.per_piece);
        const quantity = purchase.items.ts_buyinfo_quantity_panel;      // beside the middle one of the prices
        quantity.element.style.top = `${176 + 10 * (products.length - 1) - purchase.items.ts_buyinfo_panel_item.at[1]}px`;
        purchase.text("ts_buyinfo_txt_quantity", String(this.state.quantity));
        purchase.text("ts_buyinfo_txt_totalprice", formatPrice(summary.subtotal, summary.currency));
        purchase.text("ts_buyinfo_txt_lackprice",
                      summary.lack ? `부족한 TP : ${formatPrice(summary.lack, summary.currency)}` : "");
        const refusal = this.localRefusal(product);
        purchase.text("ts_buyinfo_txt_message",
            refusal || this.extension(group, product));
        const layout = buyInfoLayout(product);
        purchase.show("ts_buyinfo_panel_coupon", layout.showCoupon);
        for (const name of ["ts_buyinfo_panel_total", "ts_buyinfo_panel_bottom"]) {
            const item = purchase.items[name];
            item.element.style.top = `${item.at[1] - layout.offsetY}px`;
        }
        purchase.show("ts_buyinfo_btn_send", layout.showSend);
        purchase.enable("ts_buyinfo_btn_send", layout.showSend && !this.state.waiting);
        const bottom = purchase.items.ts_buyinfo_panel_bottom;
        purchase.get("ts_buyinfo_btn_buy").style.left = `${layout.buyX - bottom.at[0]}px`;
        // 0x54bf90: the buy button is enabled only when every refusal check passes.
        purchase.enable("ts_buyinfo_btn_buy", !this.state.waiting && !refusal && summary.canAfford);
    }

    /** What the window asks if the player has such an item already (0x54c560). */
    extension(group, product) {
        const { item: code } = parseProductCode(product.code);
        const own = group.buyInfoCheckMsg && activeItems(this.inventory, this.now).find((item) => item.code === code);
        return own ? `유효기간이 "${itemStatus(own, this.now).durationText}"\n${group.expiration}일 연장하시겠습니까?` : "";
    }

    setQuantity(quantity) {
        this.state.quantity = clampQuantity(quantity);
        if (this.state.purchasePanel === "ts_buyinfo_panel") this.renderBuyInfo();
    }

    beginBuy(gift) {
        const product = this.state.product;
        if (!product || this.state.waiting) return;
        if (gift && !product.gift) return;
        this.state.gift = !!gift;
        this.nickEdit.value = this.msgEdit.value = "";
        this.state.receiver = null;
        this.showChecked();
        this.renderSummary();
    }

    /** A club's page asks the server what it pays back for the items that the club has as well. */
    askCanPurchase() {
        this.channel.send("Shop_RequestCanPurchaseToS", { code: this.state.product.code });
    }

    joinClub() {
        if (this.state.canResponse?.result === 0) this.renderAutoPayPrice();
        else if (this.state.canResponse) this.say("구매할 수 없습니다.");
    }

    currentSummary() {
        const response = this.state.canResponse, product = this.state.product;
        const points = product?.currency === "HANCOIN" ? this.hancoin : this.points;
        return purchaseSummary({
            product, quantity: this.state.quantity, points,
            refunds: response?.refunds ?? [], credit: response?.credit ?? 0,
        });
    }

    renderAutoPayInfo() {
        const product = this.state.product, group = this.state.group;
        if (!product || !group) return;
        this.showPurchase("ts_autopayinfo_panel");
        const { purchase } = this;
        const summary = this.currentSummary();
        const membership = this.inventory?.membership;
        const existing = membership?.club?.code ?? "";
        const upgrade = !!existing && existing !== product.code;
        purchase.show("ts_autopayinfo_btn_join", !upgrade);
        purchase.show("ts_autopayinfo_btn_upgrade", upgrade);
        purchase.show("ts_autopayinfo_btn_ok", false);
        const discount = summary.discount > 0;
        purchase.show("ts_autopayinfo_panel_discount", discount);
        purchase.show("ts_autopayinfo_panel_coupon", false);        // no server gives coupons
        purchase.show("ts_autopayinfo_rewardhelp_panel", false);
        purchase.show("ts_autopayinfo_rewarddetail_panel", false);
        purchase.show("ts_autopayinfo_selectcoupon_panel", false);
        purchase.text("ts_autopayinfo_txt_reward_discount",
            formatPrice(summary.discount, "WON"));
        purchase.text("ts_autopayinfo_txt_itemname", group.name);
        purchase.text("ts_autopayinfo_txt_itemprice", formatNumber(summary.subtotal));
        purchase.text("ts_autopayinfo_txt_static_monthly", "(30일마다 자동결제)");
        this.drawIcon(purchase.get("ts_autopayinfo_panel_icon"), this.iconForGroup(group), false);
        const info = purchase.items.ts_autopayinfo_txt_iteminfo.window;
        info.clear();
        for (const line of parseMarkup(this.descriptionFor(group))) info.addLine(line);
        if (!info.lines.childElementCount && group.tooltip) info.add(group.tooltip);
        purchase.text("ts_autopayinfo_txt_message",
            upgrade ? `<${group.name}>으로 변경 가입하시겠습니까?` : `<${group.name}>에 가입하시겠습니까?`);
    }

    /** What the server pays back for, item by item. The window is as long as its list, up to five rows. */
    renderAutoPayRewards() {
        const { purchase } = this, { items } = purchase, shown = 5;
        const summary = this.currentSummary(), { refunds } = summary;
        purchase.show("ts_autopayinfo_rewarddetail_panel", true);
        purchase.text("ts_autopayinfo_rewarddetail_itemreward", formatPrice(summary.discount, "WON"));
        purchase.text("ts_autopayinfo_rewarddetail_prereward", formatPrice(summary.credit, "WON"));
        purchase.show("ts_autopayinfo_rewarditem_panel", false);
        const list = items.ts_autopayinfo_rewardlist_panel.element, { bar } = items.ts_autopayinfo_rewarddetail_scroll;
        const height = items.ts_autopayinfo_rewarditem_bg.size[1];
        bar.range(refunds.length - shown);
        bar.element.hidden = bar.most === 0;
        const draw = bar.changed = () => {
            list.querySelectorAll(".refund").forEach((row) => row.remove());
            for (const [index, { code, name, amount }] of refunds.slice(Math.floor(bar.value)).slice(0, shown).entries()) {
                const row = purchase.copy(["ts_autopayinfo_rewarditem_panel"]), { group, item } = parseProductCode(code);
                row.element.hidden = false;
                row.element.classList.add("refund");
                row.element.style.top = `${index * height}px`;
                const own = this.meta.groups?.[group]?.name || this.meta.items?.[item]?.name || name;
                row.text("ts_autopayinfo_rewarditem_txt_name", `${t(own)} : ${formatPrice(amount, "WON")}`);
                list.append(row.element);
            }
        };
        draw();
        const rows = Math.min(refunds.length, shown), from = items.ts_autopayinfo_rewarddetail_panel.at[1];
        for (const [name, top] of [["line_bottom", 218 + rows * height], ["detail_bottom_panel", 329 - (shown - rows) * height]])
            purchase.get(`ts_autopayinfo_reward${name === "line_bottom" ? "list_" : ""}${name}`).style.top = `${Number(top) - from}px`;
    }

    renderAutoPayPrice() {
        const product = this.state.product, group = this.state.group;
        if (!product || !group) return;
        this.showPurchase("ts_autopayprice_panel");
        const { purchase } = this;
        const summary = this.currentSummary();
        purchase.show("ts_autopayprice_rewardhelp_panel", false);
        purchase.text("ts_autopayprice_txt_itemname", group.name);
        purchase.text("ts_autopayprice_txt_itemprice", formatPrice(summary.subtotal, "WON"));
        // Without a coupon its row is not there, and what is below moves up.
        const { ts_autopayprice_coupon_panel: coupon, ts_autopayprice_bottom_panel: bottom } = purchase.items;
        coupon.element.hidden = true;
        bottom.element.style.top = `${bottom.at[1] - coupon.size[1]}px`;
        purchase.text("ts_autopayprice_txt_reward_discount",
            summary.discount > 0 ? `-${formatPrice(summary.discount, "WON")}`
                : formatPrice(0, "WON"));
        purchase.text("ts_autopayprice_txt_totalprice", formatNumber(summary.total));
        purchase.text("ts_autopayprice_txt_nextprice", formatNumber(product.price));
        purchase.checked("ts_autopayprice_btn_agreecheck", false);
        this.updateAutoPayPriceState();
    }

    updateAutoPayPriceState() {
        if (this.state.purchasePanel !== "ts_autopayprice_panel") return;
        const { purchase } = this;
        purchase.enable("ts_autopayprice_btn_pay", !this.state.waiting);
    }

    renderAutoPayResult(view: any, info: any = {}) {
        const { purchase } = this;
        this.state.autoResultView = view;
        this.showPurchase("ts_autopayresult_panel");
        purchase.text("ts_autopayresult_txt_complete", view.complete);
        purchase.text("ts_autopayresult_txt_itemname", this.state.group?.name || view.name || "");
        purchase.text("ts_autopayresult_txt_duration", this.state.product?.name || "");
        purchase.text("ts_autopayresult_txt_price",
            formatPrice(this.state.product?.price ?? 0, this.state.product?.currency || "TP"));
        const membership = membershipView(this.inventory?.membership, this.now);
        purchase.text("ts_autopayresult_txt_nextpaydate",
            membership.nextPaymentDateText || formatDateMs(Date.now() + 30 * 86400000));
        this.drawIcon(purchase.get("ts_autopayresult_panel_icon"),
            this.iconForGroup(this.state.group), false);
    }

    renderSummary() {
        if (!this.state.product) return;
        const summary = this.currentSummary();
        if (this.state.product.monthly) return this.renderAutoPayPrice();
        const { purchase } = this;
        if (this.state.gift) {
            // 0x550980: the sums of a gift are in won, and it counts the coins, even for what costs TP.
            this.showPurchase("ts_sendgift_panel");
            purchase.show("ts_sendgift_selectfriend_panel", false);
            purchase.text("ts_sendgift_txt_itemname", this.productLabel());
            purchase.text("ts_sendgift_txt_totalprice", formatPrice(summary.total, "WON"));
            purchase.show("ts_sendgift_txt_static_lackprice", summary.lack > 0);
            purchase.text("ts_sendgift_txt_static_lackprice", "부족한 한코인");
            purchase.text("ts_sendgift_txt_lackprice", summary.lack ? formatPrice(summary.lack, "WON") : "");
            purchase.text("ts_sendgift_txt_message", this.hancoin < summary.total
                ? "한코인이 부족하여 충전 후 선물합니다.\n선물하시겠습니까?" : "선물하시겠습니까?");
            return;
        }
        const { group } = this.state;
        this.showPurchase("ts_payprice_panel");
        purchase.text("ts_payprice_txt_itemname", this.productLabel());
        purchase.text("ts_payprice_txt_totalprice", formatPrice(summary.total, summary.currency));
        purchase.show("ts_payprice_txt_static_lackprice", false);
        purchase.text("ts_payprice_txt_lackprice", "");
        purchase.text("ts_payprice_txt_buyinfomsg", group.buyInfoCheckMsg);
        purchase.text("ts_payprice_txt_infomsg", group.buyInfoMsg);
        purchase.text("ts_payprice_txt_message", "결제하시겠습니까?");
    }

    /** The name of what is bought, such as "닉네임 바꾸기 * 1개" (0x52a070). */
    productLabel() {
        const { group, product, quantity } = this.state;
        const name = productName(group, product, this.meta);
        return product.per_piece ? `${name} * ${quantity}${t("개")}` : name;
    }

    /** A name that the server knows is bold until it is changed. */
    showChecked() {
        const { receiver } = this.state, { value, style } = this.nickEdit;
        style.fontWeight = receiver && receiver === value ? "bold" : "";
    }

    /** A message over the purchase window, and then back to a field. */
    async refuse(text, field?) {
        await this.say(text, false, OVER_PURCHASE);
        field?.focus();
    }

    checkReceiver() {
        const member = this.nickEdit.value.trim();
        if (!member) return this.refuse(NO_RECEIVER, this.nickEdit);
        this.state.checkMember = member;
        this.channel.send("Channel_CheckCharacterIdExistToS", { member });
    }

    onCheckReceiver(info) {
        if (this.state.purchasePanel !== "ts_sendgift_panel" || info.member !== this.state.checkMember) return;
        if (Number(info.result) !== 0 || info.member === this.lobby.name) return this.refuse(WRONG_RECEIVER, this.nickEdit);
        this.state.receiver = this.nickEdit.value = info.member;
        this.showChecked();
        this.msgEdit.focus();
        // 0x552530: an item for a player's rating has a word of the receiver's grade.
        if (!["T10021", "T10022"].includes(parseProductCode(this.state.product?.code).item)) return;
        const allowed = Number(info.grade) < SUPERMAN;
        if (!allowed) this.state.receiver = null;
        this.refuse(`※${PLAIN}${info.member}${SMALL}님께서는${PLAIN}${info.grade_name}${SMALL}${allowed
            ? "등급으로 선물하기가 가능하지만 초인이 되기전에 사용을 하셔야 합니다." : "등급으로 선물이 불가능합니다."}`, this.nickEdit);
    }

    submitBuy() {
        const product = this.state.product;
        if (!product || this.state.waiting) return;
        const receiver = this.nickEdit.value.trim(), message = this.msgEdit.value.trim();
        if (this.state.gift) {
            if (!receiver) return this.refuse(NO_RECEIVER, this.nickEdit);
            if (receiver !== this.state.receiver) return this.refuse(UNCHECKED_RECEIVER);
            if (!message) return this.refuse("메시지를 입력해주세요.", this.msgEdit);
        }
        this.state.waiting = true;
        const fields = buyRequestFields({
            code: product.code, quantity: this.state.quantity, gift: this.state.gift,
            receiver: this.state.gift ? receiver : "", message: this.state.gift ? message : "",
            selfName: this.lobby.name,
        });
        this.channel.send("Shop_ReqBuyProductToS", fields);
    }

    renderPayResult(view, info) {
        if (this.state.product?.monthly) return this.renderAutoPayResult(view, info);
        this.showPurchase("ts_payresult_panel");
        const { purchase } = this;
        const group = this.state.group;
        this.state.resultKind = view.kind;
        purchase.text("ts_payresult_txt_item", group ? this.productLabel() : view.name);
        purchase.text("ts_payresult_txt_message", view.complete);
        const icon = group ? this.iconForGroup(group)
            : view.icon || itemIcon(parseProductCode(info.code).item, this.meta);
        this.drawIcon(purchase.get("ts_payresult_panel_icon"), icon, false);
        // 0x54fae0: over another screen, and after some goods, OK is alone and in the middle.
        const alone = view.kind === "item" && (!this.popup.element.hidden || NOT_IN_ITEMS.test(info.code));
        purchase.get("ts_payresult_btn_ok").style.translate = alone ? "41px" : "";
        purchase.show("ts_payresult_btn_myitem", view.kind === "item" && !alone);
        purchase.show("ts_payresult_btn_embleminventory", view.kind === "emblem");
        purchase.show("ts_payresult_btn_titleinventory", view.kind === "title");
        purchase.show("ts_payresult_btn_ok", true);
    }

    renderSendResult(view, info) {
        this.showPurchase("ts_sendresult_panel");
        const { purchase } = this;
        purchase.text("ts_sendgift_txt_receivernickname", info.receiver || this.state.receiver);
        purchase.text("ts_sendgift_txt_item", this.state.product ? this.productLabel() : view.name);
        this.drawIcon(purchase.get("ts_sendgift_panel_icon"), this.state.group?.icon || view.icon, false);
    }

    // ---- My Items

    drawMyItems() {
        if (!this.state.open) return;
        const { screen } = this;
        const tab = this.state.myTab;
        screen.check(MYITEM_TABS, MYITEM_TABS[tab]);
        screen.show("ts_myitem_usingitem_board", tab === 0);
        screen.show("ts_myitem_autopayitem_board", tab === 1);
        screen.show("ts_myitem_gift_board", tab === 2);
        screen.show("ts_myitem_list_scroll", tab !== 1);
        if (tab === 0) this.drawUsing();
        else if (tab === 1) this.drawAutopay();
        else this.drawGifts();
    }

    scrollList(which, container, count, visible) {
        const bar = this.screen.items.ts_myitem_list_scroll.bar;
        const most = Math.max(0, count - visible);
        const value = Math.min(Math.max(0, this.state.scroll[which] ?? 0), most);
        this.state.scroll[which] = value;
        this.scrolling = true;
        bar.changed = (next) => {
            if (this.scrolling) return;
            this.state.scroll[which] = Math.min(Math.max(0, next), most);
            container.inner.style.top = `${-this.state.scroll[which] * MY_ROW_HEIGHT}px`;
        };
        bar.range(most, 1, Math.max(visible - 1, 1));
        bar.element.hidden = most === 0;
        bar.move(value);
        this.scrolling = false;
        container.inner.style.top = `${-value * MY_ROW_HEIGHT}px`;
    }

    drawUsing() {
        const { screen, myViews } = this;
        const now = this.now;
        const items = activeItems(this.inventory, now).map((item) => ({ type: "item", item }));
        for (const gift of exceptionGifts(this.inventory, now)) {
            items.push({ type: "gift", gift: giftView(gift, this.meta, now) });
        }
        const inner = myViews.using.inner;
        inner.replaceChildren();
        for (const [index, entry] of items.entries()) {
            const row = screen.copy(["usingitem_itemelem_panel"]);
            row.element.hidden = false;
            Object.assign(row.element.style, { left: "0px", top: `${index * MY_ROW_HEIGHT}px`,
                                               width: "561px", height: "50px" });
            if (entry.type === "item") {
                const { item } = entry;
                const status = itemStatus(item, now);
                const info = this.meta.items?.[item.code] ?? {};
                const name = itemName(item.code, this.meta, item.name);
                this.drawIcon(row.get("usingitem_itemelem_panel_icon"),
                              info.icon_s || itemIcon(item.code, this.meta), true);
                row.text("usingitem_itemelem_txt_itemname", name);
                row.text("usingitem_itemelem_txt_duration", status.durationText);
                row.text("usingitem_itemelem_txt_limitation", status.limitText);
                row.text("usingitem_itemelem_txt_comment", info.comment || "");
                // 0x511f40 hides the row Use button on every normal item row.
                row.get("usingitem_itemelem_btn_use").hidden = true;
            } else {
                const { gift } = entry;
                const info = this.meta.items?.[parseProductCode(gift.code).item] ?? {};
                this.drawIcon(row.get("usingitem_itemelem_panel_icon"),
                              gift.icon || info.icon_s || "", true);
                row.text("usingitem_itemelem_txt_itemname", gift.name);
                row.text("usingitem_itemelem_txt_duration", gift.usingDuration || gift.duration);
                row.text("usingitem_itemelem_txt_limitation", gift.usingLimit || "");
                row.text("usingitem_itemelem_txt_comment", gift.comment || "");
                const useButton = row.get("usingitem_itemelem_btn_use");
                useButton.hidden = false;
                useButton.onclick = () => this.useGift(gift);
            }
            inner.append(row.element);
        }
        this.scrollList("using", myViews.using, items.length, USING_ROWS);
    }

    drawGifts() {
        const { screen, myViews } = this;
        const now = this.now;
        const gifts = giftsView(this.inventory, this.meta, now);
        const inner = myViews.gift.inner;
        inner.replaceChildren();
        for (const [index, gift] of gifts.entries()) {
            const row = screen.copy(["gift_itemelem_panel"]);
            row.element.hidden = false;
            Object.assign(row.element.style, { left: "0px", top: `${index * MY_ROW_HEIGHT}px`,
                                               width: "561px", height: "50px" });
            const self = gift.sender === this.lobby.name;
            row.show("gift_itemelem_panel_sendericon", self);
            const info = this.meta.items?.[parseProductCode(gift.code).item] ?? {};
            this.drawIcon(row.get("gift_itemelem_panel_icon"),
                          gift.icon || info.icon_s || "", true);
            row.text("gift_itemelem_itemname", gift.name);
            row.text("gift_itemelem_sender", self ? "" : (gift.sender || ""));
            row.text("gift_itemelem_message", gift.message || "");
            row.text("gift_itemelem_duration", gift.duration);
            row.text("gift_itemelem_expdate", gift.expRange || "");
            const button = row.get("gift_itemelem_btn_usegift");
            button.hidden = false;
            button.onclick = () => this.useGift(gift);
            inner.append(row.element);
        }
        this.scrollList("gift", myViews.gift, gifts.length, GIFT_ROWS);
    }

    async useGift(gift) {
        if (this.state.usingGift != null) return;
        const { item } = parseProductCode(gift.code);
        const used = activeItems(this.inventory, this.now).some(({ code }) => code === item);
        const refused = Number(this.ownMember.grade) >= SUPERMAN;
        const question = giftQuestion(gift, { used, refused });
        if (refused && isExceptionGift(gift)) return void this.say(question);
        if (!await this.say(question, true)) return;
        this.state.usingGift = gift.id;
        this.channel.send("Shop_RequestUseGiftToS", giftUseFields(gift));
    }

    // ---- The club tab of My Items

    drawAutopay() {
        const { screen } = this;
        const now = this.now;
        const view = membershipView(this.inventory?.membership, now);
        screen.show("autopayitem_invite", !view.club);
        screen.show("autopayitem_useinfo", !!view.club);
        const page = paymentPage(view, this.state.payPage);
        this.state.payPage = page.page;
        screen.show("autopayitem_paylist_no", view.payments.length === 0);
        for (let i = 0; i < 4; i++) {
            const row = page.rows[i];
            screen.show(`paylist_txt_panel_${i}`, !!row);
            if (!row) continue;
            screen.text(`paylist_txt_no_${i}`, String(row.no));
            screen.text(`paylist_txt_date_${i}`, row.dateText);
            screen.text(`paylist_txt_price_${i}`, row.priceText);
            screen.text(`paylist_txt_method_${i}`, row.paid_by || "");
            screen.text(`paylist_txt_name_${i}`, row.name || cleanDecorationName(
                this.meta.groups?.[parseProductCode(row.code).group]?.name) || "");
            screen.text(`paylist_txt_duration_${i}`, row.durationText);
        }
        screen.enable("autopayitem_btn_prev_paylist", page.page > 0);
        screen.enable("autopayitem_btn_next_paylist", page.page < page.pages - 1);
        if (!view.club) return;
        const club = view.club;
        const clubName = club.name || this.meta.groups?.[parseProductCode(club.code).group]?.name ||
            club.code;
        this.clubView = view;
        this.clubName = clubName;
        screen.text("autopayitem_txt_useitem", clubName);
        screen.text("autopayitem_txt_date", `${view.startText}~${view.endText}`);
        screen.show("autopayitem_state_normal", !view.leaving);
        screen.show("autopayitem_state_withdraw", view.leaving);
        if (!view.leaving) {
            screen.text("autopayitem_txt_state_normal", "을 이용 중입니다.");
            screen.text("autopayitem_txt_itemname", clubName);
            screen.text("autopayitem_paydate", view.nextPaymentDateText);
            const current = (this.goods.products ?? []).find((product) => product.code === club.code);
            const price = Number(current?.price ?? club.price) || 0;
            screen.text("autopayitem_price", formatPrice(price, "WON"));
            screen.show("autopayitem_detailinfo", true);
            const credit = view.credit;
            screen.show("autopayitem_prepayprice", credit > 0);
            if (credit > 0) {
                screen.text("autopayitem_txt_prepaymoney",
                    formatPrice(Math.min(price, credit), "WON"));
            }
            screen.show("autopayitem_btn_changepaymethod", true);
            const upgradable = club.code === "PM0HT10002D030";
            screen.show("autopayitem_upgrade", upgradable);
            if (upgradable) screen.show("autopayitem_upgrade_guide", true);
            screen.show("autopayitem_nomoreupgrade", !upgradable);
            screen.show("autopayitem_btn_reservewithdraw", true);
        } else {
            screen.text("autopayitem_txt_state_withdraw", "해지예약 상태입니다.");
            screen.text("autopayitem_withdraw_txt_itemname", clubName);
            screen.text("autopayitem_withdraw_txt_expdate", `${view.startText}~${view.endText}`);
            screen.text("autopayitem_withdraw_guide_txt_expdate", view.endText);
            screen.show("autopayitem_btn_cancelwithdraw", true);
        }
    }

    openReserve() {
        const view = this.clubView;
        if (!view?.club) return;
        this.showClubPanel("withdraw_reserve_panel");
        this.club.text("withdraw_reserve_itemname", this.clubName);
        this.club.text("withdraw_reserve_enddate", view.endText);
        const info = this.club.items.withdraw_reserve_txt_info.window;
        info.clear();
        for (const line of [
            "지금 해지 예약을 하시면 남은 이용 기간 동안",
            "현재 이용 중인 상품을 그대로 이용하실 수 있으며,",
            "이용 기간이 끝난 후에는 자동 결제가 진행되지 않습니다.",
        ]) info.add(line);
    }

    openCancel() {
        const view = this.clubView;
        if (!view?.club) return;
        this.showClubPanel("withdraw_cancel_panel");
        this.club.text("withdraw_cancel_txt_withdrawitemname", this.clubName);
        this.club.text("withdraw_cancel_txt_paydate", view.nextPaymentDateText);
        this.club.text("withdraw_cancel_txt_itemname", this.clubName);
        this.club.text("withdraw_cancel_txt_date", view.endText);
        this.club.text("withdraw_cancel_txt_status", "해지예약 상태");
    }

    sendClubSurrender(renew) {
        const club = this.clubView?.club;
        if (!club || this.state.clubAction) return;
        this.state.clubAction = { renew, id: club.id, name: this.clubName,
                                  endText: this.clubView.endText };
        this.channel.send("Shop_RequestReserveSurrenderToS", {
            id: club.id, renew: renew.charCodeAt(0),
        });
    }

    showClubPanel(name) {
        this.club.element.hidden = false;
        this.club.element.classList.add("modal");
        for (const panel of CLUB_PANELS) this.club.show(panel, panel === name);
    }

    hideClub() {
        this.club.element.hidden = true;
        this.club.element.classList.remove("modal");
        for (const panel of CLUB_PANELS) this.club.show(panel, false);
    }

    // ---- The player's line above both pages

    refreshHeader() {
        const { lobby } = this;
        const own = this.ownMember;
        const inv = this.inventory;
        const title = lobby.titleOf(own);
        const now = this.now;
        const counts = missionCounts(missionRows(lobby.missions, lobby.missionStates));
        const active = activeItems(inv, now).length + exceptionGifts(inv, now).length;
        const myTab = this.state.myTab;
        const itemCount = myTab === 2 ? giftsView(inv, this.meta, now).length : active;
        this.screen.text("shop_myinfo_txt_playertitle", title);
        this.screen.text("shop_myinfo_txt_nickname", lobby.name || own.member || "");
        this.screen.text("shop_myinfo_txt_tetrispoint", formatPrice(this.points, "TP"));
        this.screen.text("shop_myinfo_txt_hancoin", formatPrice(this.hancoin, "WON"));
        this.screen.show("shop_myinfo_btn_refillhancoin", true);
        this.screen.text("shop_myinfo_txt_mission", `${counts.done}회`);
        this.screen.text("shop_myinfo_txt_happycube", String(lobby.cubes ?? 0));
        this.screen.text("myitem_myinfo_txt_level",
            own.grade_name ? `${own.grade_name}(${Number(own.rating) || 0})` : "");
        this.screen.text("myitem_myinfo_txt_playertitle", title);
        this.screen.text("myitem_myinfo_txt_nickname", lobby.name || own.member || "");
        this.screen.text("myitem_myinfo_txt_hammer", String(hammerCount(inv, now)));
        this.screen.text("myitem_myinfo_txt_happycube", String(lobby.cubes ?? 0));
        if ("ts_myitem_txt_itemcount" in this.screen.items) {
            const info = this.screen.items.ts_myitem_txt_itemcount.window;
            info.clear();
            info.addLine({
                text: `총 ${itemCount} 개의 아이템을 갖고 있습니다.`,
                parts: [
                    { text: "총 ", color: "#0c3a64", bold: false },
                    { text: String(itemCount), color: "#fff200", bold: true },
                    { text: ` 개의 아이템을 갖고 있습니다.`, color: "#0c3a64", bold: false },
                ],
            }, 0);
        }
        if (own && own.grade !== undefined) {
            lobby.drawEmblem(this.screen.get("myitem_myinfo_emblem_panel"), own, "xl");
        }
        this.screen.show("ts_frame_btn_nickchange", nicknameChangeAvailable(inv, now));
        this.refreshSound();
    }

    drawIcon(holder, path, small) {
        if (!holder) return;
        holder.replaceChildren();
        if (!path || !(path in this.pack.files)) return;
        const [, , width, height] = this.pack.files[path];
        const icon = document.createElement("img");
        icon.src = this.pack.address(path);
        icon.alt = "";
        icon.draggable = false;
        Object.assign(icon.style, {
            display: "block", width: `${width}px`, height: `${height}px`, objectFit: "contain",
        });
        holder.append(icon);
    }

    /** `place`: the corner of the window, if it is not in the middle of the screen. */
    say(text, question = false, place = undefined) {
        return text ? this.lobby.dialogs.messagePopup(text, question, place) : Promise.resolve(true);
    }
}
