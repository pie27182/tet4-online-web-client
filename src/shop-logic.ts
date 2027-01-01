// What the shop, My Items, the emblems, titles and missions work out: prices, periods, dates,
// pages, purchase sums and refusals. Everything here is pure, so that Node tests can call it.

export const ITEMS_PER_PAGE = 15;              // ts_shop_itemelem_panel copies, 0x506430
export const PAYMENT_ROWS = 4;                 // paylist_txt_panel_0 .. _3
export const EMBLEMS_PER_PAGE = 8;             // 4 x 2 in list_emblem
export const TITLES_PER_PAGE = 7;              // list_called, 7 rows
export const MISSIONS_PER_PAGE = 5;            // listitem_mission, 5 rows
export const USING_ROWS = 8;                   // 8 rows of 50 px in a 400 px panel
export const GIFT_ROWS = 8;
export const HAMMER_ROWS = 8;
export const MAX_QUANTITY = 10;
export const CLUB_LEAST = 100;                 // the least that a club costs after refunds
export const NO_MISSION = 0xFFFFFFFF;
export const HIDDEN_MISSIONS = new Set([16, 17, 18, 19, 24]);   // the client's list leaves them out
export const GRADE_EMBLEM = "T20000";
export const HAMMER = "T10015";
export const NICKNAME_CHANGE = "T10020";
export const EXCEPTION_ITEM_MESSAGE = "ExceptionItem";
export const HAMMER_GROUP = "PF0TT10015";
export const CLUB_GROUPS = ["PM0HT10001", "PM0HT10002"];
export const SHOP_TABS = [
    "ts_shop_tabbtn_ticketitem", "ts_shop_tabbtn_skillitem", "ts_shop_tabbtn_emblem",
];
export const MYITEM_TABS = [
    "ts_myitem_tabbtn_usingitem", "ts_myitem_tabbtn_autopayitem",
    "ts_myitem_tabbtn_gift",
];
export const PRODUCT_RADIOS = [
    "ts_buyinfo_btn_product_0", "ts_buyinfo_btn_product_1", "ts_buyinfo_btn_product_2",
];
export const BUYINFO_COUPON_HEIGHT = 51;      // ts_buyinfo_panel_coupon 317 x 51

const DAY = 86400, HOUR = 3600;

// ---- Products and their periods

/** PU0HT10003D007: the group PU0HT10003, the item T10003 and the period D007. */
export function parseProductCode(code = "") {
    const group = code.slice(0, 10), period = code.slice(10);
    return { code, group, item: "T" + code.slice(5, 10), period, ...parsePeriod(period) };
}

export function parsePeriod(period = "") {
    const kind = period.slice(0, 1), count = Number(period.slice(1)) || 0;
    const seconds = kind === "D" ? count * DAY : kind === "H" ? count * HOUR : 0;
    const uses = kind === "C" ? count : 0;
    return { period, kind, count, seconds, uses, permanent: !seconds && !uses };
}

/** The length that a period code stands for, as the shop writes it. */
export function periodText(period = "") {
    const { kind, count } = typeof period === "string" ? parsePeriod(period) : period;
    if (!count) return "영구";
    if (kind === "D") return `${count}일`;
    if (kind === "H") return `${count}시간`;
    if (kind === "C") return `${count}회`;
    return "";
}

/** The period of a product, or the name that ShopDataList.xml has for it. */
export function productPeriodName(product, metadata) {
    return metadata?.products?.[product?.code]?.name || periodText(parseProductCode(product?.code).period);
}

export function formatNumber(value) {
    return Number(value || 0).toLocaleString("en-US");
}

export function formatPrice(amount, currency = "TP") {
    // 0x563a10: TP has the TP formatter; HANCOIN and WON both use the WON formatter.
    if (currency === "TP") return `${formatNumber(amount)} TP`;
    if (!currency || currency === "WON" || currency === "HANCOIN")
        return `${formatNumber(amount)}원`;
    return `${formatNumber(amount)} ${currency}`;
}

export function listPriceText(products) {
    if (!products?.length) return "";
    const product = products[0];
    if (product.monthly) return `월 ${formatPrice(product.price, "WON")}`;
    return formatPrice(product.price, product.currency || "TP") +
        (products.length > 1 ? "부터" : "");
}

/** The boards' groups with their products, leaving out groups with no product the client knows. */
export function boardGroups(goods: any, metadata: any, boardIndex: number) {
    const board = goods?.boards?.[boardIndex];
    if (!board) return [];
    const groups = new Map((goods.groups ?? []).map((group) => [group.code, group]));
    const products = new Map((goods.products ?? []).map((product) => [product.code, product]));
    const missions = new Map((goods.missions ?? []).map((each) => [
        parseProductCode(each.code).group, Number(each.mission)]));
    const done = new Set((metadata?.missionDone ?? []).map(Number));
    // The client sorts each tab by the group's ProductGroupData order in
    // ShopDataList.xml (FUN_00514ee0 / FUN_0051c510); groups absent from the
    // XML keep the 0x7fffffff index and follow the known ones.
    const order = new Map<string, number>(
        Object.keys(metadata?.groups ?? {}).map((code, index) => [code, index]));
    const rank = (code: string) => order.get(code) ?? 0x7fffffff;
    const result = [];
    for (const code of (board.groups ?? []) as string[]) {
        const group: any = groups.get(code);
        if (!group) continue;
        const known = ((group.products ?? []) as string[]).map((product) => products.get(product)).filter(Boolean) as any[];
        if (!known.length) continue;             // the client drops a group of unknown products
        const info: any = metadata?.groups?.[code] ?? {};
        const itemCode = "T" + code.slice(5, 10);
        const itemInfo: any = metadata?.items?.[itemCode] ?? {};
        const mission = missions.has(code) ? missions.get(code) : NO_MISSION;
        result.push({
            ...group,
            code,
            name: info.name || itemInfo.name || group.name || itemCode,
            description: info.description || itemInfo.description || "",
            tooltip: info.tooltip || "",
            complete: info.complete || "",
            icon: info.icon || itemInfo.icon || "",
            buyInfoMsg: info.buyInfoMsg || "",
            buyInfoCheckMsg: info.buyInfoCheckMsg || "",
            expiration: info.expiration || "",
            comment: info.comment || itemInfo.comment || "",
            type: info.type || "",
            itemCode,
            products: known,
            price: Math.min(...known.map((product) => Number(product.price) || 0)),
            priceText: listPriceText(known),
            mission,
            missionDone: mission !== NO_MISSION && done.has(mission),
        });
    }
    return result.sort((one, other) => rank(one.code) - rank(other.code));
}

export function pageCount(count, size) {
    return Math.max(1, Math.ceil(Math.max(count, 0) / size));
}

export function clampPage(page, count, size) {
    return Math.min(Math.max(0, Math.trunc(page) || 0), pageCount(count, size) - 1);
}

export function pageSlice(items, page, size) {
    const last = pageCount(items.length, size) - 1;
    const at = Math.min(Math.max(0, Math.trunc(page) || 0), last);
    return items.slice(at * size, at * size + size);
}

/** The shop list of one tab and one page (15 elems). */
export function listPage(goods, metadata, boardIndex, page) {
    const groups = boardGroups(goods, metadata, boardIndex);
    const pages = pageCount(groups.length, ITEMS_PER_PAGE);
    const at = Math.min(Math.max(0, Math.trunc(page) || 0), pages - 1);
    return {
        groups, page: at, pages,
        items: groups.slice(at * ITEMS_PER_PAGE, at * ITEMS_PER_PAGE + ITEMS_PER_PAGE),
    };
}

export function groupFor(goods, metadata, boardIndex, groupCode) {
    return boardGroups(goods, metadata, boardIndex).find((group) => group.code === groupCode) ??
        findGroup(goods, metadata, groupCode);
}

export function findGroup(goods, metadata, groupCode) {
    const group = (goods?.groups ?? []).find((each) => each.code === groupCode);
    if (!group) return null;
    const products = new Map((goods.products ?? []).map((product) => [product.code, product]));
    const known = (group.products ?? []).map((code) => products.get(code)).filter(Boolean);
    const info = metadata?.groups?.[groupCode] ?? {};
    const itemCode = "T" + groupCode.slice(5, 10);
    const itemInfo = metadata?.items?.[itemCode] ?? {};
    return {
        ...group, code: groupCode,
        name: info.name || itemInfo.name || group.name || itemCode,
        description: info.description || itemInfo.description || "",
        tooltip: info.tooltip || "",
        complete: info.complete || "",
        icon: info.icon || itemInfo.icon || "",
        buyInfoMsg: info.buyInfoMsg || "",
        buyInfoCheckMsg: info.buyInfoCheckMsg || "",
        expiration: info.expiration || "",
        comment: info.comment || itemInfo.comment || "",
        type: info.type || "",
        mission: NO_MISSION, missionDone: false,
        products: known, price: Math.min(...known.map((product) => Number(product.price) || 0)),
        priceText: listPriceText(known),
    };
}

// ---- Dates, time left and the markup of the descriptions

export function inventoryNow(inventory, fallback = Date.now()) {
    return parseDateMs(inventory?.now) ?? fallback;
}

export function parseDateMs(text) {
    if (!text || !/^\d{14}$/.test(String(text))) return null;
    const digits = String(text);
    const date = new Date(
        Number(digits.slice(0, 4)), Number(digits.slice(4, 6)) - 1, Number(digits.slice(6, 8)),
        Number(digits.slice(8, 10)), Number(digits.slice(10, 12)), Number(digits.slice(12, 14)));
    return Number.isNaN(date.getTime()) ? null : date.getTime();
}

export function formatDateMs(ms) {
    if (ms == null) return "";
    const date = new Date(ms), pad = (value) => String(value).padStart(2, "0");
    return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`;
}

export function formatDateTimeMs(ms) {
    if (ms == null) return "";
    const date = new Date(ms), pad = (value) => String(value).padStart(2, "0");
    return `${formatDateMs(ms)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatDate(text) {
    return formatDateMs(parseDateMs(text));
}

export function formatDateTime(text) {
    return formatDateTimeMs(parseDateMs(text));
}

/** "7일 3시간", "5분 2초", "30초". */
export function formatRemaining(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const days = Math.floor(total / DAY), hours = Math.floor(total % DAY / HOUR);
    const minutes = Math.floor(total % HOUR / 60), seconds = total % 60;
    if (days > 0) return `${days}일 ${hours}시간`;
    if (hours > 0) return `${hours}시간 ${minutes}분`;
    if (minutes > 0) return `${minutes}분 ${seconds}초`;
    return `${seconds}초`;
}

/** The part of a description before the colours: @S:11,B:true,C:707070#text\n@B:false#... */
export function parseMarkup(input = "", fallback = { color: null, bold: false, size: null }) {
    const lines = [[]];
    let color = fallback.color, bold = fallback.bold, size = fallback.size;
    const push = (text) => {
        if (!text) return;
        const parts = String(text).split(/\\n|\r?\n/);
        parts.forEach((part, index) => {
            if (index) lines.push([]);
            if (part) lines[lines.length - 1].push({ text: part, color, bold, size });
        });
    };
    const tag = /@([^@#]*)#/g;
    let last = 0, match;
    while ((match = tag.exec(String(input)))) {
        push(String(input).slice(last, match.index));
        for (const field of match[1].split(",")) {
            const [key, value] = field.split(":").map((each) => each?.trim());
            if (key === "C" && value) color = `#${value.replace(/^#/, "")}`;
            else if (key === "B") bold = value === "true";
            else if (key === "S" && value) size = Number(value) || size;
        }
        last = tag.lastIndex;
    }
    push(String(input).slice(last));
    return lines.map((parts) => ({ text: parts.map((part) => part.text).join(""), parts }));
}

export function descriptionText(input, fallback) {
    return parseMarkup(input, fallback).map((line) => line.text).join("\n");
}

// ---- Inventory: items in use, gifts, clubs

const pad2 = (value) => String(value).padStart(2, "0");
const clockText = (ms) => {
    const date = new Date(ms);
    return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
};

export function itemStatus(item, nowMs = Date.now()) {
    const kind = String(item?.kind || "").toUpperCase();
    const count = Number(item?.count) || 0;
    if (kind === "C") {
        return { kind, count, expired: count <= 0, remaining: null,
                 durationText: `${count}회 남음`, limitText: "", endMs: null };
    }
    const endMs = parseDateMs(item?.end);
    const startMs = parseDateMs(item?.start);
    const remaining = endMs == null ? null : endMs - nowMs;
    const expired = endMs != null && remaining <= 0;
    if (endMs == null) {
        return { kind, count, endMs: null, remaining, expired: false,
                 durationText: "", limitText: "" };
    }
    const totalSeconds = Math.max(0, Math.floor((remaining ?? 0) / 1000));
    const days = Math.floor(totalSeconds / DAY);
    const hours = Math.floor(totalSeconds % DAY / HOUR);
    const minutes = Math.floor(totalSeconds % HOUR / 60);
    if (days >= 3651) {
        // 0x509030 / 0x509140: beyond 3650 days the item is shown as unlimited.
        return { kind, count, endMs, remaining, expired,
                 durationText: "무제한", limitText: "무제한" };
    }
    const durationText = `${days}일 ${hours}시간 ${minutes}분 남음`;
    let limitText = "";
    if (startMs != null) {
        const start = new Date(startMs), end = new Date(endMs);
        const endText = start.getFullYear() === end.getFullYear()
            ? `${pad2(end.getMonth() + 1)}.${pad2(end.getDate())} ${clockText(endMs)}`
            : `${formatDateMs(endMs)} ${clockText(endMs)}`;
        limitText = `${formatDateMs(startMs)}~${endText}`;
    }
    return { kind, count, endMs, remaining, expired, durationText, limitText };
}

export function isActiveItem(item, nowMs = Date.now()) {
    return !itemStatus(item, nowMs).expired;
}

export function inventoryItems(inventory) {
    return inventory?.items?.items ?? [];
}

export function activeItems(inventory, nowMs = Date.now()) {
    return inventoryItems(inventory).filter((item) => isActiveItem(item, nowMs));
}

export function inventoryGifts(inventory) {
    return inventory?.gifts?.items ?? [];
}

export const GIFT_LIFETIME_MS = 365 * DAY * 1000;     // 0x1e13380 seconds (FUN_005053b0)

export function isExceptionGift(gift) {
    const code = String(gift?.code ?? "");
    return (code.startsWith("PF0HT10021") || code.startsWith("PF0HT10022")) &&
        gift?.message === EXCEPTION_ITEM_MESSAGE;
}

export function giftExpMs(gift) {
    const received = parseDateMs(gift?.received);
    return received == null ? null : received + GIFT_LIFETIME_MS;
}

export function giftRemainingMs(gift, nowMs = Date.now()) {
    const expMs = giftExpMs(gift);
    return expMs == null ? null : expMs - nowMs;
}

const giftActive = (gift, nowMs) => {
    const remaining = giftRemainingMs(gift, nowMs);
    return remaining == null || remaining > 0;
};

export function exceptionGifts(inventory, nowMs = Date.now()) {
    return inventoryGifts(inventory).filter((gift) => isExceptionGift(gift) && giftActive(gift, nowMs));
}

export function hammerCount(inventory, nowMs = Date.now()) {
    let count = 0;
    for (const item of activeItems(inventory, nowMs)) {
        if (item.code === HAMMER) count += Number(item.count) || 0;
    }
    return count;
}

export function ownsItem(inventory, code, nowMs = Date.now()) {
    return activeItems(inventory, nowMs).some((item) => item.code === code) ||
        (inventory?.emblems?.items ?? []).some((item) => item.code === code) ||
        (inventory?.titles?.items ?? []).some((item) => item.code === code);
}

export function nicknameChangeAvailable(inventory, nowMs = Date.now()) {
    const item = activeItems(inventory, nowMs).find((each) => each.code === NICKNAME_CHANGE);
    return !!item && (Number(item.count) || 0) > 0;
}

export function inventoryPoints(inventory, kind = "TP") {
    const point = (inventory?.points ?? []).find((each) => each.kind === kind);
    return Number(point?.amount) || 0;
}

export function itemName(code, metadata, fallback = "") {
    const item = metadata?.items?.[code];
    return cleanDecorationName(item?.name) || fallback || code;
}

/** "(엠블럼)2009신인상수상자" and "(호칭)..." are written without the kind in the windows. */
export function cleanDecorationName(name = "") {
    return String(name).replace(/^\((?:엠블럼|호칭)\)\s*/, "").trim();
}

export function itemIcon(code, metadata) {
    return metadata?.items?.[code]?.icon || metadata?.items?.[code]?.icon_s || "";
}

/** Where a gift's picture and duration come from. Every gift lives 365 days (FUN_005053b0). */
export function giftView(gift, metadata, nowMs = Date.now()) {
    const parsed = parseProductCode(gift.code);
    const info = metadata?.groups?.[parsed.group] ?? metadata?.items?.[parsed.item] ?? {};
    const groupName = metadata?.groups?.[parsed.group]?.name || metadata?.items?.[parsed.item]?.name ||
        gift.name || parsed.item || gift.code;
    const receivedMs = parseDateMs(gift.received);
    const expMs = receivedMs == null ? null : receivedMs + GIFT_LIFETIME_MS;
    const exception = isExceptionGift(gift);
    const remaining = expMs == null ? null : expMs - nowMs;
    const totalSeconds = Math.max(0, Math.floor((remaining ?? 0) / 1000));
    const days = Math.floor(totalSeconds / DAY);
    const duration = expMs == null ? "" : `${days}일 남음`;
    const expRange = receivedMs != null && expMs != null
        ? `${formatDateMs(receivedMs)}~${formatDateMs(expMs)}` : "";
    return {
        ...gift,
        name: groupName,
        period: parsed.period,
        duration,
        usingDuration: duration,
        usingLimit: expRange,
        expDate: expMs == null ? "" : formatDateMs(expMs),
        expRange,
        expMs,
        receivedMs,
        remainingMs: remaining,
        exception,
        icon: info.icon || itemIcon(parsed.item, metadata),
        description: info.description || "",
        comment: exception ? "" : (info.comment || metadata?.items?.[parsed.item]?.comment || ""),
    };
}

export function giftsView(inventory, metadata, nowMs = Date.now()) {
    // FUN_00525ee0: the Gift tab has only non-exception gifts, in packet order, and drops expired ones.
    return inventoryGifts(inventory)
        .filter((gift) => !isExceptionGift(gift) && giftActive(gift, nowMs))
        .map((gift) => giftView(gift, metadata, nowMs));
}

/** The fields of Shop_RequestUseGiftToS: code and the gift's name (FUN_005055e0). */
/** The question before a gift is used (0x5236e0), or the refusal that stands in its place. The items
 *  that double the rating have a name and texts of their own. */
export function giftQuestion(gift, { used = false, refused = false } = {}) {
    const rating = isExceptionGift(gift);
    const name = `${MARKED}${rating ? "지금부터내공타임" : gift.name}${PLAIN}`;
    if (rating && refused)
        return `${name}의 아이템사용이 불가능합니다.\n@S:11,B:false,C:DD0000#초인 등급 미만${SMALL}만 사용이 가능합니다.`;
    return (used ? `${name}은(는) 이미 사용 중 입니다. 추가로 사용하시겠습니까?\n${SMALL}`
        : `${name}을(를) 사용하시겠습니까?\n${SMALL}`) + (rating
        ? `${used ? "추가로 사용하게 되면 이어서 추가 " : "지금 사용하게 되시면 앞으로 "}${gift.period}동안 내공을 2배로 획득하실 수 있습니다.`
        : used ? "이미 사용 중인 아이템을 중복 사용하면 유효기간/횟수가 연장됩니다."
            : "사용 중인 선물은 <내아이템 현황> 탭에서 확인 하실 수 있습니다.");
}

export function giftUseFields(gift) {
    return { id: gift?.id ?? 0, code: gift?.code ?? "", period: gift?.name ?? "" };
}

export function membershipState(payment) {
    if (typeof payment?.state === "number") return String.fromCharCode(payment.state);
    return String(payment?.state ?? "");
}

function paymentDuration(startText, endText) {
    const startMs = parseDateMs(startText), endMs = parseDateMs(endText);
    if (startMs == null || endMs == null) {
        return `${formatDate(startText)}~${formatDate(endText)}`;
    }
    const start = new Date(startMs), end = new Date(endMs);
    const endPart = start.getFullYear() === end.getFullYear()
        ? `${pad2(end.getMonth() + 1)}.${pad2(end.getDate())}`
        : formatDateMs(endMs);
    return `${formatDateMs(startMs)}~${endPart}`;
}

export function membershipView(membership: any = {}, nowMs = Date.now()) {
    const payments = (membership?.payments ?? []).filter((payment) => {
        const startMs = parseDateMs(payment.start);
        return startMs == null || nowMs - startMs < GIFT_LIFETIME_MS;
    });
    const clubInfo = membership?.club && membership.club.code ? membership.club : null;
    const club = clubInfo ? { ...clubInfo, state: membershipState(clubInfo) } : null;
    const nextMs = parseDateMs(membership?.next_payment) ?? (club ? parseDateMs(club.end) : null);
    return {
        club,
        leaving: club?.state === "R",
        active: !!club && club.state !== "R",
        stateText: !club ? "none" : club.state === "R" ? "leaving" : "active",
        startText: club ? formatDate(club.start) : "",
        endText: club ? formatDate(club.end) : "",
        nextPaymentText: nextMs == null ? "" : formatDateTimeMs(nextMs),
        nextPaymentDateText: nextMs == null ? "" : formatDateMs(nextMs),
        credit: Number(membership?.credit) || 0,
        payments: payments.slice().reverse().map((payment, index) => {
            const price = (Number(payment.price) || 0) - (Number(payment.discount) || 0);
            return {
                ...payment,
                state: membershipState(payment),
                no: index + 1,
                dateText: formatDate(payment.start),
                priceText: formatPrice(price, "WON"),
                durationText: paymentDuration(payment.start, payment.end),
            };
        }),
    };
}

export function paymentPage(view, page) {
    const pages = pageCount(view.payments.length, PAYMENT_ROWS);
    const at = clampPage(page, view.payments.length, PAYMENT_ROWS);
    return { page: at, pages, rows: view.payments.slice(at * PAYMENT_ROWS, at * PAYMENT_ROWS + PAYMENT_ROWS) };
}

// ---- Buying

/** goods.missions, by the item code and by the product code, for the mission checks. */
export function missionProducts(goods) {
    const byItem = {}, byCode = {};
    for (const each of goods?.missions ?? []) {
        const mission = Number(each.mission), code = each.code ?? "";
        byCode[code] = mission;
        byItem[parseProductCode(code).item] = mission;
    }
    return { byItem, byCode };
}

export function clampQuantity(quantity) {
    return Math.min(MAX_QUANTITY, Math.max(1, Math.trunc(Number(quantity) || 1)));
}

export function refundTotal(refunds = []) {
    return (refunds ?? []).reduce((sum, each) => sum + (Number(each.amount) || 0), 0);
}

/** What a purchase costs: price times quantity, less the refunds of a club, down to 100. */
export function purchaseSummary({ product, quantity = 1, points = 0, refunds = [], credit = 0 }) {
    const qty = product?.monthly ? 1 : clampQuantity(quantity);
    const unit = Number(product?.price) || 0;
    const subtotal = unit * qty;
    const refunded = refundTotal(refunds);
    // 0x546c90: the summary starts with its own discount at zero and only subtracts refunds.
    const discount = product?.monthly
        ? Math.min(refunded, Math.max(subtotal - CLUB_LEAST, 0)) : 0;
    const total = Math.max(subtotal - discount, 0);
    const lack = Math.max(total - (Number(points) || 0), 0);
    return {
        quantity: qty, unit, subtotal, discount, total, lack, canAfford: lack === 0,
        currency: product?.currency || "TP", isClub: !!product?.monthly, refunds: refunds ?? [],
        refunded, credit: Number(credit) || 0,
    };
}

export function isExceptionProduct(code = "", gift = false) {
    return !gift && (code.startsWith("PF0HT10021") || code.startsWith("PF0HT10022"));
}

/** The fields of Shop_ReqBuyProductToS. T10021 and T10022 are bought as a gift to oneself. */
export function buyRequestFields({ code, quantity = 1, gift = false, receiver = "", message = "",
                                    selfName = "" }) {
    if (isExceptionProduct(code, gift)) {
        return { code, quantity: 1, gift: 1, receiver: selfName, message: EXCEPTION_ITEM_MESSAGE };
    }
    return {
        code, quantity: clampQuantity(quantity), gift: gift ? 1 : 0,
        receiver: gift ? receiver : "", message: gift ? message : "",
    };
}

export function needsQuantity(product) {
    return !!product?.per_piece;
}

/**
 * The buy window's layout: the coupon panel only shows when the product has
 * coupons; otherwise the total and bottom panels move up by its height
 * (FUN_0054b2e0). The send button only shows for giftable products, and the
 * buy button is centered when it stands alone (FUN_0054bf90).
 */
export function buyInfoLayout(product, couponHeight = BUYINFO_COUPON_HEIGHT) {
    const coupons = Array.isArray(product?.coupons) && product.coupons.length > 0;
    const gift = !!product?.gift;
    return {
        showCoupon: coupons,
        offsetY: coupons ? 0 : couponHeight,
        showSend: gift,
        buyX: gift ? 88 : 129,
    };
}

export function isClub(product) {
    return !!product?.monthly;
}

/** What the client itself refuses before it asks the server (shop::WordRefusal). */
export function localRefusal(product, {
    grade = 0, losses = 0, inventory = null, points = 0, metadata = null,
    missionDone = new Set(), quantity = 1, gender = "",
} = {}) {
    if (!product) return "존재하지 않는 상품입니다.";
    const parsed = parseProductCode(product.code);
    const items = product.items?.length ? product.items : [parsed.item];
    const DEMON = 21, SUPERMAN = 16, GOD = 25;      // grades of rules/rating.py
    const group = parsed.group;
    const has = (code) => items.includes(code) || group === code;
    if ((has("T10017") || has("T10018")) && grade > DEMON)
        return "마왕 이하의 등급에서만 구매할 수 있습니다.";
    if (has("T30060") && grade > DEMON)
        return "신 등급 이하에서만 구매할 수 있습니다.";
    if ((has("T10021") || has("T10022")) && grade >= SUPERMAN)
        return "초인 등급 미만에서만 구매할 수 있습니다.";
    if ((has("T20053") || has("T30056")) && grade !== GOD)
        return "절대신 등급에서만 구매할 수 있습니다.";
    if (has("T20054") && losses < 100)
        return "100패 이상만 구매할 수 있습니다.";
    if (has("T90002") || has("T90003")) {
        const shelf = has("T90002") ? inventory?.emblems : inventory?.titles;
        if (!shelf || shelf.slots == null)
            return "아직 내 아이템 정보가 업데이트되지 않았습니다.";
        if (Number(shelf.slots) >= 40) {
            return has("T90002")
                ? "이미 40개의 엠블럼 인벤토리 슬롯을 보유 중 입니다.\n슬롯은 최대 40개까지만 보유할 수 있습니다."
                : "이미 40개의 호칭 인벤토리 슬롯을 보유 중 입니다.\n슬롯은 최대 40개까지만 보유할 수 있습니다.";
        }
        return "";
    }
    const constraint = metadata?.groups?.[group]?.sex || product.sex;
    if (constraint && gender && constraint !== gender) {
        return gender === "F" ? "여성 유저는 구입하실 수 없습니다." : "남성 유저는 구입하실 수 없습니다.";
    }
    const missions = [metadata?.missionByCode?.[product.code], ...items.map(
        (code) => metadata?.missionByItem?.[code])].filter((mission) => mission != null);
    if (missions.some((mission) => !missionDone.has(Number(mission))))
        return "아직 미션을 달성하지 않아 구매할 수 없습니다.";
    // 0x543d20: a product with a Sex constraint leaves before the generic slot check.
    if (!constraint && inventory) {
        const kind = metadata?.groups?.[group]?.type || product.type || "";
        if (kind === "EMBLEM" || kind === "TITLE") {
            const shelf = kind === "EMBLEM" ? inventory.emblems : inventory.titles;
            const slots = Number(shelf?.slots) || 0;
            if (slots > 0 && (shelf?.items?.length ?? 0) >= slots)
                return "인벤토리에 빈 슬롯이 없어 구매(사용)할 수 없습니다. 인벤토리를 비우거나 슬롯을 추가 구매해 주세요.";
        }
    }
    if (!product.monthly) {
        const qty = clampQuantity(quantity);
        if ((Number(product.price) || 0) * qty > (Number(points) || 0))
            return "TP가 부족하여 구매할 수 없습니다.";
    }
    return "";
}

export function buyResultView(info, metadata) {
    const code = info?.code ?? "";
    const parsed = parseProductCode(code);
    const infoGroup = metadata?.groups?.[parsed.group] ?? {};
    const name = infoGroup.name || metadata?.items?.[parsed.item]?.name || code;
    const ok = Number(info?.result) === 0 && info?.status === "C";
    const kind = code.startsWith("PD0TT2") || parsed.item.startsWith("T2") ? "emblem"
        : code.startsWith("PD0TT3") || parsed.item.startsWith("T3") ? "title" : "item";
    return {
        ...info, ok, kind, name,
        complete: infoGroup.complete || "구매가 완료되었습니다.",
        period: parsed.period, icon: infoGroup.icon || itemIcon(parsed.item, metadata),
    };
}

/** The marks of colour in a message: a name, what is around it, and the small text below. */
export const MARKED = "@S:12,B:true,C:0DA5BF#", PLAIN = "@S:12,B:true,C:636363#", SMALL = "@S:11,B:false,C:7D7D7D#";

/** What the client says of any failure without a text of its own. */
export const FAILED = PLAIN + "일시적 시스템 오류로 작업에 실패했습니다.\n" +
    SMALL + "\n이용에 불편을 드린 점 진심으로 사과드리며,\n잠시 후 다시 시도해주세요.";

// ---- Happy Cube

export function cubeView(cubes, inventory, nowMs = Date.now()) {
    const count = Math.max(0, Number(cubes) || 0), hammers = hammerCount(inventory, nowMs);
    return { cubes: count, hammers, canOpen: count > 0 && hammers > 0,
             state: count > 0 && hammers > 0 ? "ready" : count > 0 ? "no-hammer" : "no-cube" };
}

export function prizeName(code, name, metadata) {
    const parsed = parseProductCode(code);
    return metadata?.groups?.[parsed.group]?.name || metadata?.items?.[parsed.item]?.name ||
        name || parsed.item || code;
}

// ---- Emblems, titles and missions

export function decorationItems(inventory, kind, nowMs = Date.now()) {
    const shelf = kind === "emblems" ? inventory?.emblems : inventory?.titles;
    const items = (shelf?.items ?? []).filter((item) => {
        const own = inventoryItems(inventory).find((each) => each.code === item.code);
        return !own || isActiveItem(own, nowMs);
    });
    return {
        items, shown: shelf?.shown ?? "",
        slots: Number(shelf?.slots) || 4,
    };
}

export function canWearDecoration(kind, code, decorations) {
    const shown = decorations?.shown ?? "";
    if (kind === "emblems") {
        if (code === GRADE_EMBLEM) return true;
        return !!code && decorations.items.some((item) => item.code === code);
    }
    if (code === "") return true;
    return decorations.items.some((item) => item.code === code);
}

/** The fields of Channel_OrderTypeChangeDisplayMemberInfoToS. */
export function wearFields(kind: string, code: string, current: any = {}) {
    const emblem = current.emblem || GRADE_EMBLEM, title = current.title ?? "";
    return kind === "emblems"
        ? { emblem: code || GRADE_EMBLEM, title }
        : { emblem, title: code ?? "" };
}

export function canDeleteDecoration(kind, code) {
    if (!code) return false;
    if (kind === "emblems" && code === GRADE_EMBLEM) return false;   // everyone has the grade's
    return true;
}

export function deleteMessageName(kind) {
    return kind === "emblems" ? "Channel_RequestDeleteEmblemToS" : "Channel_RequestDeleteAliasToS";
}

export function missionRows(missions = [], states = []) {
    const byMission = new Map((states ?? []).map((state) => [Number(state.mission), state]));
    return (missions ?? [])
        .map((mission) => {
            const number = Number(mission.mission);
            const state = byMission.get(number) ?? {};
            const stateCode = Number(state.state) || 10;
            return {
                mission: number,
                text: mission.text ?? "",
                hint: mission.hint ?? "",
                stars: Number(mission.stars) || 0,
                benefit: mission.benefit ?? {},
                progress: state.progress ?? "",
                state: stateCode, done: stateCode === 99,
            };
        })
        .filter((mission) => !HIDDEN_MISSIONS.has(mission.mission) && mission.state !== 5)
        .sort((one, other) => one.mission - other.mission);
}

export function missionCounts(rows) {
    const done = rows.filter((row) => row.done).length;
    const active = rows.filter((row) => row.state === 10).length;
    return { total: rows.length, done, active };
}

export function missionPage(rows, page) {
    const pages = pageCount(rows.length, MISSIONS_PER_PAGE);
    const at = clampPage(page, rows.length, MISSIONS_PER_PAGE);
    return { page: at, pages,
             rows: rows.slice(at * MISSIONS_PER_PAGE, at * MISSIONS_PER_PAGE + MISSIONS_PER_PAGE) };
}

export function decorationsPage(decorations, kind, page) {
    const size = kind === "emblems" ? EMBLEMS_PER_PAGE : TITLES_PER_PAGE;
    const pages = pageCount(decorations.items.length, size);
    const at = clampPage(page, decorations.items.length, size);
    return { page: at, pages,
             rows: decorations.items.slice(at * size, at * size + size) };
}

// ---- What the windows show of the player

export function ownSummary({ member = {}, profile = {}, inventory = {}, points = 0, cubes = 0,
                             titles = null, metadata = null, nowMs = Date.now() }: any = {}) {
    const titleCode = member.title || profile.title || "";
    const titleName = titles?.get?.(titleCode) ?? titles?.[titleCode] ?? "";
    const parsedTitle = cleanDecorationName(titleName);
    return {
        name: member.member || "",
        nickname: member.member || "",
        title: titleCode ? `[${parsedTitle || titleCode}]` : "[호칭없음]",
        titlePlain: parsedTitle,
        gradeName: member.grade_name || "",
        grade: Number(member.grade) || 0,
        rating: Number(member.rating) || 0,
        points: formatPrice(points, "TP"),
        cubes: Number(cubes) || 0,
        hammers: hammerCount(inventory, nowMs),
        emblems: decorationItems(inventory, "emblems", nowMs),
        titles: decorationItems(inventory, "titles", nowMs),
    };
}
