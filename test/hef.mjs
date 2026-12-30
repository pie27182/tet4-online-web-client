import assert from "node:assert/strict";
import test from "node:test";
import { HefEmitter, parseHef } from "../src/hef.ts";
import { blendMode } from "../src/animation.ts";

function makeHef(overrides = {}) {
    const f = {
        radiusStart: 10, endCreate: 1, randomAngle: 0, angleStart: 0, angleEnd: 90,
        sameDirection: 0, direction: 0, lifeMin: 100, lifeMax: 101, moveTime: 0,
        effectType: 1, degreeStart: 255, degreeEnd: 0, velocityStart: 0, gravity: 0,
        objects: 2, sectionTime: 100, sameTimeObjects: 1, totalTime: 300,
        windVelocity: 0, windDirection: 0, acceleration: 0, angularVelocity: 0,
        angularAcceleration: 0, createRect: [10, 20, 30, 40], front: 1,
        spritePlayCount: 0, moverType: 8, baseX: 8, baseY: 8, rotationStart: 0,
        rotationEnd: 90, scaleStartX: 1, scaleEndX: 1, seeCenter: 0, centerTurn: 0,
        forceEnd: 0, moverPoints: [], delayTime: 0, velocityEnd: 0, velocityChange: 0,
        radiusEnd: 10, radiusChange: 0, scaleStartY: 1, scaleEndY: 1, relativePos: 1,
        startRelativePos: 0, particleMoverType: 8, particlePoints: [], ...overrides,
    };
    const image = new Uint8Array(24);
    image.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const iv = new DataView(image.buffer);
    iv.setUint32(16, 16, false);
    iv.setUint32(20, 16, false);
    const points = (list) => list.length * 16;
    const total = 9 + image.length + 82 + (f.createRect ? 16 : 0) + 40 + points(f.moverPoints)
        + 4 + 24 + 2 + 8 + points(f.particlePoints);
    const out = new Uint8Array(total), view = new DataView(out.buffer);
    let p = 0;
    const u8 = (v) => { out[p++] = v; };
    const i32 = (v) => { view.setInt32(p, v, true); p += 4; };
    const u32 = (v) => { view.setUint32(p, v, true); p += 4; };
    const f32 = (v) => { view.setFloat32(p, v, true); p += 4; };
    const pointList = (list) => {
        for (const pt of list) { f32(pt.x); f32(pt.y); u32(pt.fieldA); u32(pt.fieldB); }
    };
    u8(9); u32(1); u32(image.length); out.set(image, p); p += image.length;
    i32(f.radiusStart); u8(f.endCreate); u8(f.randomAngle); i32(f.angleStart); i32(f.angleEnd);
    u8(f.sameDirection); i32(f.direction); i32(f.lifeMin); i32(f.lifeMax); i32(f.moveTime);
    i32(f.effectType); u8(f.degreeStart); u8(f.degreeEnd); i32(f.velocityStart); f32(f.gravity);
    i32(f.objects); f32(f.sectionTime); i32(f.sameTimeObjects); i32(f.totalTime);
    i32(f.windVelocity); i32(f.windDirection); i32(f.acceleration);
    i32(f.angularVelocity); i32(f.angularAcceleration);
    u8(f.createRect ? 1 : 0);
    if (f.createRect) for (const value of f.createRect) f32(value);
    u8(f.front); i32(f.spritePlayCount); i32(f.moverType); f32(f.baseX); f32(f.baseY);
    i32(f.rotationStart); i32(f.rotationEnd); f32(f.scaleStartX); f32(f.scaleEndX);
    u8(f.seeCenter); u8(f.centerTurn); u8(f.forceEnd); i32(f.moverPoints.length);
    pointList(f.moverPoints);
    i32(f.delayTime); i32(f.velocityEnd); i32(f.velocityChange); i32(f.radiusEnd);
    i32(f.radiusChange); f32(f.scaleStartY); f32(f.scaleEndY);
    u8(f.relativePos); u8(f.startRelativePos); i32(f.particleMoverType);
    i32(f.particlePoints.length); pointList(f.particlePoints);
    assert.equal(p, total);
    return out;
}

test("HEF reader follows CGsEffect::Create fields and embedded PNG dimensions", () => {
    const data = parseHef(makeHef());
    assert.equal(data.version, 9);
    assert.equal(data.width, 16);
    assert.equal(data.height, 16);
    assert.equal(data.lifeMin, 100);
    assert.equal(data.lifeMax, 101);
    assert.equal(data.sectionTime, 100);
    assert.deepEqual(data.createRect, [10, 20, 30, 40]);
    assert.equal(data.moverType, 8);
    assert.equal(data.relativePos, true);
    assert.equal(data.effectType, 1);
});

test("HEF emitter spawns on the section interval, removes at lifetime and ends at totalTime", () => {
    const data = parseHef(makeHef());
    const emitter = new HefEmitter(data, () => 0.25);
    emitter.start(1000);
    emitter.update(1000);
    assert.equal(emitter.particles.length, 1);
    assert.equal(emitter.particles[0].birth, 1000);
    assert.equal(emitter.particles[0].lifetime, 100);
    const view = emitter.view(emitter.particles[0], 1050);
    assert.ok(view);
    assert.equal(view.alpha, 128);                  // 255 → 0 halfway through
    assert.equal(view.rotation, Math.PI / 4);      // 0 → 90 degrees halfway
    emitter.update(1099);
    assert.equal(emitter.particles.length, 2);
    emitter.update(1150);
    assert.equal(emitter.particles.length, 3);     // oldest one ended after 150 ms
    emitter.update(1300);
    assert.equal(emitter.finished, true);
    assert.equal(emitter.particles.length, 0);
});

test("HEF mover and create-rect bounds are local to the effect object", () => {
    const path = [
        { x: 10, y: 20, fieldA: 500, fieldB: 0 },
        { x: 30, y: 20, fieldA: 500, fieldB: 0 },
        { x: 50, y: 40, fieldA: 500, fieldB: 0 },
    ];
    const data = parseHef(makeHef({ createRect: null, moverType: 5, moverPoints: path,
                                    radiusStart: 0, radiusEnd: 0 }));
    const emitter = new HefEmitter(data, () => 0.5);
    const [left, top, right, bottom] = emitter.bounds();
    assert.ok(left < 10 && right > 50 && top < 20 && bottom > 40);
    emitter.start(0);
    emitter.update(0);
    assert.equal(emitter.particles.length, 1);
    assert.equal(emitter.particles[0].x0, 10);
});

test("animation blend table includes the remaining effect classes", () => {
    assert.equal(blendMode(2), "lighter");
    assert.equal(blendMode(7), "screen");
    assert.equal(blendMode(8), "color-burn");
    assert.equal(blendMode(9), "lighten");
    assert.equal(blendMode(11), "lighter");
    assert.equal(blendMode(12), "difference");
    assert.equal(blendMode(13), "multiply");
    assert.equal(blendMode(16), "source-over");
});
