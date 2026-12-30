// The blocks: the original's pictures, one cell beside the other, in each size that it has.

const SIZES = [22, 16, 12, 10], pictures: Record<number, HTMLCanvasElement> = {};

/** As many of the monitor's own pixels as there are to one of the page's, or more. */
export const BLOCK_SCALE = Math.max(1, Math.ceil(devicePixelRatio || 1));

export const loadBlocks = () => Promise.all(SIZES.map(async (size) => {
    const picture = new Image();
    picture.src = `/game/blocks-${size}.webp`;
    await picture.decode();
    const canvas = document.createElement("canvas");
    Object.assign(canvas, { width: picture.width * BLOCK_SCALE, height: size * BLOCK_SCALE });
    const context = canvas.getContext("2d");
    context.imageSmoothingEnabled = false;
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    pictures[size] = canvas;
}));

/** The decoded strip of blocks for one cell size, once loadBlocks has finished. */
export function blockPicture(size: number): HTMLCanvasElement | undefined {
    return pictures[size];
}

/** An empty canvas, `BLOCK_SCALE` times as fine as the page. */
export function canvasOf(width: number, height: number) {
    const canvas = document.createElement("canvas");
    Object.assign(canvas, { width: width * BLOCK_SCALE, height: height * BLOCK_SCALE });
    Object.assign(canvas.style, { width: `${width}px`, height: `${height}px` });
    canvas.getContext("2d").scale(BLOCK_SCALE, BLOCK_SCALE);
    return canvas;
}

/** Puts a cell on such a canvas. */
export function drawBlock(context, cell, size, x, y) {
    const side = size * BLOCK_SCALE;
    context.drawImage(pictures[size], cell * side, 0, side, side, x, y, size, size);
}
