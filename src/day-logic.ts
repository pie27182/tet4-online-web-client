// Daily counters, TP progress and the room-host day limit, as the desktop client
// reads them (Channel_OrderTypeDayCntInfoTetrisToC, room::CanCreate, FUN_00584120).

/** The four texts of the PC-room day state (0xab, 0xac, 0xad in Tet4.exe). */
export const PC_ROOM_TEXTS = { left: 171, entered: 172, using: 173 };

/** The PC-room marker in a day report (0 is elsewhere, 4 is a PC-room super pack). */
export const pcRoomActive = (day: any = {}) => Number(day?.pc_room) === 4;

/** The daily TP bar and the "today's TP" completion notice. */
export function todayTpView(day: any = {}) {
    const goal = Math.max(0, Math.trunc(Number(day?.tp_goal) || 0));
    const raw = Math.trunc(Number(day?.tp) || 0);
    const tp = Math.max(0, Math.min(raw, 999999));
    return {
        tp, goal,
        fraction: goal > 0 ? Math.min(Math.max(raw, 0) / goal, 1) : 0,
        complete: raw >= goal,          // FUN_00584120: hide only while tp < goal
    };
}

/** Items (and active clubs) that let a player open a room after the day's free ones. */
export const UNLIMITED_ROOM_ITEMS = ["T10003", "T10014", "T10006"];
export const UNLIMITED_ROOM_CLUBS = ["PM0HT10002D030", "PM0HT10001D030"];

export function roomCreationAllowed({ day = {}, pcRoom = false, owned = [] }: any = {}) {
    if (pcRoom) return true;
    const left = (Number(day?.rooms_allowed) || 0) - (Number(day?.rooms) || 0);
    if (left >= 1) return true;
    const codes = owned instanceof Set ? owned : new Set(owned ?? []);
    return UNLIMITED_ROOM_ITEMS.some((code) => codes.has(code)) ||
        UNLIMITED_ROOM_CLUBS.some((code) => codes.has(code));
}

/** The popup from Channel_LevelUpRewardToC (shop::Popup 0xd, FUN_0055be80). */
export function levelupPopupView(items: any[] = [], tp = 0, nameFor = (item) => String(item)) {
    // recv::Channel_LevelUpRewardToC formats TP with "%02d" (no comma).
    const amount = String(Math.max(0, Math.trunc(Number(tp) || 0))).padStart(2, "0");
    const headerText = "       ★ ★ ★ 축하합니다! ★ ★ ★\n\n";
    const header = `@S:12,B:true,C:0DA5BF#${headerText}`;
    const body = "@S:11,B:false,C:7D7D7D#";
    const value = "@S:12,B:true,C:636363#";
    const names = (Array.isArray(items) ? items : []).map(nameFor).filter(Boolean);
    if (!names.length) {
        const text = `${headerText}레벨업으로 TP+${amount} 이(가) 지급되었습니다.`;
        const markup = `${header}${body}레벨업으로 TP+${value}${amount}` +
            `${body} 이(가) 지급되었습니다.`;
        return { header, text, markup };
    }
    const itemText = names.length > 1 ? `${names[0]}...` : names[0];
    const text = `${headerText}레벨업으로 TP+${amount}와 ${itemText}아이템이 지급되었습니다.\n선물함을 확인하세요~!`;
    const markup = `${header}${body}레벨업으로 TP+${value}${amount}${body}와 ` +
        `${value}${itemText}${body}아이템이 지급되었습니다.\n선물함을 확인하세요~!`;
    return { header, itemText, text, markup };
}
