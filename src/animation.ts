// The original's animations: pictures that move, turn, grow and fade. convert.py has read them:
// each has parts, a part has layers, and a layer keys for its motions, [step, way, values...].

const WAYS = [                              // from the values of one key to those of the next
    (share) => share,
    (share) => 1 - Math.cos(share * Math.PI / 2),
    (share) => Math.sin(share * Math.PI / 2),
    (share) => share ** 2,
    (share) => 1 - (1 - share) ** 2,
    (share) => share ** 3,
    (share) => 1 - (1 - share) ** 3,
];
// HanVM3d VRenderEffectType → Canvas 2D composite operation. The D3D effect
// classes (neon9 CEffect*) define: Add = ONE additive; Screen = screen;
// Lighten = lighten; DodgeBurn = color-burn; RgbAdd = lighter; RgbSub = subtract
// (Canvas exposes its magnitude as difference); RgbMulti = multiply.
export const BLENDS: Record<number, GlobalCompositeOperation> = {
    0: "source-over", 1: "source-over", 2: "lighter", 3: "difference",
    4: "source-over", 5: "source-over", 6: "color-dodge", 7: "screen",
    8: "color-burn", 9: "lighten", 10: "difference", 11: "lighter",
    12: "difference", 13: "multiply", 14: "darken", 15: "multiply",
    16: "source-over",
};
export const blendMode = (effect: number): GlobalCompositeOperation =>
    BLENDS[effect] ?? "source-over";

const MOTIONS = ["picture", "place", "scale", "pivot", "look", "height", "rotation"];

const running = new Set<(time: number) => void>();  // functions to call for every picture on the monitor
let pending = false;

function tick(time) {
    pending = false;
    for (const each of running) each(time);
    schedule();
}

function schedule() {
    if (pending || !running.size) return;
    pending = true;
    requestAnimationFrame(tick);
}

export function eachFrame(action) {
    running.add(action);
    schedule();
}

/** Stops a frame callback that was added with eachFrame. */
export function cancelFrame(action) {
    running.delete(action);
}

/** The values of a layer's motion at this step. */
function at(layer, motion, step) {
    const keys = layer.motions[motion] ?? [];
    let last = keys.length;
    while (last && keys[last - 1][0] > step) last--;
    if (!last) return layer[motion];
    const [begin, way, ...values] = keys[last - 1], next = keys[last];
    if (way < 0 || !next) return values;
    const share = WAYS[way]((step - begin) / (next[0] - begin)), rest = 1 - share;
    if (values.length === 6) {              // a Bézier curve, with its two points between
        return [0, 1].map((i) => rest ** 3 * values[i] + 3 * rest ** 2 * share * values[2 + i]
            + 3 * rest * share ** 2 * values[4 + i] + share ** 3 * next[2 + i]);
    }
    return values.map((value, i) => value + (next[2 + i] - value) * share);
}

export class Animation {
    parts: any[];
    pivots: [number, number][];
    first: number;
    pack: any;
    name: string;
    element: HTMLElement;
    pictures?: any[] | Promise<any[]>;
    running?: (time: number) => void;
    canvas?: HTMLCanvasElement;
    left?: number;
    top?: number;
    /** In an element, or without one: then `draw` puts it into a picture of the caller's. */
    constructor(pack, name, element) {
        Object.assign(this, pack.animations[name]);
        this.pack = pack;
        this.name = name;
        this.element = element;
    }

    /** Its pictures, once they are decoded. Always a promise, even when already loaded. */
    load(): Promise<any[]> {
        if (Array.isArray(this.pictures)) return Promise.resolve(this.pictures);
        if (!this.pictures) {
            this.pictures = Promise.all(this.pivots.map((_, number) =>
                createImageBitmap(this.pack.file(`${this.name}/${number}`)))).then(
                (pictures) => this.pictures = pictures);
        }
        return this.pictures as Promise<any[]>;
    }

    draw(context, part, step, left = 0, top = 0) {
        for (const layer of part.layers) {
            const state = this.state(layer, step);
            if (!state) continue;
            context.save();
            context.globalAlpha *= state.alpha;
            context.globalCompositeOperation = state.blend;
            context.translate(left + state.x, top + state.y);
            context.rotate(state.rotation);
            context.scale(state.width, state.height);
            context.drawImage(state.picture, state.left, state.top);
            context.restore();
        }
    }

    /** Two steps with the same look need not be drawn twice. */
    look(part, step) {
        return part.layers.map((layer) => MOTIONS.map((motion) =>
            at(layer, motion, motion === "picture" ? Math.floor(step) : step))
            .concat(this.state(layer, step) ? 1 : 0)).join();
    }

    /** How a layer looks at this step; nothing if it cannot be seen. */
    state(layer, step) {
        const [number, until] = at(layer, "picture", Math.floor(step));
        const picture = this.pictures[number];
        const shown = layer.motions?.shown?.length ? Number(at(layer, "shown", step)) : layer.shown;
        if (!shown || !picture || until >= 0 && until < Math.floor(step)) return null;
        const [x, y] = at(layer, "place", step), [width, height] = at(layer, "scale", step);
        const [pivotX, pivotY] = at(layer, "pivot", step), [effect, alpha] = at(layer, "look", step);
        return {
            picture, x, y, width,
            height: (at(layer, "height", step) ?? [height])[0],
            rotation: at(layer, "rotation", step)[0],
            left: this.pivots[number][0] - pivotX, top: this.pivots[number][1] - pivotY,
            alpha: alpha / 255, blend: blendMode(effect),
        };
    }

    /** The rectangle that all its parts stay in. */
    bounds() {
        const xs = [0], ys = [0];
        for (const { steps, layers } of this.parts) for (let step = 0; step < steps; step++) {
            for (const layer of layers) {
                const state = this.state(layer, step);
                if (!state) continue;
                const { picture, left, top, rotation } = state;
                const cos = Math.cos(rotation), sin = Math.sin(rotation);
                for (const x of [left * state.width, (left + picture.width) * state.width]) {
                    for (const y of [top * state.height, (top + picture.height) * state.height]) {
                        xs.push(state.x + x * cos - y * sin);
                        ys.push(state.y + x * sin + y * cos);
                    }
                }
            }
        }
        const left = Math.floor(Math.min(...xs)), top = Math.floor(Math.min(...ys));
        return [left, top, Math.ceil(Math.max(...xs)) - left, Math.ceil(Math.max(...ys)) - top];
    }

    part(which) {
        return this.parts.find(({ name }) => name === which) ?? this.parts[which] ?? this.parts[0];
    }

    /** Plays a part in the element, `times` over (0: until it is stopped), and then hides it.
     *  `from`: where to begin; `wait`: how long before; `stay`: the end is seen on. */
    async play(which: any = this.first, times = 0, { from = 0, wait = 0, stay = false } = {}) {
        this.stop();
        const part = this.part(which);
        let shown, begin;
        const frame = this.running = (time) => {
            const step = Math.max(0, time - begin) / part.step;
            const over = times && step >= times * part.steps;
            const at = time < begin + from ? null : over ? part.steps - 1 : step % part.steps;
            const look = at === null ? "" : this.look(part, at);
            if (look !== shown) {           // many stand still for most of the time
                shown = look;
                context.clearRect(0, 0, this.canvas.width, this.canvas.height);
                if (at !== null) this.draw(context, part, at, -this.left, -this.top);
            }
            if (over && stay) running.delete(frame);
            else if (over) this.stop();
        };
        await this.load();
        if (this.running !== frame) return;
        if (!this.canvas) this.makeCanvas();
        const context = this.canvas.getContext("2d");
        begin = performance.now() + wait - from;
        this.element.hidden = false;
        eachFrame(frame);
    }

    /** Draws one frame at a step, held still, without starting the clock. */
    async frame(which = this.first, step = 0) {
        this.stop();
        const part = this.part(which);
        await this.load();
        if (!this.canvas) this.makeCanvas();
        const context = this.canvas.getContext("2d");
        context.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.draw(context, part, step, -this.left, -this.top);
        this.element.hidden = false;
    }

    makeCanvas() {
        const [left, top, width, height] = this.bounds();
        this.left = left;
        this.top = top;
        this.canvas = Object.assign(document.createElement("canvas"), { width, height });
        this.canvas.style.translate = `${left}px ${top}px`;
        this.element.append(this.canvas);
    }

    stop() {
        running.delete(this.running);
        this.running = null;
        this.element.hidden = true;
    }
}

/** Short animations here and there over one place, all of them on one canvas. */
export class Effects {
    canvas: HTMLCanvasElement;
    context: CanvasRenderingContext2D;
    area: [number, number, number, number];
    playing: Set<any>;
    frame: (time: number) => void;

    constructor(owner, left, top, width, height) {
        this.canvas = Object.assign(document.createElement("canvas"), { width, height });
        this.canvas.style.left = `${left}px`;
        this.canvas.style.top = `${top}px`;
        this.context = this.canvas.getContext("2d");
        this.context.translate(-left, -top);
        this.area = [left, top, width, height];
        this.playing = new Set();
        this.frame = (time) => this.draw(time);
        owner.prepend(this.canvas);
    }

    async add(animation, which, x, y, wait = 0) {
        await animation.load();
        const begin = performance.now() + wait;
        this.playing.add({ animation, part: animation.part(which), x, y, begin });
        eachFrame(this.frame);
    }

    draw(time) {
        this.context.clearRect(...this.area);
        for (const one of this.playing) {
            const { animation, part, x, y, begin } = one, step = (time - begin) / part.step;
            if (step >= part.steps) this.playing.delete(one);
            else if (step >= 0) animation.draw(this.context, part, step, x, y);
        }
        if (!this.playing.size) running.delete(this.frame);
    }
}
