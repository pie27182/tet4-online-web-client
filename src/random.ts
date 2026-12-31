// MSVCR90's srand/rand in the Tet4 1.3.4 runtime. The state belongs to this client.
export class GameRandom {
    private state: number;

    constructor(seed: number) {
        this.state = seed >>> 0;
    }

    next() {
        this.state = (Math.imul(this.state, 214013) + 2531011) >>> 0;
        return (this.state >>> 16) & 0x7fff;
    }

    below(limit: number) {
        return this.next() % limit;
    }
}

export function seedFromQuery(search: string) {
    const text = new URLSearchParams(search).get("seed");
    if (text === null || !/^\d{1,10}$/.test(text)) return null;
    const seed = Number(text);
    return seed <= 0xffffffff ? seed : null;
}

// 0x4d0c50 seeds the process from _time64. The URL override allows fixed-seed tests.
export const gameRandom = new GameRandom(
    seedFromQuery(globalThis.location?.search ?? "") ?? Math.floor(Date.now() / 1000),
);

export const SHARED_BAG = "tet4-bag-v1";
const BAG_OFFER = [84, 52, 81, 63];       // T4Q?
const BAG_SEED = [84, 52, 81, 33];        // T4Q!

/** Only the host offers a seed. The server sends a distinct, confirmed packet. */
export function offerPieceSeed() {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(4));
    return [...BAG_OFFER, ...bytes];
}

export function confirmedPieceSeed(cells: ArrayLike<number> | undefined) {
    if (cells?.length !== 8 || !BAG_SEED.every((value, index) => cells[index] === value)) return null;
    return (cells[4] | cells[5] << 8 | cells[6] << 16 | cells[7] << 24) >>> 0;
}

export function randomBelow(random?: () => number) {
    return random ? (limit: number) => Math.floor(random() * limit)
        : (limit: number) => gameRandom.below(limit);
}
