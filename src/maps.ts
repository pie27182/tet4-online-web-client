// The room builds these eight rows at run time, outside the layout in Tet4UI.xml.
import { t } from "./language.ts";
import { Screen } from "./screen.ts";

const COMMON = [30028, 30029, 30031, 30032];     // no map, then the three random choices
export const RANDOM_NAMES = {
    Y: COMMON, N: COMMON, R: [174, 175, 176, 177],
    S: [181], H: [174, 175, 176, 177],
};
/** How many places before the maps of a mode are random choices. */
export const randomPlaces = (mode) => (RANDOM_NAMES[mode] ?? COMMON).length;
const KINDS = [0, 5239, 5238, 5237];            // new, recommended, popular
const ROWS = 8;

export class MapList extends Screen {
    [key: string]: any;
    constructor(room) {
        const { pack, items } = room.screen;
        const rows = Array.from({ length: ROWS }, (_, at) => ({
            name: "map_row" + at, type: "Radio", picture: "tet4/images/mapselebox.png",
            at: [779, 302 + 15 * at], size: [202, 15],
        }));
        const scroll = { name: "map_scroll", type: "ScrollBar", at: [985, 302], size: [16, 120],
                         picture: "tet4/images/mapselectscrollbar.png" };
        super(pack, [...rows, scroll], ...items.group_map.at);
        this.room = room;
        items.group_map.element.append(this.element);
        this.places = randomPlaces(room.modeLetter);
        this.bar = this.items.map_scroll.bar;
        this.bar.range(this.places + room.maps.length - ROWS, 1, ROWS);
        this.bar.changed = () => this.draw();
        this.rows = rows.map(({ name }, at) => {
            const button = this.get(name);
            button.classList.add("map-choice");
            button.append(document.createElement("span"));
            button.onclick = () => room.chooseMap(this.first + at);
            this.bar.wheel(button);
            return button;
        });
    }

    get first() {
        return Math.round(this.bar.value);
    }

    select() {
        const { mapPlace } = this.room;
        if (mapPlace < this.first) this.bar.move(mapPlace);
        else if (mapPlace >= this.first + ROWS) this.bar.move(mapPlace - ROWS + 1);
        else this.draw();
    }

    draw() {
        const { maps, lobby, mapPlace, rules } = this.room, { texts } = lobby.pack;
        const names = RANDOM_NAMES[rules?.[0]] ?? COMMON;
        this.rows.forEach((button, at) => {
            const place = this.first + at, map = maps[place - this.places];
            const label = map?.kind ? `[${t(texts[KINDS[map.kind]])}]` : "   *   ";
            button.firstChild.textContent = label + "   "
                + t(map?.name ?? texts[names[place] ?? names[0]]);
            button.classList.toggle("checked", place === mapPlace);
            button.setAttribute("aria-pressed", String(place === mapPlace));
        });
    }
}
