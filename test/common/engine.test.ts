import { describe, expect, it } from 'vitest';
import {
  applyGarbageLines,
  applyMove,
  clearCompletedLines,
  computeVisibleRows,
  createEmptyGrid,
  createInitialPlayerState,
  spawnNextPiece,
  tickPlayer,
} from '@common/engine';
import {
  BOARD_WIDTH,
  BUFFER_ROWS,
  CellType,
  DEFAULT_ROOM_OPTIONS,
  LOCK_DELAY_MS,
  MAX_LOCK_RESETS,
  type PieceType,
} from '@common/types';

function makeSeq() {
  let n = 1;
  return () => n++;
}

describe('Tetris Engine', () => {
  it('scores soft drop and hard drop accurately', () => {
    const stream: PieceType[] = [4, 1, 2, 3, 5, 6, 7];
    let player = createInitialPlayerState({
      id: 'p1',
      name: 'Alice',
      isMaster: true,
      isBot: false,
      status: 'playing',
    });
    player = spawnNextPiece(player, stream).player;

    const soft = applyMove(player, 'DOWN', stream, DEFAULT_ROOM_OPTIONS, makeSeq());
    expect(soft.player.score).toBe(1);
    expect(soft.player.activePiece?.pos.y).toBe(player.activePiece!.pos.y + 1);

    const hard = applyMove(soft.player, 'DROP', stream, DEFAULT_ROOM_OPTIONS, makeSeq());
    expect(hard.locked).toBe(true);
    expect(hard.player.score).toBeGreaterThan(10);
    expect(hard.player.piecesPlaced).toBe(1);
  });

  it('enforces hold once per piece lock and swaps cleanly afterwards', () => {
    const stream: PieceType[] = [1, 6, 4, 2, 3, 5, 7];
    let player = createInitialPlayerState({
      id: 'p1',
      name: 'Alice',
      isMaster: true,
      isBot: false,
      status: 'playing',
    });
    player = spawnNextPiece(player, stream).player;
    expect(player.activePiece?.type).toBe(1);

    const hold1 = applyMove(player, 'HOLD', stream, DEFAULT_ROOM_OPTIONS, makeSeq());
    expect(hold1.player.holdPiece).toBe(1);
    expect(hold1.player.activePiece?.type).toBe(6);
    expect(hold1.player.canHold).toBe(false);

    // Second hold before lock is ignored
    const hold2 = applyMove(hold1.player, 'HOLD', stream, DEFAULT_ROOM_OPTIONS, makeSeq());
    expect(hold2.player.activePiece?.type).toBe(6);
    expect(hold2.player.holdPiece).toBe(1);

    // Hard drop unlocks hold for next piece
    const dropped = applyMove(hold2.player, 'DROP', stream, DEFAULT_ROOM_OPTIONS, makeSeq());
    expect(dropped.player.canHold).toBe(true);
    expect(dropped.player.activePiece?.type).toBe(4);

    const hold3 = applyMove(dropped.player, 'HOLD', stream, DEFAULT_ROOM_OPTIONS, makeSeq());
    expect(hold3.player.holdPiece).toBe(4);
    expect(hold3.player.activePiece?.type).toBe(1);
  });

  it('handles lock delay and caps lock resets at 15', () => {
    const stream: PieceType[] = [4, 1, 2, 3, 5, 6, 7];
    const seq = makeSeq();
    let player = createInitialPlayerState({
      id: 'p1',
      name: 'Alice',
      isMaster: true,
      isBot: false,
      status: 'playing',
    });
    player = spawnNextPiece(player, stream).player;
    // Place O-piece right on the floor
    const floorY = player.grid.length - 2;
    player = {
      ...player,
      activePiece: { type: 4, rot: 0, pos: { x: 4, y: floorY } },
      grounded: true,
    };

    // Shift left/right 15 times while ticking 100ms between moves -> resets timer each time
    for (let i = 0; i < MAX_LOCK_RESETS; i++) {
      player = tickPlayer(player, 200, stream, DEFAULT_ROOM_OPTIONS, seq).player;
      expect(player.piecesPlaced).toBe(0);
      player = applyMove(
        player,
        i % 2 === 0 ? 'LEFT' : 'RIGHT',
        stream,
        DEFAULT_ROOM_OPTIONS,
        seq,
      ).player;
      expect(player.lockTimerMs).toBe(0);
    }

    // 16th move no longer resets lockTimerMs
    player = tickPlayer(player, 200, stream, DEFAULT_ROOM_OPTIONS, seq).player;
    player = applyMove(player, 'LEFT', stream, DEFAULT_ROOM_OPTIONS, seq).player;
    expect(player.lockTimerMs).toBe(200);

    // Remaining 300ms locks the piece
    const finalRes = tickPlayer(player, LOCK_DELAY_MS - 200, stream, DEFAULT_ROOM_OPTIONS, seq);
    expect(finalRes.locked).toBe(true);
    expect(finalRes.player.piecesPlaced).toBe(1);
  });

  it('adds multi-line hole-punched garbage properly without row aliasing (V1 bug fix)', () => {
    const grid = createEmptyGrid(20);
    grid[grid.length - 1][0] = CellType.I;

    const { grid: garbageGrid, pushedOut } = applyGarbageLines(grid, 4, 5, 'holes');
    expect(pushedOut).toBe(false);
    expect(garbageGrid.length).toBe(BUFFER_ROWS + 20);

    // Check bottom 4 rows are independent arrays with hole at column 5
    const bottomRows = garbageGrid.slice(-4);
    for (const row of bottomRows) {
      expect(row[5]).toBe(CellType.Empty);
      expect(row[0]).toBe(CellType.Garbage);
    }
    // Mutating one added row must not affect the other 3 (no shared array reference)
    bottomRows[0][5] = CellType.T;
    expect(bottomRows[1][5]).toBe(CellType.Empty);

    // Filling column 5 clears all 4 garbage rows cleanly
    for (let r = garbageGrid.length - 4; r < garbageGrid.length; r++) {
      garbageGrid[r][5] = CellType.I;
    }
    const cleared = clearCompletedLines(garbageGrid);
    expect(cleared.clearedRows.length).toBe(4);
  });

  it('never clears indestructible garbage rows even when full', () => {
    const grid = createEmptyGrid(20);
    const { grid: steelGrid } = applyGarbageLines(grid, 2, 0, 'indestructible');
    expect(steelGrid[steelGrid.length - 1].every((c) => c === CellType.Indestructible)).toBe(true);

    const cleared = clearCompletedLines(steelGrid);
    expect(cleared.clearedRows.length).toBe(0);
    expect(cleared.grid[cleared.grid.length - 1][0]).toBe(CellType.Indestructible);
  });

  it('cancels pending garbage with outgoing lines and awards Perfect Clear + B2B', () => {
    const stream: PieceType[] = [1, 1, 2, 3, 4, 5, 6, 7];
    const seq = makeSeq();
    let player = createInitialPlayerState({
      id: 'p1',
      name: 'Alice',
      isMaster: true,
      isBot: false,
      status: 'playing',
    });
    player = spawnNextPiece(player, stream).player;

    // Fill bottom 4 rows except column 9, leaving a clean 4-line Tetris well that also yields Perfect Clear!
    const grid = createEmptyGrid(20);
    for (let y = grid.length - 4; y < grid.length; y++) {
      for (let x = 0; x < BOARD_WIDTH - 1; x++) {
        grid[y][x] = CellType.J;
      }
    }
    player = {
      ...player,
      grid,
      b2b: true,
      activePiece: { type: 1, rot: 1, pos: { x: 7, y: 10 } }, // vertical I on col 9 (x + 2 = 9)
      pendingGarbage: [
        { id: 1, lines: 5, holeX: 3, remainingMs: 0, fromName: 'Bob' },
      ],
    };

    const res = applyMove(player, 'DROP', stream, DEFAULT_ROOM_OPTIONS, seq);
    // Tetris (4) + B2B (+1) + Perfect Clear (+6) = 11 outgoing garbage!
    // Cancels all 5 pending garbage -> 6 outgoing garbage remaining!
    expect(res.outgoingGarbage).toBe(6);
    expect(res.player.pendingGarbage.length).toBe(0);
    expect(res.player.b2b).toBe(true);
    expect(res.fxEvents.some((e) => e.kind === 'perfect_clear')).toBe(true);
  });

  it('computes groundResizer extra rows correctly', () => {
    expect(computeVisibleRows({ ...DEFAULT_ROOM_OPTIONS, groundResizer: false }, 5)).toBe(20);
    expect(computeVisibleRows({ ...DEFAULT_ROOM_OPTIONS, groundResizer: true }, 1)).toBe(20);
    expect(computeVisibleRows({ ...DEFAULT_ROOM_OPTIONS, groundResizer: true }, 3)).toBe(24);
    expect(computeVisibleRows({ ...DEFAULT_ROOM_OPTIONS, groundResizer: true }, 10)).toBe(28);
  });
});
