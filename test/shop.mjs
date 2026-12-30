import assert from "node:assert/strict";
import test from "node:test";
import {
    ITEMS_PER_PAGE, PAYMENT_ROWS, EMBLEMS_PER_PAGE, TITLES_PER_PAGE, MISSIONS_PER_PAGE,
    NO_MISSION, GRADE_EMBLEM, HAMMER, HAMMER_GROUP, EXCEPTION_ITEM_MESSAGE,
    parseProductCode, parsePeriod, periodText, formatPrice, listPriceText,
    boardGroups, listPage, pageCount, pageSlice, findGroup, missionProducts, buyInfoLayout,
    parseDateMs, formatDate, formatDateTime, formatRemaining, parseMarkup, descriptionText, inventoryNow,
    itemStatus, activeItems, exceptionGifts, hammerCount, ownsItem, nicknameChangeAvailable,
    inventoryPoints, giftView, giftsView, giftUseFields, membershipState, membershipView,
    paymentPage, clampQuantity, refundTotal, purchaseSummary, isExceptionProduct, buyRequestFields,
    localRefusal, receiverCheck, buyResultView, cubeView, prizeName,
    decorationItems, canWearDecoration, wearFields, canDeleteDecoration, deleteMessageName,
    missionRows, missionCounts, missionPage, decorationsPage, ownSummary, itemName,
    cleanDecorationName, formatNumber,
} from "../src/shop-logic.ts";

const metadata = {
    groups: {
        PU0HT10003: {
            name: "플러스방장", icon: "tet4/shop/icons/plusboss.gif",
            description: "@S:11,B:false,C:707070#플러스방 개설\\n@B:true#* 30일",
        },
        PM0HT10002: { name: "자유Club", complete: "TP 구매가 완료되었습니다." },
        PF0TT10015: { name: "해피큐브 해머" },
        PD0TT20017: { name: "(엠블럼)콤보로먹고사는", type: "EMBLEM" },
    },
    products: {
        PU0HT10003D001: { name: "1일" }, PU0HT10003D007: { name: "7일" },
        PU0HT10003D030: { name: "30일" }, PM0HT10002D030: { name: "자유Club" },
    },
    items: {
        T10003: { name: "플러스방장", icon: "tet4/shop/icons/plusboss.gif" },
        T20017: { name: "(엠블럼)콤보로먹고사는", icon: "tet4/shop/icons/emblem09.gif" },
    },
};

const goods = {
    boards: [
        { code: "BDT001", name: "", groups: ["PU0HT10003", "PUNKNOWN"] },
        { code: "BDT002", name: "", groups: ["PF0TT10015"] },
        { code: "BDT003", name: "", groups: ["PD0TT20017", "PDUNKNOWN"] },
    ],
    groups: [
        { code: "PU0HT10003", products: ["PU0HT10003D001", "PU0HT10003D007", "PU0HT10003D030"] },
        { code: "PUNKNOWN", products: ["PUNKNOWN1"] },
        { code: "PF0TT10015", products: ["PF0TT10015C001"] },
        { code: "PD0TT20017", products: ["PD0TT20017U000"] },
        { code: "PDUNKNOWN", products: ["PD0TT29999U000"] },
    ],
    products: [
        { code: "PU0HT10003D001", price: 1500, currency: "TP", gift: true, monthly: false, items: ["T10003"] },
        { code: "PU0HT10003D007", price: 3500, currency: "TP", gift: true, monthly: false, items: ["T10003"] },
        { code: "PU0HT10003D030", price: 7000, currency: "TP", gift: true, monthly: false, items: ["T10003"] },
        { code: "PF0TT10015C001", price: 300, currency: "TP", gift: false, per_piece: true, items: ["T10015"] },
        { code: "PD0TT20017U000", price: 200, currency: "TP", gift: false, items: ["T20017"] },
    ],
    missions: [{ mission: 1, code: "PD0TT20017U000" }],
};

test("product codes and periods split into group, item and period", () => {
    assert.deepEqual(parseProductCode("PU0HT10003D007"), {
        code: "PU0HT10003D007", group: "PU0HT10003", item: "T10003", period: "D007",
        kind: "D", count: 7, seconds: 7 * 86400, uses: 0, permanent: false,
    });
    assert.equal(parseProductCode("PF0HT10015C001").item, "T10015");
    assert.equal(parseProductCode("PF0TT10021H003").seconds, 3 * 3600);
    assert.equal(parseProductCode("PI0TT90002U000").permanent, true);
    assert.deepEqual(parsePeriod("H006"), { period: "H006", kind: "H", count: 6, seconds: 21600, uses: 0, permanent: false });
    assert.equal(parsePeriod("C001").uses, 1);
    assert.equal(periodText("D030"), "30일");
    assert.equal(periodText("H003"), "3시간");
    assert.equal(periodText("C001"), "1회");
    assert.equal(periodText("U000"), "영구");
});

test("prices, numbers and a group's price range", () => {
    assert.equal(formatNumber(12700), "12,700");
    assert.equal(formatPrice(1500), "1,500 TP");
    assert.equal(formatPrice(5000, "WON"), "5,000원");
    assert.equal(formatPrice(5000, "HANCOIN"), "5,000원");
    assert.equal(listPriceText([{ price: 1500, currency: "TP" }]), "1,500 TP");
    assert.equal(listPriceText([{ price: 1500, currency: "TP" }, { price: 7000, currency: "TP" }]), "1,500 TP부터");
    assert.equal(listPriceText([{ price: 5500, currency: "TP", monthly: true }]), "월 5,500원");
});

test("boards split groups into pages and drop groups of unknown products", () => {
    const groups = boardGroups(goods, metadata, 0);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].code, "PU0HT10003");
    assert.equal(groups[0].name, "플러스방장");
    assert.equal(groups[0].itemCode, "T10003");
    assert.equal(groups[0].price, 1500);
    assert.equal(groups[0].priceText, "1,500 TP부터");
    assert.equal(groups[0].products.length, 3);
    assert.equal(groups[0].mission, NO_MISSION);

    const decorations = boardGroups(goods, { ...metadata, missionDone: [1] }, 2);
    assert.equal(decorations.length, 1);
    assert.equal(decorations[0].mission, 1);
    assert.equal(decorations[0].missionDone, true);
    assert.deepEqual(boardGroups(goods, metadata, 2)[0].missionDone, false);

    assert.equal(pageCount(0, ITEMS_PER_PAGE), 1);
    assert.equal(pageCount(16, ITEMS_PER_PAGE), 2);
    assert.deepEqual(pageSlice(Array.from({ length: 16 }, (_, i) => i), 1, ITEMS_PER_PAGE), [15]);
    const page = listPage(goods, metadata, 0, 5);
    assert.equal(page.page, 0);
    assert.equal(page.pages, 1);
    assert.equal(page.items[0].code, "PU0HT10003");
    assert.equal(findGroup(goods, metadata, "PF0TT10015").name, "해피큐브 해머");
});

test("tabs follow the ProductGroupData order of ShopDataList.xml, unknown groups last", () => {
    const ordered = {
        boards: [{ code: "BDT003", groups: ["PDUNKNOWN", "PD0TT20017", "PU0HT10003", "PM0HT10002"] }],
        groups: [
            { code: "PDUNKNOWN", products: ["PD0TT29999U000"] },
            { code: "PD0TT20017", products: ["PD0TT20017U000"] },
            { code: "PU0HT10003", products: ["PU0HT10003D001"] },
            { code: "PM0HT10002", products: ["PM0HT10002D030"] },
        ],
        products: [
            { code: "PD0TT29999U000", price: 1 },
            { code: "PD0TT20017U000", price: 200 },
            { code: "PU0HT10003D001", price: 1500 },
            { code: "PM0HT10002D030", price: 5500 },
        ],
        missions: [],
    };
    const testMeta = {
        groups: {
            PU0HT10003: { name: "플러스방장" },
            PM0HT10002: { name: "자유Club" },
            PD0TT20017: { name: "콤보" },
        },
    };
    assert.deepEqual(boardGroups(ordered, testMeta, 0).map((group) => group.code),
        ["PU0HT10003", "PM0HT10002", "PD0TT20017", "PDUNKNOWN"]);
    assert.deepEqual(listPage(ordered, testMeta, 0, 0).items.map((group) => group.code),
        ["PU0HT10003", "PM0HT10002", "PD0TT20017", "PDUNKNOWN"]);
});

test("buy window hides the coupon panel and centers a solo buy button", () => {
    assert.deepEqual(buyInfoLayout({ gift: false, coupons: [] }), {
        showCoupon: false, offsetY: 51, showSend: false, buyX: 130,
    });
    assert.deepEqual(buyInfoLayout({ gift: true }), {
        showCoupon: false, offsetY: 51, showSend: true, buyX: 88,
    });
    assert.deepEqual(buyInfoLayout({ gift: false, coupons: ["coupon1"] }), {
        showCoupon: true, offsetY: 0, showSend: false, buyX: 130,
    });
});

test("the colour markup of descriptions becomes lines of text", () => {
    const lines = parseMarkup("@S:11,B:false,C:707070#플러스방\\n@B:true,C:FF7B27#* 30일");
    assert.deepEqual(lines.map((line) => line.text), ["플러스방", "* 30일"]);
    assert.equal(lines[0].parts[0].color, "#707070");
    assert.equal(lines[0].parts[0].bold, false);
    assert.equal(lines[1].parts[0].color, "#FF7B27");
    assert.equal(lines[1].parts[0].bold, true);
    assert.equal(descriptionText("@C:707070#한 줄\\n@C:FF7B27#둘째 줄"), "한 줄\n둘째 줄");
    assert.deepEqual(parseMarkup("plain"), [{ text: "plain", parts: [{ text: "plain", color: null, bold: false, size: null }] }]);
});

test("dates, time left and statuses of items", () => {
    const then = new Date(2026, 0, 1, 9, 30, 0).getTime();
    assert.equal(parseDateMs("20260101093000"), then);
    assert.equal(parseDateMs("bad"), null);
    assert.equal(formatDate("20260101093000"), "2026.01.01");
    assert.equal(formatDateTime("20260101093000"), "2026.01.01 09:30");
    assert.equal(formatRemaining(7 * 86400000 + 3 * 3600000 + 500), "7일 3시간");
    assert.equal(formatRemaining(5 * 60000 + 2000), "5분 2초");
    assert.equal(formatRemaining(30500), "30초");
    const active = itemStatus({ code: "T10003", kind: "T", start: "20260101000000", end: "20260108123000" }, then);
    assert.equal(active.expired, false);
    assert.equal(active.durationText, "7일 3시간 0분 남음");
    assert.equal(active.limitText, "2026.01.01~01.08 12:30");
    const expired = itemStatus({ code: "T10003", kind: "T", end: "20251231235959" }, then);
    assert.equal(expired.expired, true);
    assert.equal(expired.durationText, "0일 0시간 0분 남음");
    const forever = itemStatus({ code: "T10003", kind: "T", start: "20260101000000",
        end: "20460101000000" }, then);
    assert.equal(forever.durationText, "무제한");
    assert.equal(forever.limitText, "무제한");
    const counted = itemStatus({ code: "T10015", kind: "C", count: 3 }, then);
    assert.equal(counted.expired, false);
    assert.equal(counted.durationText, "3회 남음");
    assert.equal(itemStatus({ code: "T10015", kind: "C", count: 0 }, then).expired, true);
});

test("inventory: items in use, exception gifts, hammers and points", () => {
    const now = new Date(2026, 0, 1, 0, 0, 0).getTime();
    const inventory = {
        items: { items: [
            { code: "T10003", kind: "T", start: "20260101000000", end: "20260104000000" },
            { code: "T10015", kind: "C", count: 4 },
            { code: "T10020", kind: "C", count: 1 },
            { code: "T10004", kind: "T", end: "20251201000000" },
        ] },
        emblems: { items: [{ code: "T20000", name: "게임등급" }, { code: "T20017", name: "(엠블럼)콤보로먹고사는" }], shown: "T20017", slots: 8 },
        titles: { items: [{ code: "T30004", name: "(호칭)콤보로먹고사는" }], shown: "", slots: 4 },
        gifts: { items: [
            { id: 11, code: "PF0HT10021H003", sender: "me", message: "ExceptionItem", received: "20260101000000" },
            { id: 12, code: "PF0HT10004D007", sender: "bob", message: "gift!", received: "20251231230000" },
        ] },
        points: [{ kind: "TP", amount: 9250 }, { kind: "HANCOIN", amount: 0 }],
    };
    assert.equal(activeItems(inventory, now).length, 3);
    assert.equal(hammerCount(inventory), 4);
    assert.equal(ownsItem(inventory, "T20017", now), true);
    assert.equal(ownsItem(inventory, "T10004", now), false);
    assert.equal(nicknameChangeAvailable(inventory, now), true);
    assert.equal(inventoryPoints(inventory), 9250);
    // A normal gift with the ExceptionItem message is not exceptional; the code prefix matters.
    inventory.gifts.items.push({ id: 13, code: "PF0HT10004D007", sender: "bob",
        message: "ExceptionItem", received: "20260101000000" });
    // Received more than 365 days ago: gone from both lists.
    inventory.gifts.items.push({ id: 14, code: "PF0HT10004D007", sender: "bob",
        message: "old", received: "20240101000000" });
    const exceptions = exceptionGifts(inventory, now);
    assert.equal(exceptions.length, 1);
    assert.equal(exceptions[0].id, 11);
    const giftView11 = giftView(exceptions[0], metadata, now);
    assert.equal(giftView11.exception, true);
    assert.equal(giftView11.duration, "365일 남음");
    assert.equal(giftView11.expDate, "2027.01.01");
    const gifts = giftsView(inventory, metadata, now);
    assert.equal(gifts.length, 2);
    assert.deepEqual(gifts.map((gift) => gift.id), [12, 13]);
    assert.equal(gifts[0].name, "T10004");
    assert.equal(gifts[0].exception, false);
    assert.equal(gifts[0].duration, "364일 남음");
    assert.equal(gifts[0].expRange, "2025.12.31~2026.12.31");
    assert.deepEqual(giftUseFields(gifts[0]), { id: 12, code: "PF0HT10004D007", period: "T10004" });
    const bigId = 1700000000123456789n;
    assert.equal(giftUseFields({ id: bigId, code: "PF0HT10021H003" }).id, bigId);
    assert.equal(inventoryNow({ now: "20260101000000" }), now);
    assert.equal(inventoryNow({}, now), now);
    assert.equal(itemName("T10003", metadata), "플러스방장");
    assert.equal(cleanDecorationName("(엠블럼)콤보로먹고사는"), "콤보로먹고사는");
});

test("clubs: state, next payment, payment rows and pages", () => {
    const membership = {
        club: { id: 1, code: "PM0HT10002D030", name: "자유Club", paid_by: "TP", price: 5500,
                discount: 500, state: 82, start: "20260101000000", end: "20260131000000" },
        payments: Array.from({ length: 5 }, (_, i) => ({
            id: i + 1, code: "PM0HT10002D030", name: "자유Club", paid_by: "TP", price: 5500,
            discount: 0, state: 89, start: `2026010${i + 1}000000`, end: `2026020${i + 1}000000`,
        })),
        next_payment: "20260131000000",
    };
    membership.credit = 1500;
    membership.payments.push({ id: 6, code: "PM0HT10002D030", name: "자유Club", paid_by: "TP",
        price: 5500, discount: 1100, state: 89, start: "20240101000000", end: "20240201000000" });
    const view = membershipView(membership, new Date(2026, 0, 15).getTime());
    assert.equal(view.leaving, true);
    assert.equal(view.active, false);
    assert.equal(view.endText, "2026.01.31");
    assert.equal(view.nextPaymentText, "2026.01.31 00:00");
    assert.equal(view.nextPaymentDateText, "2026.01.31");
    assert.equal(view.payments.length, 5);
    assert.equal(view.credit, 1500);
    assert.equal(view.payments[0].no, 1);
    assert.equal(view.payments[0].priceText, "5,500원");
    assert.equal(view.payments[0].durationText, "2026.01.05~02.05");
    const page = paymentPage(view, 1);
    assert.equal(page.pages, 2);
    assert.equal(page.rows.length, 1);
    assert.equal(paymentPage(view, 9).page, 1);
    const refunded = membershipView({ payments: [{ id: 1, code: "PM0HT10002D030", paid_by: "TP",
        price: 5500, discount: 1100, state: 89, start: "20260101000000", end: "20260201000000" }] },
        new Date(2026, 0, 15).getTime());
    assert.equal(refunded.payments[0].priceText, "4,400원");
    assert.equal(membershipState({ state: "Y" }), "Y");
    const none = membershipView({ payments: [] });
    assert.equal(none.club, null);
    assert.equal(none.stateText, "none");
});

test("buying: quantity, refunds of a club down to 100 TP, and the fields sent", () => {
    assert.equal(clampQuantity(0), 1);
    assert.equal(clampQuantity(99), 10);
    assert.equal(refundTotal([{ amount: 300 }, { amount: 200 }]), 500);
    const ticket = { code: "PF0TT10015C001", price: 300, currency: "TP", per_piece: true, gift: false, items: ["T10015"] };
    const normal = purchaseSummary({ product: ticket, quantity: 3, points: 1000 });
    assert.deepEqual({ ...normal, refunds: undefined }, {
        quantity: 3, unit: 300, subtotal: 900, discount: 0, total: 900, lack: 0,
        canAfford: true, currency: "TP", isClub: false, refunds: undefined, refunded: 0, credit: 0,
    });
    assert.equal(purchaseSummary({ product: ticket, quantity: 4, points: 1000 }).lack, 200);
    const club = { code: "PM0HT10002D030", price: 5500, monthly: true, currency: "TP", items: ["T10003"] };
    const joining = purchaseSummary({ product: club, quantity: 5, points: 5000,
        refunds: [{ code: "PU0HT10003D030", amount: 2000 }, { code: "PF0HT10004D030", amount: 1000 }] });
    assert.equal(joining.quantity, 1);
    assert.equal(joining.subtotal, 5500);
    assert.equal(joining.discount, 3000);
    assert.equal(joining.total, 2500);
    assert.equal(joining.lack, 0);
    assert.equal(purchaseSummary({ product: club, points: 0, refunds: [{ amount: 9999 }] }).total, 100);
    const credited = purchaseSummary({ product: club, points: 0, credit: 2000,
        refunds: [{ amount: 1000 }] });
    assert.equal(credited.discount, 1000);
    assert.equal(credited.total, 4500);
    assert.equal(purchaseSummary({ product: ticket, quantity: 1, points: 300, refunds: [{ amount: 999 }] }).total, 300);

    assert.equal(isExceptionProduct("PF0HT10021H003"), true);
    assert.equal(isExceptionProduct("PF0HT10021H003", true), false);
    assert.deepEqual(buyRequestFields({ code: "PF0HT10021H003", selfName: "me" }), {
        code: "PF0HT10021H003", quantity: 1, gift: 1, receiver: "me", message: EXCEPTION_ITEM_MESSAGE,
    });
    assert.deepEqual(buyRequestFields({ code: "PF0TT10015C001", quantity: 12, gift: false, selfName: "me" }), {
        code: "PF0TT10015C001", quantity: 10, gift: 0, receiver: "", message: "",
    });
    assert.deepEqual(buyRequestFields({ code: "PU0HT10003D007", gift: true, receiver: "bob", message: "hi" }), {
        code: "PU0HT10003D007", quantity: 1, gift: 1, receiver: "bob", message: "hi",
    });
});

test("refusals checked by the client before it asks the server", () => {
    const missionProductsMap = missionProducts(goods);
    const meta = { ...metadata, missionByItem: missionProductsMap.byItem,
                   missionByCode: missionProductsMap.byCode };
    const empty = { items: { items: [] }, emblems: { items: [] }, titles: { items: [] } };
    const rating = { code: "PF0HT10017C001", price: 3000, items: ["T10017"], permanent: false };
    assert.equal(localRefusal(rating, { grade: 21, points: 9999 }), "");
    assert.match(localRefusal(rating, { grade: 22, points: 9999 }), /등급/);
    const time = { code: "PF0HT10021H003", price: 100, items: ["T10021"] };
    assert.equal(localRefusal(time, { grade: 15, points: 999 }), "");
    assert.match(localRefusal(time, { grade: 16, points: 999 }), /초인/);
    const almighty = { code: "PD0TT30056U000", price: 200, items: ["T30056"] };
    assert.match(localRefusal(almighty, { grade: 24, points: 999, inventory: empty }), /절대신/);
    assert.equal(localRefusal(almighty, { grade: 25, points: 999, inventory: empty }), "");
    const never = { code: "PD0TT20054U000", price: 200, items: ["T20054"] };
    assert.match(localRefusal(never, { grade: 0, losses: 99, points: 999, inventory: empty }), /100패/);
    assert.equal(localRefusal(never, { grade: 0, losses: 100, points: 999, inventory: empty }), "");
    const emblem = { code: "PD0TT20017U000", price: 200, items: ["T20017"] };
    assert.match(localRefusal(emblem, { points: 999, inventory: empty, metadata: meta,
        missionDone: new Set() }), /미션/);
    assert.equal(localRefusal(emblem, { points: 999, inventory: empty, metadata: meta,
        missionDone: new Set([1]) }), "");
    const metaTyped = { ...meta, groups: { ...meta.groups, PD0TT20017: { type: "EMBLEM" } } };
    assert.match(localRefusal(emblem, { points: 999, metadata: metaTyped, missionDone: new Set([1]),
        inventory: { items: { items: [] }, emblems: { items: [{ code: "T20017" }], slots: 1 }, titles: { items: [] } } }),
        /빈 슬롯/);
    assert.equal(localRefusal(emblem, { points: 999, metadata: metaTyped, missionDone: new Set([1]),
        inventory: { items: { items: [] }, emblems: { items: [{ code: "T20017" }], slots: 4 }, titles: { items: [] } } }), "");
    const slot = { code: "PI0TT90002U000", price: 1000, items: ["T90002"] };
    assert.match(localRefusal(slot, { points: 9999, inventory: { emblems: { slots: 40, items: [] } } }), /40개/);
    assert.equal(localRefusal(slot, { points: 9999, inventory: { emblems: { slots: 4, items: [] } } }), "");
    const fakeGod = { code: "PD0TT30060U000", price: 99, items: ["T30060"] };
    assert.equal(localRefusal(fakeGod, { grade: 21, points: 999, inventory: empty }), "");
    assert.match(localRefusal(fakeGod, { grade: 22, points: 999, inventory: empty }), /신 등급 이하/);
    assert.match(localRefusal(ticketForTest(), { points: 100 }), /TP/);
    assert.equal(localRefusal(ticketForTest(), { points: 1000 }), "");
    assert.match(localRefusal(ticketForTest(), { points: 1000, gift: true, receiver: "bob" }), /선물/);
    const giftable = { ...ticketForTest(), gift: true };
    assert.match(localRefusal(giftable, { points: 1000, gift: true, receiver: "" }), /닉네임/);
    assert.equal(localRefusal(giftable, { points: 1000, gift: true, receiver: "bob", selfName: "me" }), "");
    assert.match(localRefusal({ ...time, gift: true }, { grade: 0, points: 999,
        gift: true, receiver: "bob", selfName: "me" }), /선물이 불가능/);
    const metaSex = { ...metaTyped, groups: { ...metaTyped.groups,
        PD0TT20017: { type: "EMBLEM", sex: "M" } } };
    assert.equal(localRefusal(emblem, { points: 999, metadata: metaSex, missionDone: new Set([1]),
        gender: "M", inventory: { items: { items: [] }, emblems: { items: [{ code: "T20017" }],
            slots: 1 }, titles: { items: [] } } }), "");
    assert.equal(receiverCheck({ result: 0 }).ok, true);
    assert.equal(receiverCheck({ result: 1 }).ok, false);
});

function ticketForTest() {
    return { code: "PF0TT10015C001", price: 300, per_piece: true, items: ["T10015"] };
}

test("buy results show the item or its emblem or title, and happy cubes need a hammer", () => {
    const result = buyResultView({ code: "PD0TT20017U000", quantity: 1, gift: 0, result: 0, status: "C" }, metadata);
    assert.equal(result.ok, true);
    assert.equal(result.kind, "emblem");
    assert.equal(result.name, "(엠블럼)콤보로먹고사는");
    assert.equal(buyResultView({ code: "PU0HT10003D007", result: 1, status: "" }, metadata).ok, false);
    assert.equal(buyResultView({ code: "PU0HT10003D007", result: 0, status: "R" }, metadata).ok, false);
    assert.equal(buyResultView({ code: "PD0TT30004U000", result: 0, status: "C" }, { ...metadata, items: { T30004: { name: "(호칭)콤보로먹고사는" } } }).kind, "title");
    assert.deepEqual(cubeView(2, { items: { items: [{ code: "T10015", kind: "C", count: 1 }] } }), {
        cubes: 2, hammers: 1, canOpen: true, state: "ready",
    });
    assert.equal(cubeView(2, { items: { items: [] } }).state, "no-hammer");
    assert.equal(cubeView(0, { items: { items: [{ code: "T10015", kind: "C", count: 5 }] } }).state, "no-cube");
    assert.equal(prizeName("PF0FT10004D001", "", metadata), "T10004");
});

test("emblems and titles: which are owned, equipped and may be thrown away", () => {
    const inventory = {
        items: { items: [] },
        emblems: { items: [{ code: "T20000", name: "게임등급" }, { code: "T20017", name: "(엠블럼)콤보로먹고사는" }], shown: "T20017", slots: 8 },
        titles: { items: [{ code: "T30004", name: "(호칭)콤보로먹고사는" }], shown: "", slots: 4 },
    };
    const emblems = decorationItems(inventory, "emblems");
    assert.equal(emblems.slots, 8);
    assert.equal(canWearDecoration("emblems", "T20017", emblems), true);
    assert.equal(canWearDecoration("emblems", "T29999", emblems), false);
    assert.equal(canWearDecoration("emblems", GRADE_EMBLEM, emblems), true);
    assert.deepEqual(wearFields("emblems", "T20000", { emblem: "T20017", title: "T30004" }), { emblem: "T20000", title: "T30004" });
    const titles = decorationItems(inventory, "titles");
    assert.equal(canWearDecoration("titles", "", titles), true);
    assert.equal(canWearDecoration("titles", "T30004", titles), true);
    assert.equal(canWearDecoration("titles", "T39999", titles), false);
    assert.deepEqual(wearFields("titles", "", { emblem: "T20017", title: "T30004" }), { emblem: "T20017", title: "" });
    assert.equal(canDeleteDecoration("emblems", GRADE_EMBLEM), false);
    assert.equal(canDeleteDecoration("emblems", "T20017"), true);
    assert.equal(canDeleteDecoration("titles", "T30004"), true);
    assert.equal(deleteMessageName("emblems"), "Channel_RequestDeleteEmblemToS");
    assert.equal(deleteMessageName("titles"), "Channel_RequestDeleteAliasToS");
    const paged = decorationsPage({ items: Array.from({ length: 10 }, (_, i) => ({ code: `T${i}` })) }, "emblems", 1);
    assert.equal(paged.pages, 2);
    assert.equal(paged.rows.length, 2);
    assert.equal(decorationsPage({ items: Array.from({ length: 9 }, (_, i) => ({ code: `T${i}` })) }, "titles", 1).rows.length, 2);
    assert.equal(TITLES_PER_PAGE, 7);
    assert.equal(EMBLEMS_PER_PAGE, 8);
});

test("missions filter the hidden numbers, count and page, and feed the shop's mission check", () => {
    const missions = [1, 16, 2, 24, 3, 4].map((mission) => ({
        mission, text: `m${mission}`, hint: "", stars: 2, benefit: { emblem: `T2001${mission}`, title: `T3000${mission}` },
    }));
    const states = [
        { mission: 1, progress: "12콤보", state: 99 },
        { mission: 2, progress: "3콤보", state: 10 },
        { mission: 3, progress: "5승", state: 10 },
        { mission: 4, progress: "hidden", state: 5 },
    ];
    const rows = missionRows(missions, states);
    assert.deepEqual(rows.map((row) => row.mission), [1, 2, 3]);
    assert.equal(rows[0].done, true);
    assert.equal(rows[1].progress, "3콤보");
    assert.deepEqual(missionCounts(rows), { total: 3, done: 1, active: 2 });
    const page = missionPage(Array.from({ length: 12 }, (_, i) => ({ mission: i })), 2);
    assert.equal(MISSIONS_PER_PAGE, 5);
    assert.equal(page.pages, 3);
    assert.equal(page.rows.length, 2);
    assert.deepEqual(missionProducts(goods), {
        byCode: { PD0TT20017U000: 1 },
        byItem: { T20017: 1 },
    });
});

test("the player's summary and the payout pages have their places", () => {
    const now = new Date(2026, 0, 1, 0, 0, 0).getTime();
    const inventory = {
        items: { items: [{ code: "T10015", kind: "C", count: 2 }] },
        emblems: { items: [{ code: "T20000" }], shown: "T20000", slots: 4 },
        titles: { items: [], shown: "", slots: 4 },
        points: [{ kind: "TP", amount: 12700 }],
    };
    const summary = ownSummary({
        member: { member: "alice", grade_name: "중수(하)", grade: 4, rating: 8900, title: "T30004" },
        profile: { title: "T30004" }, inventory, points: 12700, cubes: 73, nowMs: now,
        titles: new Map([["T30004", "(호칭)콤보로먹고사는"]]),
    });
    assert.equal(summary.name, "alice");
    assert.equal(summary.title, "[콤보로먹고사는]");
    assert.equal(summary.points, "12,700 TP");
    assert.equal(summary.hammers, 2);
    assert.equal(summary.cubes, 73);
    assert.equal(summary.emblems.shown, "T20000");
    assert.equal(PAYMENT_ROWS, 4);
    assert.equal(HAMMER_GROUP, "PF0TT10015");
});
