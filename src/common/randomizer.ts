import type { PieceType } from '@common/types';

export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateBag(rng: () => number): PieceType[] {
  const bag: PieceType[] = [1, 2, 3, 4, 5, 6, 7];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = bag[i];
    bag[i] = bag[j];
    bag[j] = tmp;
  }
  return bag;
}

export function extendPieceStream(
  stream: readonly PieceType[],
  minLength: number,
  rng: () => number,
): PieceType[] {
  const next = [...stream];
  while (next.length < minLength) {
    next.push(...generateBag(rng));
  }
  return next;
}
