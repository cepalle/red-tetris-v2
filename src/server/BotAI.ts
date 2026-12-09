import {
  clearCompletedLines,
  computeGhostY,
  hasCollision,
  mergePieceIntoGrid,
} from '@common/engine';
import { getPieceMatrix, getSpawnPos, getWallKicks, rotateState } from '@common/srs';
import {
  BOARD_WIDTH,
  CellType,
  type ActivePiece,
  type BotDifficulty,
  type MoveAction,
  type PieceType,
  type PlayerEngineState,
  type Pos,
  type RotationState,
} from '@common/types';

export interface BotConfig {
  actionIntervalMs: number;
  noise: number;
  useHold: boolean;
}

export const BOT_CONFIG: Record<BotDifficulty, BotConfig> = {
  easy: { actionIntervalMs: 260, noise: 3.5, useHold: false },
  medium: { actionIntervalMs: 145, noise: 0.9, useHold: true },
  hard: { actionIntervalMs: 85, noise: 0.2, useHold: true },
  master: { actionIntervalMs: 50, noise: 0, useHold: true },
};

function evaluateBoard(
  grid: readonly (readonly CellType[])[],
  linesCleared: number,
  difficulty: BotDifficulty,
): number {
  const rows = grid.length;
  const heights = new Array<number>(BOARD_WIDTH).fill(0);
  let holes = 0;
  let coveredCells = 0;

  for (let x = 0; x < BOARD_WIDTH; x++) {
    let seenBlock = false;
    let blocksAbove = 0;
    for (let y = 0; y < rows; y++) {
      if (grid[y][x] !== CellType.Empty) {
        if (!seenBlock) {
          seenBlock = true;
          heights[x] = rows - y;
        }
        blocksAbove++;
      } else if (seenBlock) {
        holes++;
        coveredCells += blocksAbove;
      }
    }
  }

  let aggregateHeight = 0;
  let maxHeight = 0;
  for (let x = 0; x < BOARD_WIDTH; x++) {
    aggregateHeight += heights[x];
    if (heights[x] > maxHeight) {
      maxHeight = heights[x];
    }
  }

  const useWell = (difficulty === 'hard' || difficulty === 'master') && maxHeight <= 11;
  const bumpLimit = useWell ? BOARD_WIDTH - 2 : BOARD_WIDTH - 1;
  let bumpiness = 0;
  for (let x = 0; x < bumpLimit; x++) {
    bumpiness += Math.abs(heights[x] - heights[x + 1]);
  }

  let clearReward = 0;
  if (difficulty === 'hard' || difficulty === 'master') {
    if (maxHeight > 12) {
      clearReward = linesCleared * 7.5;
    } else {
      const table = [0, 1.4, 3.8, 7.2, 16.5];
      clearReward = table[Math.min(4, linesCleared)];
    }
  } else {
    clearReward = linesCleared * 3.5;
  }

  let wellBonus = 0;
  if (useWell) {
    const wellDepth = Math.max(0, heights[BOARD_WIDTH - 2] - heights[BOARD_WIDTH - 1]);
    wellBonus = Math.min(4, wellDepth) * 0.55;
  }

  const dangerPenalty = maxHeight > 12 ? (maxHeight - 12) * 2.4 : 0;

  return (
    clearReward +
    wellBonus -
    aggregateHeight * 0.52 -
    holes * 6.8 -
    coveredCells * 0.25 -
    bumpiness * 0.36 -
    dangerPenalty
  );
}

function tryRotateFrom(
  grid: readonly (readonly CellType[])[],
  piece: ActivePiece,
  targetRot: RotationState,
): { piece: ActivePiece; actions: MoveAction[] } | null {
  if (piece.rot === targetRot) {
    return { piece, actions: [] };
  }

  const cw1 = rotateState(piece.rot, 'CW');
  const ccw1 = rotateState(piece.rot, 'CCW');
  const rot180 = rotateState(piece.rot, '180');

  let action: MoveAction;
  let dir: 'CW' | 'CCW' | '180';
  if (targetRot === cw1) {
    action = 'ROT_CW';
    dir = 'CW';
  } else if (targetRot === ccw1) {
    action = 'ROT_CCW';
    dir = 'CCW';
  } else if (targetRot === rot180) {
    action = 'ROT_180';
    dir = '180';
  } else {
    return null;
  }

  const nextRot = rotateState(piece.rot, dir);
  const kicks = getWallKicks(piece.type, piece.rot, nextRot);
  for (const [dx, dy] of kicks) {
    const testPos: Pos = { x: piece.pos.x + dx, y: piece.pos.y - dy };
    if (!hasCollision(grid, piece.type, nextRot, testPos)) {
      return {
        piece: { type: piece.type, rot: nextRot, pos: testPos },
        actions: [action],
      };
    }
  }

  return null;
}

function tryReachHorizontalX(
  grid: readonly (readonly CellType[])[],
  piece: ActivePiece,
  targetX: number,
): { piece: ActivePiece; actions: MoveAction[] } | null {
  const actions: MoveAction[] = [];
  let curX = piece.pos.x;
  const step = targetX > curX ? 1 : -1;
  const moveAction: MoveAction = step > 0 ? 'RIGHT' : 'LEFT';

  while (curX !== targetX) {
    const nextX = curX + step;
    if (hasCollision(grid, piece.type, piece.rot, { x: nextX, y: piece.pos.y })) {
      return null;
    }
    curX = nextX;
    actions.push(moveAction);
  }

  return {
    piece: { ...piece, pos: { x: curX, y: piece.pos.y } },
    actions,
  };
}

interface CandidatePlan {
  score: number;
  actions: MoveAction[];
}

function evaluateCandidatesForPiece(
  grid: readonly (readonly CellType[])[],
  startPiece: ActivePiece,
  prefixActions: MoveAction[],
  difficulty: BotDifficulty,
  rng: () => number,
): CandidatePlan[] {
  const config = BOT_CONFIG[difficulty];
  const plans: CandidatePlan[] = [];
  const rotCount = startPiece.type === 4 ? 1 : 4;

  for (let r = 0; r < rotCount; r++) {
    const targetRot = r as RotationState;
    const rotated = tryRotateFrom(grid, startPiece, targetRot);
    if (!rotated) {
      continue;
    }

    const matrix = getPieceMatrix(rotated.piece.type, rotated.piece.rot);
    const width = matrix[0]?.length ?? 3;

    for (let tx = -2; tx <= BOARD_WIDTH - width + 2; tx++) {
      const shifted = tryReachHorizontalX(grid, rotated.piece, tx);
      if (!shifted) {
        continue;
      }

      const ghostY = computeGhostY(grid, shifted.piece);
      const landed: ActivePiece = {
        ...shifted.piece,
        pos: { x: shifted.piece.pos.x, y: ghostY },
      };

      const { grid: merged, allInBuffer } = mergePieceIntoGrid(grid, landed);
      if (allInBuffer) {
        continue;
      }

      const { grid: cleared, clearedRows } = clearCompletedLines(merged);
      const rawScore = evaluateBoard(cleared, clearedRows.length, difficulty);
      const noiseOffset = config.noise > 0 ? (rng() * 2 - 1) * config.noise : 0;

      plans.push({
        score: rawScore + noiseOffset,
        actions: [...prefixActions, ...rotated.actions, ...shifted.actions, 'DROP'],
      });
    }
  }

  return plans;
}

export function planBotActions(
  player: PlayerEngineState,
  pieceStream: readonly PieceType[],
  difficulty: BotDifficulty,
  rng: () => number,
): MoveAction[] {
  if (!player.activePiece) {
    return ['DROP'];
  }

  const config = BOT_CONFIG[difficulty];
  const candidates: CandidatePlan[] = [
    ...evaluateCandidatesForPiece(player.grid, player.activePiece, [], difficulty, rng),
  ];

  if (config.useHold && player.canHold) {
    const holdType = player.holdPiece ?? pieceStream[player.pieceIndex];
    if (holdType !== undefined && holdType !== player.activePiece.type) {
      const spawnPos = getSpawnPos(holdType);
      if (!hasCollision(player.grid, holdType, 0, spawnPos)) {
        const holdPiece: ActivePiece = { type: holdType, rot: 0, pos: spawnPos };
        candidates.push(
          ...evaluateCandidatesForPiece(player.grid, holdPiece, ['HOLD'], difficulty, rng),
        );
      }
    }
  }

  if (candidates.length === 0) {
    return ['DROP'];
  }

  let best = candidates[0];
  for (let i = 1; i < candidates.length; i++) {
    if (candidates[i].score > best.score) {
      best = candidates[i];
    }
  }

  return best.actions;
}
