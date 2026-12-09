import { describe, expect, it } from 'vitest';
import { createRng, extendPieceStream, generateBag } from '@common/randomizer';

describe('7-bag randomizer', () => {
  it('produces deterministic bags for the same seed', () => {
    const rngA = createRng(1337);
    const rngB = createRng(1337);
    expect(generateBag(rngA)).toEqual(generateBag(rngB));
    expect(generateBag(rngA)).toEqual(generateBag(rngB));
  });

  it('maintains the 7-bag invariant across extended streams', () => {
    const rng = createRng(42);
    const stream = extendPieceStream([], 70, rng);
    expect(stream.length).toBeGreaterThanOrEqual(70);
    expect(stream.length % 7).toBe(0);

    for (let i = 0; i < stream.length; i += 7) {
      const bag = stream.slice(i, i + 7);
      const unique = new Set(bag);
      expect(unique.size).toBe(7);
      expect([...unique].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    }
  });

  it('preserves prefix when extending an existing stream', () => {
    const rng = createRng(99);
    const initial = extendPieceStream([], 14, rng);
    const extended = extendPieceStream(initial, 35, rng);
    expect(extended.slice(0, 14)).toEqual(initial);
    expect(extended.length).toBeGreaterThanOrEqual(35);
  });
});
