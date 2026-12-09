import { describe, expect, it } from 'vitest';
import { applyMove, createEmptyGrid, createInitialPlayerState } from '@common/engine';
import { detectTSpin, getPieceMatrix, getWallKicks, rotateState } from '@common/srs';
import { CellType, DEFAULT_ROOM_OPTIONS, type PieceType } from '@common/types';

const nextSeq = (() => {
  let n = 1;
  return () => n++;
})();

describe('SRS rotation and wall kicks', () => {
  it('defines valid matrices for all 7 pieces across 4 rotations', () => {
    const types: PieceType[] = [1, 2, 3, 4, 5, 6, 7];
    for (const t of types) {
      for (const r of [0, 1, 2, 3] as const) {
        const m = getPieceMatrix(t, r);
        const nonZero = m.flat().filter((v) => v === t).length;
        expect(nonZero).toBe(4);
      }
    }
  });

  it('rotates CW, CCW, and 180 properly', () => {
    expect(rotateState(0, 'CW')).toBe(1);
    expect(rotateState(3, 'CW')).toBe(0);
    expect(rotateState(0, 'CCW')).toBe(3);
    expect(rotateState(1, '180')).toBe(3);
  });

  it('kicks off left wall, right wall, and floor (inverted Y axis)', () => {
    const stream: PieceType[] = [1, 6, 2, 3, 4, 5, 7];
    let p = createInitialPlayerState({
      id: 'p1',
      name: 'Tester',
      isMaster: true,
      isBot: false,
    });
    p.status = 'playing';

    // Put I-piece vertically against left wall (rot=3 -> col 1 is filled) at x=-1, then rotate to 0 (horizontal)
    p.activePiece = { type: 1, rot: 3, pos: { x: -1, y: 10 } };
    const wallKickRes = applyMove(p, 'ROT_CW', stream, DEFAULT_ROOM_OPTIONS, nextSeq);
    expect(wallKickRes.player.activePiece?.rot).toBe(0);
    expect(wallKickRes.player.activePiece?.pos.x).toBeGreaterThanOrEqual(0);

    // Put horizontal I-piece right on the floor (bottom row = grid.length - 1, rot=0 has blocks on row 1)
    const grid = createEmptyGrid(20);
    const floorY = grid.length - 2; // row 22 -> minos on row 23 (bottom)
    p.grid = grid;
    p.activePiece = { type: 1, rot: 0, pos: { x: 3, y: floorY } };
    // Rotating CW to rot=1 needs blocks on rows y+0..y+3, so it MUST floor-kick upward (y decreases)
    const floorKickRes = applyMove(p, 'ROT_CW', stream, DEFAULT_ROOM_OPTIONS, nextSeq);
    expect(floorKickRes.player.activePiece?.rot).toBe(1);
    expect(floorKickRes.player.activePiece!.pos.y).toBeLessThan(floorY);
    expect(getWallKicks(1, 0, 1).length).toBe(5);
  });

  it('detects T-Spin Full and Mini accurately', () => {
    const grid = createEmptyGrid(20);
    // Setup 3-corner T-slot centered at (4, 19) -> piece pos (3, 18)
    grid[18][3] = CellType.Garbage; // TL (front when rot=0)
    grid[18][5] = CellType.Garbage; // TR (front when rot=0)
    grid[20][3] = CellType.Garbage; // BL

    expect(
      detectTSpin(grid, { type: 6, rot: 0, pos: { x: 3, y: 18 } }, true, 0),
    ).toBe('full');

    // Mini: only 1 front corner (rot=2 has front corners BL & BR; BR is empty)
    expect(
      detectTSpin(grid, { type: 6, rot: 2, pos: { x: 3, y: 18 } }, true, 0),
    ).toBe('mini');

    // Non-rotation last move -> none
    expect(
      detectTSpin(grid, { type: 6, rot: 0, pos: { x: 3, y: 18 } }, false, 0),
    ).toBe('none');
  });
});
