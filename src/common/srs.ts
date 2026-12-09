import {
  BOARD_WIDTH,
  BUFFER_ROWS,
  CellType,
  type ActivePiece,
  type PieceType,
  type Pos,
  type RotationState,
} from '@common/types';

type Matrix = readonly (readonly number[])[];
type KickOffset = readonly [number, number];

const PIECE_MATRICES: Record<PieceType, readonly [Matrix, Matrix, Matrix, Matrix]> = {
  // 1: I (4x4)
  1: [
    [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 0, 1, 0],
      [0, 0, 1, 0],
      [0, 0, 1, 0],
      [0, 0, 1, 0],
    ],
    [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
    ],
    [
      [0, 1, 0, 0],
      [0, 1, 0, 0],
      [0, 1, 0, 0],
      [0, 1, 0, 0],
    ],
  ],
  // 2: J (3x3)
  2: [
    [
      [2, 0, 0],
      [2, 2, 2],
      [0, 0, 0],
    ],
    [
      [0, 2, 2],
      [0, 2, 0],
      [0, 2, 0],
    ],
    [
      [0, 0, 0],
      [2, 2, 2],
      [0, 0, 2],
    ],
    [
      [0, 2, 0],
      [0, 2, 0],
      [2, 2, 0],
    ],
  ],
  // 3: L (3x3)
  3: [
    [
      [0, 0, 3],
      [3, 3, 3],
      [0, 0, 0],
    ],
    [
      [0, 3, 0],
      [0, 3, 0],
      [0, 3, 3],
    ],
    [
      [0, 0, 0],
      [3, 3, 3],
      [3, 0, 0],
    ],
    [
      [3, 3, 0],
      [0, 3, 0],
      [0, 3, 0],
    ],
  ],
  // 4: O (4x4)
  4: [
    [
      [0, 4, 4, 0],
      [0, 4, 4, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 4, 4, 0],
      [0, 4, 4, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 4, 4, 0],
      [0, 4, 4, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 4, 4, 0],
      [0, 4, 4, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
  ],
  // 5: S (3x3)
  5: [
    [
      [0, 5, 5],
      [5, 5, 0],
      [0, 0, 0],
    ],
    [
      [0, 5, 0],
      [0, 5, 5],
      [0, 0, 5],
    ],
    [
      [0, 0, 0],
      [0, 5, 5],
      [5, 5, 0],
    ],
    [
      [5, 0, 0],
      [5, 5, 0],
      [0, 5, 0],
    ],
  ],
  // 6: T (3x3)
  6: [
    [
      [0, 6, 0],
      [6, 6, 6],
      [0, 0, 0],
    ],
    [
      [0, 6, 0],
      [0, 6, 6],
      [0, 6, 0],
    ],
    [
      [0, 0, 0],
      [6, 6, 6],
      [0, 6, 0],
    ],
    [
      [0, 6, 0],
      [6, 6, 0],
      [0, 6, 0],
    ],
  ],
  // 7: Z (3x3)
  7: [
    [
      [7, 7, 0],
      [0, 7, 7],
      [0, 0, 0],
    ],
    [
      [0, 0, 7],
      [0, 7, 7],
      [0, 7, 0],
    ],
    [
      [0, 0, 0],
      [7, 7, 0],
      [0, 7, 7],
    ],
    [
      [0, 7, 0],
      [7, 7, 0],
      [7, 0, 0],
    ],
  ],
};

// Official SRS kick tables (+y is UP; apply as testY = pos.y - dy in top-down grid)
const JLSTZ_KICKS: Record<string, readonly KickOffset[]> = {
  '0->1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '1->0': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '1->2': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '2->1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '2->3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '3->2': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '3->0': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '0->3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
};

const I_KICKS: Record<string, readonly KickOffset[]> = {
  '0->1': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  '1->0': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  '1->2': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  '2->1': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  '2->3': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  '3->2': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  '3->0': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  '0->3': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
};

const KICKS_180: Record<string, readonly KickOffset[]> = {
  '0->2': [[0, 0], [0, 1], [1, 1], [-1, 1], [1, 0], [-1, 0]],
  '2->0': [[0, 0], [0, -1], [-1, -1], [1, -1], [-1, 0], [1, 0]],
  '1->3': [[0, 0], [1, 0], [1, 2], [1, 1], [0, 2], [0, 1]],
  '3->1': [[0, 0], [-1, 0], [-1, 2], [-1, 1], [0, 2], [0, 1]],
};

export function getPieceMatrix(type: PieceType, rot: RotationState): Matrix {
  return PIECE_MATRICES[type][rot];
}

export function getSpawnPos(_type: PieceType): Pos {
  return { x: 3, y: BUFFER_ROWS - 2 };
}

export function getWallKicks(
  type: PieceType,
  from: RotationState,
  to: RotationState,
): readonly KickOffset[] {
  if (from === to) {
    return [[0, 0]];
  }
  if (type === 4) {
    return [[0, 0]];
  }
  const key = `${from}->${to}`;
  if (((from + 2) % 4) === to) {
    return KICKS_180[key] ?? [[0, 0]];
  }
  if (type === 1) {
    return I_KICKS[key] ?? [[0, 0]];
  }
  return JLSTZ_KICKS[key] ?? [[0, 0]];
}

export function rotateState(
  rot: RotationState,
  dir: 'CW' | 'CCW' | '180',
): RotationState {
  if (dir === 'CW') {
    return ((rot + 1) % 4) as RotationState;
  }
  if (dir === 'CCW') {
    return ((rot + 3) % 4) as RotationState;
  }
  return ((rot + 2) % 4) as RotationState;
}

function isCornerOccupied(grid: readonly (readonly CellType[])[], x: number, y: number): boolean {
  if (x < 0 || x >= BOARD_WIDTH || y >= grid.length) {
    return true;
  }
  if (y < 0) {
    return false;
  }
  return grid[y][x] !== CellType.Empty;
}

export function detectTSpin(
  grid: readonly (readonly CellType[])[],
  piece: ActivePiece,
  lastMoveWasRotation: boolean,
  lastKickIndex: number,
): 'none' | 'mini' | 'full' {
  if (piece.type !== 6 || !lastMoveWasRotation) {
    return 'none';
  }
  const cx = piece.pos.x + 1;
  const cy = piece.pos.y + 1;

  const tl = isCornerOccupied(grid, cx - 1, cy - 1);
  const tr = isCornerOccupied(grid, cx + 1, cy - 1);
  const bl = isCornerOccupied(grid, cx - 1, cy + 1);
  const br = isCornerOccupied(grid, cx + 1, cy + 1);

  const count = (tl ? 1 : 0) + (tr ? 1 : 0) + (bl ? 1 : 0) + (br ? 1 : 0);
  if (count < 3) {
    return 'none';
  }

  let frontA = false;
  let frontB = false;
  switch (piece.rot) {
    case 0:
      frontA = tl;
      frontB = tr;
      break;
    case 1:
      frontA = tr;
      frontB = br;
      break;
    case 2:
      frontA = bl;
      frontB = br;
      break;
    case 3:
      frontA = tl;
      frontB = bl;
      break;
  }

  if ((frontA && frontB) || lastKickIndex === 4) {
    return 'full';
  }
  return 'mini';
}
