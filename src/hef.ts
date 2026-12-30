// HanVM3d particle effects (.hef), read the way CGsEffect::Create (0x1006c4c0)
// and CGsEffect::ProcessCreateParticle / ProcessTransfrom (0x1006bf40, 0x100684f0)
// read them. The two effects shipped by Tet4 are the medal's particle cloud
// (br_02.hef) and the flying item's particle trail (itemmode/icon_move.hef).

import { eachFrame, cancelFrame, blendMode } from "./animation.ts";

export interface HefPoint {
    x: number;
    y: number;
    fieldA: number;
    fieldB: number;
}

export interface HefData {
    version: number;
    imageType: number;
    image: Uint8Array;
    width: number;
    height: number;
    radiusStart: number;
    endCreate: boolean;
    randomAngle: boolean;
    angleStart: number;
    angleEnd: number;
    sameDirection: boolean;
    direction: number;
    lifeMin: number;
    lifeMax: number;
    moveTime: number;
    effectType: number;
    degreeStart: number;
    degreeEnd: number;
    velocityStart: number;
    gravity: number;
    objects: number;
    sectionTime: number;
    sameTimeObjects: number;
    totalTime: number;
    windVelocity: number;
    windDirection: number;
    acceleration: number;
    angularVelocity: number;
    angularAcceleration: number;
    createRect: [number, number, number, number] | null;
    front: boolean;
    spritePlayCount: number;
    moverType: number;
    basePosX: number;
    basePosY: number;
    rotationStart: number;
    rotationEnd: number;
    scaleStartX: number;
    scaleEndX: number;
    seeCenter: boolean;
    centerTurnRound: boolean;
    forceEnd: boolean;
    moverPoints: HefPoint[];
    delayTime: number;
    velocityEnd: number;
    velocityChangeTime: number;
    radiusEnd: number;
    radiusChangeTime: number;
    scaleStartY: number;
    scaleEndY: number;
    relativePos: boolean;
    startRelativePos: boolean;
    particleMoverType: number;
    particlePoints: HefPoint[];
}

/** Parse the binary layout consumed by CGsEffect::Create. */
export function parseHef(bytes: Uint8Array): HefData {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = 0;
    const u8 = () => {
        if (at >= bytes.length) throw new RangeError("truncated HEF");
        return bytes[at++];
    };
    const i32 = () => {
        if (at + 4 > bytes.length) throw new RangeError("truncated HEF");
        const value = view.getInt32(at, true);
        at += 4;
        return value;
    };
    const u32 = () => {
        if (at + 4 > bytes.length) throw new RangeError("truncated HEF");
        const value = view.getUint32(at, true);
        at += 4;
        return value;
    };
    const f32 = () => {
        if (at + 4 > bytes.length) throw new RangeError("truncated HEF");
        const value = view.getFloat32(at, true);
        at += 4;
        return value;
    };
    const point = (): HefPoint => ({ x: f32(), y: f32(), fieldA: u32(), fieldB: u32() });

    const version = u8();
    if (!version) throw new Error("empty HEF");
    const imageType = u32();
    if (imageType === 6) throw new Error("H2P HEF images are not supported");
    const imageLength = u32();
    if (at + imageLength > bytes.length) throw new RangeError("truncated HEF image");
    const image = bytes.slice(at, at + imageLength);
    at += imageLength;

    const width = image.length >= 24 && image[0] === 0x89 && image[1] === 0x50
        ? new DataView(image.buffer, image.byteOffset, image.byteLength).getUint32(16, false) : 0;
    const height = image.length >= 24 && image[0] === 0x89 && image[1] === 0x50
        ? new DataView(image.buffer, image.byteOffset, image.byteLength).getUint32(20, false) : 0;

    const radiusStart = i32();
    const endCreate = !!u8();
    const randomAngle = !!u8();
    const angleStart = i32();
    const angleEnd = i32();
    const sameDirection = !!u8();
    const direction = i32();
    const lifeMin = i32();
    const lifeMax = i32();
    const moveTime = i32();
    const effectType = i32();
    const degreeStart = u8();
    const degreeEnd = u8();
    const velocityStart = i32();
    const gravity = f32();
    const objects = i32();
    const sectionTime = f32();
    const sameTimeObjects = i32();
    const totalTime = i32();
    const windVelocity = i32();
    const windDirection = i32();
    const acceleration = i32();
    const angularVelocity = i32();
    const angularAcceleration = i32();
    const createRect: [number, number, number, number] | null = u8()
        ? [f32(), f32(), f32(), f32()] : null;

    const front = !!u8();
    const spritePlayCount = i32();
    const moverType = i32();
    const basePosX = f32();
    const basePosY = f32();
    const rotationStart = i32();
    const rotationEnd = i32();
    const scaleStartX = f32();
    const scaleEndX = f32();
    const seeCenter = !!u8();
    const centerTurnRound = !!u8();
    const forceEnd = !!u8();
    const moverCount = i32();
    if (moverCount < 0 || at + moverCount * 16 > bytes.length) throw new RangeError("bad mover points");
    const moverPoints = Array.from({ length: moverCount }, point);

    let delayTime = 0;
    let velocityEnd = velocityStart;
    let velocityChangeTime = 0;
    let radiusEnd = radiusStart;
    let radiusChangeTime = 0;
    let scaleStartY = scaleStartX;
    let scaleEndY = scaleEndX;
    if (version > 1) delayTime = i32();
    if (version >= 3) {
        velocityEnd = i32();
        velocityChangeTime = i32();
        radiusEnd = i32();
        radiusChangeTime = i32();
        scaleStartY = f32();
        scaleEndY = f32();
    }
    const relativePos = version >= 4 ? !!u8() : false;
    const startRelativePos = version >= 5 ? !!u8() : false;
    let particleMoverType = 8;
    let particlePoints: HefPoint[] = [];
    if (version >= 6) {
        particleMoverType = i32();
        const count = i32();
        if (count < 0 || at + count * 16 > bytes.length) throw new RangeError("bad particle points");
        particlePoints = Array.from({ length: count }, point);
    }

    return {
        version, imageType, image, width, height,
        radiusStart, endCreate, randomAngle, angleStart, angleEnd, sameDirection, direction,
        lifeMin, lifeMax, moveTime, effectType, degreeStart, degreeEnd,
        velocityStart, gravity, objects, sectionTime, sameTimeObjects, totalTime,
        windVelocity, windDirection, acceleration, angularVelocity, angularAcceleration,
        createRect, front, spritePlayCount, moverType, basePosX, basePosY,
        rotationStart, rotationEnd, scaleStartX, scaleEndX, seeCenter, centerTurnRound,
        forceEnd, moverPoints, delayTime, velocityEnd, velocityChangeTime,
        radiusEnd, radiusChangeTime, scaleStartY, scaleEndY, relativePos,
        startRelativePos, particleMoverType, particlePoints,
    };
}

export interface HefParticle {
    birth: number;
    lifetime: number;
    x0: number;
    y0: number;
    vx: number;
    vy: number;
    ax: number;
    ay: number;
}

export interface HefParticleView {
    x: number;
    y: number;
    rotation: number;
    scaleX: number;
    scaleY: number;
    alpha: number;
}

/** Catmull-Rom position of the emitter's own path (moverType 5). */
function splinePosition(points: HefPoint[], elapsedMs: number, out: [number, number]) {
    const count = points.length;
    if (!count) { out[0] = out[1] = 0; return; }
    if (count < 2) { out[0] = points[0].x; out[1] = points[0].y; return; }
    const span = Math.max(1, points[0].fieldA || 500);
    const position = Math.max(0, elapsedMs) / span;
    const index = Math.min(count - 2, Math.floor(position));
    const t = position - index;
    const p0 = points[Math.max(0, index - 1)];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[Math.min(count - 1, index + 2)];
    const t2 = t * t, t3 = t2 * t;
    for (const [key, axis] of [["x", 0], ["y", 1]] as const) {
        const a = p0[key], b = p1[key], c = p2[key], d = p3[key];
        out[axis] = 0.5 * ((2 * b) + (-a + c) * t
            + (2 * a - 5 * b + 4 * c - d) * t2
            + (-a + 3 * b - 3 * c + d) * t3);
    }
}

/** Pure particle simulation for one .hef effect at its local origin. */
export class HefEmitter {
    data: HefData;
    rng: () => number;
    particles: HefParticle[] = [];
    activeFrom = 0;
    cursor = 0;
    running = false;
    finished = false;
    private angleIndex = 0;

    constructor(data: HefData, rng: () => number = Math.random) {
        this.data = data;
        this.rng = rng;
    }

    /** Start at `now`, with the file's own delay included. */
    start(now: number) {
        this.activeFrom = now + this.data.delayTime;
        this.cursor = this.activeFrom;
        this.particles.length = 0;
        this.angleIndex = 0;
        this.running = true;
        this.finished = false;
    }

    stop() {
        this.running = false;
        this.finished = true;
        this.particles.length = 0;
    }

    get endTime() {
        return this.data.totalTime > 0 ? this.activeFrom + this.data.totalTime : Infinity;
    }

    private interval() {
        const group = Math.max(1, Math.trunc(this.data.objects / Math.max(1, this.data.sameTimeObjects)));
        return this.data.sectionTime / group;
    }

    private radiusAt(elapsed: number) {
        const { radiusStart, radiusEnd, radiusChangeTime, totalTime } = this.data;
        if (radiusStart === radiusEnd) return radiusStart;
        const duration = radiusChangeTime || totalTime;
        if (!duration) return radiusStart;
        if (elapsed >= duration) return radiusEnd;
        return radiusStart + (radiusEnd - radiusStart) * elapsed / duration;
    }

    private speedAt(elapsed: number) {
        const { velocityStart, velocityEnd, velocityChangeTime, totalTime } = this.data;
        if (velocityStart === velocityEnd) return velocityStart;
        const duration = velocityChangeTime || totalTime;
        if (!duration) return velocityStart;
        if (elapsed >= duration) return velocityEnd;
        return velocityStart + (velocityEnd - velocityStart) * elapsed / duration;
    }

    private startPosition(elapsed: number): [number, number] {
        const data = this.data;
        if (data.createRect && data.moverType >= 8) {
            const [left, top, width, height] = data.createRect;
            return [left + this.rng() * width, top + this.rng() * height];
        }
        if (data.moverType === 5 && data.moverPoints.length >= 2) {
            const out: [number, number] = [0, 0];
            splinePosition(data.moverPoints, elapsed, out);
            return out;
        }
        return [0, 0];
    }

    private spawn(batchTime: number) {
        const data = this.data;
        const elapsed = batchTime - this.activeFrom;
        const batchSize = Math.max(1, data.sameTimeObjects | 0);
        const windRad = data.windDirection * Math.PI / 180;
        const windX = data.windVelocity * Math.cos(windRad);
        const windY = data.windVelocity * Math.sin(windRad);
        const radius = this.radiusAt(elapsed);
        const speed = this.speedAt(elapsed);
        for (let item = 0; item < batchSize; item++) {
            let angle: number;
            if (data.sameDirection) {
                angle = data.direction;
            } else if (data.angleStart === data.angleEnd) {
                angle = data.angleStart;
            } else if (!data.randomAngle) {
                const span = data.angleEnd - data.angleStart;
                const step = span / batchSize;
                angle = data.angleStart + step * (this.angleIndex++ % batchSize);
            } else {
                const span = data.angleEnd - data.angleStart;
                angle = data.angleStart + (span > 0 ? Math.floor(this.rng() * span) : 0);
            }
            const rad = angle * Math.PI / 180;
            const cos = Math.cos(rad), sin = Math.sin(rad);
            const [sx, sy] = this.startPosition(elapsed);
            const range = data.lifeMax - data.lifeMin;
            const lifetime = range > 0 ? data.lifeMin + Math.floor(this.rng() * range) : data.lifeMin;
            this.particles.push({
                birth: batchTime,
                lifetime: Math.max(1, lifetime),
                x0: sx + radius * cos,
                y0: sy + radius * sin,
                vx: speed * cos + windX,
                vy: speed * sin + windY,
                ax: data.acceleration * cos,
                ay: data.acceleration * sin,
            });
        }
    }

    /** Advance to `now`: remove dead particles and create all due spawn batches. */
    update(now: number) {
        if (!this.running) return;
        if (now < this.activeFrom) return;
        if (this.data.totalTime > 0 && now >= this.endTime) {
            this.particles.length = 0;
            this.running = false;
            this.finished = true;
            return;
        }
        const interval = this.interval();
        let batches = 0;
        while (this.cursor <= now && this.cursor < this.endTime && batches++ < 4096) {
            this.spawn(this.cursor);
            this.cursor += interval;
        }
        this.particles = this.particles.filter((particle) => now - particle.birth <= particle.lifetime);
    }

    /** The appearance of a particle at `now`, or null when it has ended. */
    view(particle: HefParticle, now: number): HefParticleView | null {
        const age = now - particle.birth;
        if (age < 0 || age > particle.lifetime) return null;
        const data = this.data;
        const ratio = age / particle.lifetime;
        const seconds = age / 1000;
        const x = particle.x0 + seconds * (particle.vx + seconds * particle.ax);
        const y = particle.y0 + seconds * (particle.vy + seconds * (particle.ay + data.gravity));
        return {
            x, y,
            rotation: (data.rotationStart + (data.rotationEnd - data.rotationStart) * ratio) * Math.PI / 180,
            scaleX: data.scaleStartX + (data.scaleEndX - data.scaleStartX) * ratio,
            scaleY: data.scaleStartY + (data.scaleEndY - data.scaleStartY) * ratio,
            alpha: Math.max(0, Math.min(255,
                Math.round(data.degreeStart + (data.degreeEnd - data.degreeStart) * ratio))),
        };
    }

    bounds() {
        const data = this.data;
        let minX = 0, maxX = 0, minY = 0, maxY = 0;
        if (data.createRect) {
            [minX, minY] = data.createRect;
            maxX = minX + data.createRect[2];
            maxY = minY + data.createRect[3];
        } else if (data.moverPoints.length) {
            minX = maxX = data.moverPoints[0].x;
            minY = maxY = data.moverPoints[0].y;
            for (const point of data.moverPoints) {
                minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x);
                minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y);
            }
        }
        const life = Math.max(data.lifeMin, data.lifeMax, 1) / 1000;
        const reach = Math.max(Math.abs(data.radiusStart), Math.abs(data.radiusEnd))
            + Math.max(Math.abs(data.velocityStart), Math.abs(data.velocityEnd)) * life
            + Math.abs(data.windVelocity) * life
            + Math.abs(data.acceleration) * life * life
            + Math.abs(data.gravity) * life * life
            + Math.max(data.width, data.height, 1) / 2 + 4;
        return [minX - reach, minY - reach, maxX + reach, maxY + reach] as const;
    }
}

export interface HefAsset {
    data: HefData;
    image: CanvasImageSource & { width: number; height: number };
}

const assetCache = new WeakMap<object, Map<string, Promise<HefAsset>>>();

/** Load and decode one effect from a converted pack (cached per pack). */
export function loadHef(pack, picture: string): Promise<HefAsset> {
    let byPack = assetCache.get(pack);
    if (!byPack) assetCache.set(pack, byPack = new Map());
    let pending = byPack.get(picture);
    if (!pending) {
        pending = (async () => {
            const bytes = new Uint8Array(await pack.file(picture).arrayBuffer());
            const data = parseHef(bytes);
            const blob = new Blob([data.image.slice().buffer as ArrayBuffer], { type: "image/png" });
            const address = URL.createObjectURL(blob);
            try {
                if (typeof createImageBitmap === "function") {
                    const bitmap = await createImageBitmap(blob);
                    return { data, image: bitmap as unknown as HefAsset["image"] };
                }
                const image = new Image();
                image.src = address;
                await image.decode();
                return { data, image };
            } finally {
                URL.revokeObjectURL(address);
            }
        })();
        byPack.set(picture, pending);
    }
    return pending;
}

/** XML <Object Type="Effect">: a canvas local to the object, drawn while it plays. */
export class ParticleEffect {
    pack;
    picture;
    element: HTMLElement;
    emitter: HefEmitter | null = null;
    asset: HefAsset | null = null;
    canvas: HTMLCanvasElement | null = null;
    context: CanvasRenderingContext2D | null = null;
    bounds: readonly [number, number, number, number] = [0, 0, 0, 0];
    scale = 1;
    running = false;
    private token: object | null = null;
    private frame = (time: number) => this.draw(time);

    constructor(pack, picture: string, element: HTMLElement) {
        this.pack = pack;
        this.picture = picture;
        this.element = element;
        this.scale = Math.max(1, Math.ceil(devicePixelRatio || 1));
    }

    async play(wait = 0) {
        this.stop();
        const token = {};
        this.token = token;
        const asset = this.asset ?? await loadHef(this.pack, this.picture);
        if (this.token !== token) return;
        this.asset = asset;
        if (!this.canvas) this.makeCanvas(asset);
        this.element.hidden = false;
        const now = performance.now() + wait;
        this.emitter = new HefEmitter(asset.data);
        this.emitter.start(now);
        this.running = true;
        eachFrame(this.frame);
    }

    stop() {
        this.token = null;
        this.running = false;
        cancelFrame(this.frame);
        this.emitter?.stop();
        this.emitter = null;
        if (this.context && this.canvas) {
            this.context.setTransform(this.scale, 0, 0, this.scale, 0, 0);
            this.context.clearRect(this.bounds[0], this.bounds[1],
                this.bounds[2] - this.bounds[0], this.bounds[3] - this.bounds[1]);
        }
    }

    private makeCanvas(asset: HefAsset) {
        const emitter = new HefEmitter(asset.data);
        const [left, top, right, bottom] = emitter.bounds();
        this.bounds = [left, top, right, bottom];
        const width = Math.max(1, Math.ceil(right - left));
        const height = Math.max(1, Math.ceil(bottom - top));
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(width * this.scale);
        canvas.height = Math.ceil(height * this.scale);
        Object.assign(canvas.style, {
            left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`,
            pointerEvents: "none",
        });
        this.element.append(canvas);
        this.canvas = canvas;
        this.context = canvas.getContext("2d");
        if (this.context) this.context.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    }

    private draw(time: number) {
        if (!this.running || !this.emitter || !this.asset || !this.context) return;
        const emitter = this.emitter, { data, image } = this.asset;
        emitter.update(time);
        const context = this.context;
        context.setTransform(this.scale, 0, 0, this.scale, 0, 0);
        context.clearRect(this.bounds[0], this.bounds[1],
            this.bounds[2] - this.bounds[0], this.bounds[3] - this.bounds[1]);
        context.globalCompositeOperation = blendMode(data.effectType);
        for (const particle of emitter.particles) {
            const view = emitter.view(particle, time);
            if (!view) continue;
            context.save();
            context.globalAlpha = view.alpha / 255;
            context.translate(view.x, view.y);
            context.rotate(view.rotation);
            context.scale(view.scaleX, view.scaleY);
            context.drawImage(image, -data.basePosX, -data.basePosY, data.width, data.height);
            context.restore();
        }
        context.globalCompositeOperation = "source-over";
        if (!emitter.running && !emitter.particles.length) {
            this.running = false;
            this.emitter = null;
            cancelFrame(this.frame);
        }
    }
}
