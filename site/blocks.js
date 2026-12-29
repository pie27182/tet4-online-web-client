// The blocks, painted once in every size that is needed: one cell beside the other, in the order of the
// original"s picture. All places are in units of its 22 pixels.

// Bevelled blocks. Colours per cell, six hex digits each, in this order: top edge, top lip,
// face top, face middle, face bottom, shade upper, shade lower, bottom edge, right side,
// right edge, left edge, centre square light corner, centre square dark corner.
const BLOCKS = {
    1: "f07164f0472bee0a00dc0002c90002b81919ba1919740808bc1919901917aa0102f46360da0508",
    2: "ffaf51ffa11bff7104ff5900e43900d43600d32f007d1c00e94500a53200b84000ff9639fb5501",
    3: "fef786fcfe2bf9e108f4cd00e2a200da9200d78b00865c00e9a700aa7c00ae9100fdf29ef2c805",
    4: "85cb2051c21023b00314a7020b8e010b7f01087c010b5201118b020a6f02167b016ddb5214a706",
    5: "4be7d727d6e603bee100a2d10088b9007ab60075ae004662008cc6005d8f00729045cee800a4d3",
    6: "558bff345dff1d4aff1646ff1144ff0e38d30d39d3072794123adf0b31ab0b32cb6085ff1a4cff",
    7: "ca3bffb514ff950aff8508ff7006ed6006ce5f06cf38047c6d06db4604935e08c3bc54ff840eff",
    8: "bfb095b2a080aa9572a7916da6916b8c77558c775560523a96815b726145867351c3b49ca99370",
    9: "c3c68ab6bb73afb365acb060aab05e9397489397486a6d2e9ba14e7b7f398e9244c7ca91aeb263",
    10: "bf9f95b28c80aa7f72a77a6da6796b8c62558c625560433a96695b724f45865d51c3a59ca97d70",
    11: "8dab667fa35774964c70904967804062783c61773b505d2e667f3f5d6f385f743aacc08971924a",
    12: "6cb6b55caeac51a2a14e9d9c478e8c438685428584366c6b468d8b3f7e7c41838290c8c64f9f9e",
    13: "ffeecaffdca7ffcd7affcd76f8c36ee6aa61e9af63725224e6aa639a713effb765ffe1aaffce76",
    14: "9a9baa8e8ea27a7b8b7074836c6f7d636774575a633f404b696d7951525e616570606270575a6a",
    15: "b0bfc891a2ab8396a081949e72858f687c87687c873c4c5875889350636e5b6e7a8c9ea899a8b0",
    47: "bababaacacac9c9c9c9393937575757979797878785656567f7f7f6d6d6d757575b8b8b8949494",
    48: "a0a0a09191918080807777775c5c5c5f5f5f5f5f5f3d3d3d6666665252525959599e9e9e777777",
    49: "8e8e8e7e7e7e6c6c6c6262624b4b4b4d4d4d4b4b4b2d2d2d5252524040404545458c8c8c636363",
    50: "7474746868685a5a5a5353534040404242424040402828284646463838383c3c3c727272535353",
    51: "6161615858584d4d4d4747473737373939393737372424243c3c3c323232353535606060474747",
    52: "5050504949493f3f3f3939392b2b2b2d2d2d2d2d2d1b1b1b3030302626262929294f4f4f393939",
    53: "4747473f3f3f3535353030302323232424242424241515152828281f1f1f212121464646303030",
    54: "3e3e3e3838382d2d2d2828282323232323232121211212122727271b1b1b1b1b1b3d3d3d282828",
    55: "7d79ac6d6da36360975f5b92575084534b7d524a7c433764564f834d457551487a9d97bf615d93",
    56: "898a9d7a7f937072866c6e80646371605d6a5f5c695049516362705a57625e5a67a7a6b36e7082",
    57: "7792ab6887a25d7b96597791516c834d667c4c657b3e5264506b824860744b637998adbf5b7993",
    60: "bebebea2a2a2a0a0a0a2a2a29d9d9d8686868989894848489090905d5d5d787878a0a0a0989898",
    61: "f491c9f06bb7ed44a5ed42a4e43e9dca378bcd388d7f1c55cb388c972a69d93895f279beed47a6",
    62: "c88c78be6e54b45131b34e2eaa4a2a913f249441244f1f10913f25652c1a9d4122c57860b45130",
    63: "5f5be24741db3e33d44335d24233c63429a43b2ca8241a65352aa5271f7c3729af6257d94739d3",
    64: "a3b9007c8e005d71005c6e00576b004a5b004c5e00262e004b5900343f002f4000889545607507",
    65: "ffffffedededd4d4d4d1d1d1cbcbcbb2b2b2b5b5b55e5e5eafafaf7b7b7b979797e6e6e6d7d7d7",
    66: "8d8d8d6868684a4a4a5757575555554b4b4b5757572c2c2c4d4d4d3e3e3e3333333d3d3d3c3c3c",
};
// Item tiles: face light, face dark, sign light, sign shaded.
const TILES = {
    red: ["#e23757", "#ab0220", "#fff0ea", "#ffc6c4"],
    blue: ["#28acd6", "#02608e", "#ffffff", "#aefcff"],
    green: ["#b2d238", "#54742c", "#ffffff", "#cfd486"],
};
// Signs in 22 px units: [filled path, stroked path, stroke width]. Index 0 is cell 0x10.
const SIGNS = [
    ["M9 4h4v5h5v4h-5v5H9v-5H4V9h5z"],                                             // plus
    ["", "M2 12h6M5 9v6M10 7q1-3 5-3t3 5l-8 8h9", 2],                              // +2
    ["M8 4h6q4 0 4 4v6q0 4-4 4H8q-4 0-4-4V8q0-4 4-4z", "B", 1.8],                  // B
    ["M11 3l8 8v2l-8-4-8 4v-2zM11 12l8 6h-3l-5-3-5 3H3z"],                         // two up
    ["", "M4 5h14M4 9h14M4 13h14M4 17h14M5 6l3 3M17 6l-3 3M5 14l3 3M17 14l-3 3", 1.5],
    ["", "M14 11a3 3 0 1 1-6 0a3 3 0 1 1 6 0M11 3v3M11 16v3M3 11h3M16 11h3M5 5l2 2"
        + "M15 15l2 2M17 5l-2 2M7 15l-2 2", 1.6],                                    // sun
    ["M14 4l5 4-5 4z", "M15 8H8q-3 0-3 3v3q0 3 3 3h9", 2.4],                       // turn
    ["M15 3l5 7-7 0zM7 19l-5-7 7 0z", "M5 10q2-6 9-4M17 12q-2 6-9 4", 3],          // cycle
    ["M3 7l5-4v8zM19 15l-5-4v8z", "M7 7h8l-8 8h8", 2.4],                           // Z
    ["M3 3h16v2H3zM3 17h16v2H3zM3 7h3v2H3zM3 12h3v2H3zM16 7h3v2h-3zM16 12h3v2h-3z",
        "M8 15V7l6 8V7", 2],                                                         // N
    ["M5 9h13q2 2 0 4H5q-2-2 0-4z"],                                               // minus
    ["", "M2 12h6M10 7q1-3 5-3t3 5l-8 8h9", 2],                                    // -2
    ["M2 13l5-4v8zM10 19q8 1 10-11-7 1-10 11z", "M7 13h6M9 2l4 12", 2],
    ["M4 4h11L4 15zM18 9l-9 10V9z"],                                               // corners
    ["", "M4 8l2-1v9M11.500 7a2.500 4 0 1 0 .1 0M17 7v8q0 1 2 1M15 10h4"
        + "M6 4q5-3 10 0M6 18q5 3 10 0", 1.5],                                       // 10t
    ["M3 3h4v4H3zM15 3h4v4h-4zM3 9h4v4H3zM15 9h4v4h-4zM3 15h4v4H3zM9 15h4v4H9z"
        + "M15 15h4v4h-4z", "M9.500 3.500h3v3h-3zM9.500 9.500h3v3h-3z", 1],           // grid
    ["M4 4h14v15h-4v-8l-3-3-3 3v8H4z"],                                            // arch
    ["M3 17q-1-7 6-8l10-6-2 5 2 0-4 4 2 1-6 3q-2 4-8 1z", "M8 15q-3 0-2-2t3 0", 1],
    ["M3 3h4l4 4 4-4h4v2l-8 7-8-7zM3 10h4l4 4 4-4h4v2l-8 7-8-7z"],                 // two down
    ["M4 4q7 2 14 0v7q-1 6-7 8-6-2-7-8zM9.500 7v3h-3v3h3v3h3v-3h3v-3h-3V7z"],      // shield
    ["M11 11L3 3h6zM11 11l8-8v6zM11 11l8 8h-6zM11 11l-8 8v-6z"],                   // pinwheel
    ["M19 3l-6 8h3L3 19l6-8H6z"],                                                  // bolt
    ["M11 3l3 5h-6zM3 4h6L4 9zM19 4h-6l5 5zM11 14a2.500 2.500 0 1 0 .1 0",
        "M11 7v8M5 6l6 7 6-7", 2],                                                   // split
];
// Strokes for the digits 1..8 and the letter B, in a box 6 wide and 9 high around (0, 0).
const GLYPHS = [
    "M-2-2.500L1-4.500V4.500", "M-3-2.500q0-2 3-2t3 2q0 1-2 3l-4 4h6", "M-3-4.500h5l-3 4q4 0 4 2.500t-5 2",
    "M1 4.500v-9l-4 6.500h6", "M3-4.500h-5l-.5 4q6-2 5.500 2t-6 2.500", 
    "M2-4.500q-5 1-5 6t3 3q3 0 3-3t-6-1",
    "M-3-4.500h6l-4 9", "M0-.5q-5-2 0-4q5 2 0 4q-6 2.500 0 5q6-2.500 0-5",
];
const B = "M9 7v8h3q4-2 0-4q3-2 0-4zM9 11h3";

const poly = (g, style, ...p) => {
    g.beginPath();
    for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
    g.fillStyle = style;
    g.fill();
};
const ramp = (g, x0, y0, x1, y1, ...stops) => {
    const r = g.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((c, i) => r.addColorStop(i / (stops.length - 1), c));
    return r;
};
const rect = (g, style, x, y, w, h) => { g.fillStyle = style; g.fillRect(x, y, w, h); };
const stroke = (g, path, style, width) => {
    g.strokeStyle = style;
    g.lineWidth = width;
    g.stroke(new Path2D(path));
};

function bevel(g, colours, inset) {
    const [top, lip, f0, f1, f2, s0, s1, foot, side, rim, left, q0, q1] =
        colours.match(/.{6}/g).map((c) => "#" + c);
    rect(g, ramp(g, 0, 4, 0, 20, f0, f1, f2), 0, 0, 22, 22);
    poly(g, ramp(g, 0, 0, 0, 4, top, lip), 0, 0, 22, 0, 18, 4, 1, 4);
    poly(g, ramp(g, 0, 15, 0, 20, s0, s1), 1, 21, 7, 15, 15, 15, 21, 21);
    poly(g, side, 15, 7, 22, 0, 22, 22, 15, 15);
    rect(g, foot, 0, 20, 22, 2);
    rect(g, rim, 20, 1, 2, 20);
    rect(g, left, 0, 1, 1, 20);
    const fill = ramp(g, 7, 7, 15, 15, q1, q1);
    if (inset) poly(g, q1, 7, 15, 15, 7, 15, 15);
    rect(g, inset === 2 ? f1 : inset ? q0 : fill, 7, 7, 8, 8);
    if (!inset) poly(g, q0, 7, 7, 11, 7, 11, 8, 8, 11, 7, 11);
    if (inset === 2) poly(g, q0, 7, 15, 15, 7, 15, 15);
}

function frame(g) {
    rect(g, "#555555", 0, 0, 22, 22);
    poly(g, ramp(g, 0, 0, 0, 2, "#adadae", "#929292"), 0, 0, 22, 0, 20, 2, 2, 2);
    poly(g, "#242424", 0, 22, 22, 22, 20, 20, 2, 20);
    poly(g, "#2c2c2c", 22, 0, 22, 22, 20, 20, 20, 2);
    rect(g, "#353535", 2, 20, 18, 1);
}

function item(g, n, small) {
    const t = TILES[n < 0x1a ? "red" : n < 0x24 ? "blue" : "green"];
    frame(g);
    rect(g, ramp(g, 2, 2, 20, 20, t[0], t[0], t[1], t[1]), 2, 2, 18, 18);
    poly(g, "#00000026", 20, 2, 20, 20, 18, 18, 18, 4);                   // inner bevel
    poly(g, "#00000018", 2, 20, 4, 18, 18, 18, 20, 20);
    poly(g, "#ffffff14", 2, 2, 4, 4, 4, 18, 2, 20);
    const [fill, line, width] = SIGNS[n - 0x10];
    const path = line === "B" ? B : line;
    g.lineJoin = "miter";
    if (!small) {                                   // dark outline under the sign
        if (fill) stroke(g, fill, t[1], 1.6);
        if (path && line !== "B") stroke(g, path, t[1], width + 1.6);
    }
    const ink = ramp(g, 4, 4, 18, 18, t[2], t[2], t[3], t[3]);
    if (fill) { g.fillStyle = ink; g.fill(new Path2D(fill), "evenodd"); }
    if (path) stroke(g, path, line === "B" ? t[1] : ink, width);
}

// Bombs: a red glow that darkens as the count rises; below 13 px a grey tile with a dark disc.
function bomb(g, n, small) {
    const k = (n - 0x27) / 7;
    frame(g);
    if (small) rect(g, ramp(g, 0, 2, 0, 20, "#aaaaa0", "#77776e"), 2, 2, 18, 18);
    else rect(g, ramp(g, 2, 2, 20, 20, "#d8283c", "#b00018"), 2, 2, 18, 18);
    const r = g.createRadialGradient(11, 11, 0, 11, 11, 10);
    const red = (from, to, t = k) => `rgb(${Math.round(from + (to - from) * Math.min(t, 1))},0,0)`;
    if (small) {
        ["#1c1c18", "#1c1c18", "#1c1c1800"].forEach((c, i) => r.addColorStop([0, 0.85, 1][i], c));
    } else {                                        // ring stays bright, the centre goes black
        r.addColorStop(0.3, n === 0x27 ? "#d07070" : red(190, 0, k * 2));
        r.addColorStop(0.55, red(225, 0, k * 1.6));
        r.addColorStop(0.7, red(255, 7));
        r.addColorStop(0.8, red(255, 90));
        r.addColorStop(0.92, "rgba(232,20,40,0)");
    }
    rect(g, r, 2, 2, 18, 18);
    g.save();
    g.translate(11, 11.300);
    g.scale(0.9, 0.95);
    g.lineJoin = g.lineCap = "round";
    if (!small) stroke(g, GLYPHS[n - 0x27], "#500000a0", 4.200);
    stroke(g, GLYPHS[n - 0x27], "#ffffff", small ? 2 : 2.500);
    g.restore();
}

function star(g, n) {
    rect(g, ramp(g, 0, 0, 0, 22, "#22b4ff", "#1478e8", "#003c80"), 0, 0, 22, 22);
    poly(g, "#ffffff22", 0, 0, 11, 11, 0, 22);
    poly(g, "#00206040", 22, 0, 11, 11, 22, 22);
    const p = "M11 2.500l2.600 5.600 6 .8-4.400 4.200 1.100 6.200-5.300-3-5.300 3 1.100-6.200"
        + "-4.400-4.200 6-.8z";
    stroke(g, p, "#1060c0", 2);
    g.fillStyle = n === 0x3a ? "#ffc040" : "#ff9808";
    g.fill(new Path2D(p));
    rect(g, "#ffffffd0", 6, 8.500, 2, 2);
}

function cell(g, n, small) {
    if (n >= 0x10 && n <= 0x26) return item(g, n, small);
    if (n >= 0x27 && n <= 0x2e) return bomb(g, n, small);
    if (n === 0x3a || n === 0x3b) return star(g, n);
    bevel(g, BLOCKS[n], n === 0x0e ? 1 : n === 0x0f ? 2 : 0);
    if (n === 0x3c) {                               // arrow on grey
        g.fillStyle = "#505050";
        g.fill(new Path2D("M11 5l6 6h-3v5H8v-5H5z"));
    }
    if (n === 0x42) {                               // crossed block
        stroke(g, "M6 6l10 10M16 6L6 16", "#363636", 3);
        stroke(g, "M3.500 3.500h15v15h-15z", "#404040", 1);
    }
}

const CELLS = 67, painted = {};

/** More than the monitor's own pixels, if it has several to one of the page's. */
const SCALE = Math.max(1, Math.ceil(devicePixelRatio || 1));

/** All cells in this size, on one canvas. */
function blocks(size) {
    if (painted[size]) return painted[size];
    const canvas = document.createElement("canvas"), side = size * SCALE;
    Object.assign(canvas, { width: CELLS * side, height: side });
    const context = canvas.getContext("2d");
    for (let number = 1; number < CELLS; number++) {
        context.save();
        context.setTransform(side / 22, 0, 0, side / 22, number * side, 0);
        context.beginPath();
        context.rect(0, 0, 22, 22);
        context.clip();
        cell(context, number, size < 13);
        context.restore();
    }
    return painted[size] = canvas;
}

/** An empty canvas, `SCALE` times as fine as the page. */
export function canvasOf(width, height) {
    const canvas = document.createElement("canvas");
    Object.assign(canvas, { width: width * SCALE, height: height * SCALE });
    Object.assign(canvas.style, { width: `${width}px`, height: `${height}px` });
    canvas.getContext("2d").scale(SCALE, SCALE);
    return canvas;
}

/** Puts a cell on such a canvas. */
export function drawBlock(context, cell, size, x, y) {
    const side = size * SCALE;
    context.drawImage(blocks(size), cell * side, 0, side, side, x, y, size, size);
}
