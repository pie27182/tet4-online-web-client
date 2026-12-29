// The blocks: the original's pictures, one cell beside the other, in each size that it has.

const SIZES = [22, 16, 12, 10], pictures = {};

/** As many of the monitor's own pixels as there are to one of the page's, or more. */
const SCALE = Math.max(1, Math.ceil(devicePixelRatio || 1));

export const loadBlocks = () => Promise.all(SIZES.map(async (size) => {
    const picture = new Image();
    picture.src = `game/blocks-${size}.webp`;
    await picture.decode();
    const canvas = document.createElement("canvas");
    Object.assign(canvas, { width: picture.width * SCALE, height: size * SCALE });
    const context = canvas.getContext("2d");
    context.imageSmoothingEnabled = false;
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    pictures[size] = canvas;
}));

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
    context.drawImage(pictures[size], cell * side, 0, side, side, x, y, size, size);
}
