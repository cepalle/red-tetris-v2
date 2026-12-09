import { describe, expect, it } from 'vitest';
import { applyMove, createEmptyGrid, createInitialPlayerState, spawnNextPiece } from '@common/engine';
import { createRng, extendPieceStream } from '@common/randomizer';
import { BOARD_WIDTH, CellType, DEFAULT_ROOM_OPTIONS, type PieceType } from '@common/types';
import { planBotActions } from '@server/BotAI';

describe('BotAI', () => {
  it('plans a valid move sequence that completes a line when available', () => {
    const stream: PieceType[] = [1, 2, 3, 4, 5, 6, 7];
    let bot = createInitialPlayerState({
      id: 'bot-1',
      name: 'BOT',
      isMaster: false,
      isBot: true,
      botDifficulty: 'master',
      status: 'playing',
    });
    bot = spawnNextPiece(bot, stream).player;

    // Fill bottom row except columns 3..6 so horizontal I-piece clears the line cleanly
    const grid = createEmptyGrid(20);
    const bottom = grid.length - 1;
    for (let x = 0; x < BOARD_WIDTH; x++) {
      if (x < 3 || x > 6) {
        grid[bottom][x] = CellType.J;
      }
    }
    bot = { ...bot, grid };

    const actions = planBotActions(bot, stream, 'master', createRng(7));
    expect(actions[actions.length - 1]).toBe('DROP');

    let seq = 1;
    let current = bot;
    for (const act of actions) {
      const res = applyMove(current, act, stream, DEFAULT_ROOM_OPTIONS, () => seq++);
      current = res.player;
    }

    expect(current.lines).toBe(1);
    expect(current.piecesPlaced).toBe(1);
  });

  it('plays cleanly over multiple consecutive pieces without crashing', () => {
    const rng = createRng(2026);
    const stream = extendPieceStream([], 35, rng);
    let bot = createInitialPlayerState({
      id: 'bot-1',
      name: 'BOT-HARD',
      isMaster: false,
      isBot: true,
      botDifficulty: 'hard',
      status: 'playing',
    });
    bot = spawnNextPiece(bot, stream).player;

    let seq = 1;
    for (let pieceIdx = 0; pieceIdx < 12; pieceIdx++) {
      const actions = planBotActions(bot, stream, 'hard', rng);
      for (const act of actions) {
        bot = applyMove(bot, act, stream, DEFAULT_ROOM_OPTIONS, () => seq++).player;
      }
      expect(bot.status).toBe('playing');
    }
    expect(bot.piecesPlaced).toBe(12);
  });
});
