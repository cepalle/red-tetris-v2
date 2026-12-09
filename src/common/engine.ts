import { getGravityIntervalMs, getLevelForLines } from '@common/gravity';
import { evaluateClear } from '@common/scoring';
import {
  detectTSpin,
  getPieceMatrix,
  getSpawnPos,
  getWallKicks,
  rotateState,
} from '@common/srs';
import {
  BOARD_WIDTH,
  BUFFER_ROWS,
  CellType,
  DEFAULT_VISIBLE_ROWS,
  LOCK_DELAY_MS,
  MAX_EXTRA_ROWS,
  MAX_GARBAGE_PER_DROP,
  MAX_LOCK_RESETS,
  NEXT_PREVIEW_COUNT,
  SPRINT_TARGET_LINES,
  type ActivePiece,
  type BotDifficulty,
  type FxEvent,
  type GarbageEntry,
  type GarbageMode,
  type MoveAction,
  type PieceType,
  type PlayerEngineState,
  type PlayerSnapshot,
  type Pos,
  type RoomOptions,
  type RotationState,
} from '@common/types';

export interface MoveOutcome {
  player: PlayerEngineState;
  outgoingGarbage: number;
  fxEvents: FxEvent[];
  locked: boolean;
  toppedOut: boolean;
  sprintCompleted: boolean;
}

export function createEmptyGrid(visibleRows: number = DEFAULT_VISIBLE_ROWS): CellType[][] {
  const totalRows = BUFFER_ROWS + visibleRows;
  return Array.from({ length: totalRows }, () =>
    Array<CellType>(BOARD_WIDTH).fill(CellType.Empty),
  );
}

export function cloneGrid(grid: readonly (readonly CellType[])[]): CellType[][] {
  return grid.map((row) => [...row]);
}

export function computeVisibleRows(options: RoomOptions, activePlayerCount: number): number {
  if (!options.groundResizer) {
    return DEFAULT_VISIBLE_ROWS;
  }
  const extra = Math.min(MAX_EXTRA_ROWS, Math.max(0, activePlayerCount - 1) * 2);
  return DEFAULT_VISIBLE_ROWS + extra;
}

export function hasCollision(
  grid: readonly (readonly CellType[])[],
  type: PieceType,
  rot: RotationState,
  pos: Pos,
): boolean {
  const matrix = getPieceMatrix(type, rot);
  for (let my = 0; my < matrix.length; my++) {
    const row = matrix[my];
    for (let mx = 0; mx < row.length; mx++) {
      if (row[mx] === 0) {
        continue;
      }
      const gx = pos.x + mx;
      const gy = pos.y + my;
      if (gx < 0 || gx >= BOARD_WIDTH || gy >= grid.length) {
        return true;
      }
      if (gy >= 0 && grid[gy][gx] !== CellType.Empty) {
        return true;
      }
    }
  }
  return false;
}

export function computeGhostY(
  grid: readonly (readonly CellType[])[],
  piece: ActivePiece,
): number {
  let y = piece.pos.y;
  while (!hasCollision(grid, piece.type, piece.rot, { x: piece.pos.x, y: y + 1 })) {
    y++;
  }
  return y;
}

export function computeSpectrum(
  grid: readonly (readonly CellType[])[],
  visibleRows: number,
): number[] {
  const totalRows = grid.length;
  const spectrum: number[] = [];
  for (let x = 0; x < BOARD_WIDTH; x++) {
    let height = 0;
    for (let y = BUFFER_ROWS; y < totalRows; y++) {
      if (grid[y][x] !== CellType.Empty) {
        height = Math.min(visibleRows, totalRows - y);
        break;
      }
    }
    spectrum.push(height);
  }
  return spectrum;
}

export function mergePieceIntoGrid(
  grid: readonly (readonly CellType[])[],
  piece: ActivePiece,
): { grid: CellType[][]; allInBuffer: boolean } {
  const nextGrid = cloneGrid(grid);
  const matrix = getPieceMatrix(piece.type, piece.rot);
  let allInBuffer = true;

  for (let my = 0; my < matrix.length; my++) {
    for (let mx = 0; mx < matrix[my].length; mx++) {
      if (matrix[my][mx] === 0) {
        continue;
      }
      const gx = piece.pos.x + mx;
      const gy = piece.pos.y + my;
      if (gy >= BUFFER_ROWS) {
        allInBuffer = false;
      }
      if (gy >= 0 && gy < nextGrid.length && gx >= 0 && gx < BOARD_WIDTH) {
        nextGrid[gy][gx] = piece.type as unknown as CellType;
      }
    }
  }

  return { grid: nextGrid, allInBuffer };
}

export function clearCompletedLines(
  grid: readonly (readonly CellType[])[],
): { grid: CellType[][]; clearedRows: number[] } {
  const clearedRows: number[] = [];
  const keptRows: CellType[][] = [];

  for (let y = 0; y < grid.length; y++) {
    const row = grid[y];
    const hasEmpty = row.some((cell) => cell === CellType.Empty);
    const hasIndestructible = row.some((cell) => cell === CellType.Indestructible);
    if (!hasEmpty && !hasIndestructible) {
      clearedRows.push(y);
    } else {
      keptRows.push([...row]);
    }
  }

  while (keptRows.length < grid.length) {
    keptRows.unshift(Array<CellType>(BOARD_WIDTH).fill(CellType.Empty));
  }

  return { grid: keptRows, clearedRows };
}

export function applyGarbageLines(
  grid: readonly (readonly CellType[])[],
  lines: number,
  holeX: number,
  mode: GarbageMode,
): { grid: CellType[][]; pushedOut: boolean } {
  if (lines <= 0 || mode === 'off') {
    return { grid: cloneGrid(grid), pushedOut: false };
  }

  const nextGrid = cloneGrid(grid);
  let pushedOut = false;
  const safeHole = Math.max(0, Math.min(BOARD_WIDTH - 1, holeX));

  for (let i = 0; i < lines; i++) {
    const removedTop = nextGrid.shift();
    if (removedTop && removedTop.some((cell) => cell !== CellType.Empty)) {
      pushedOut = true;
    }
    const garbageRow =
      mode === 'indestructible'
        ? Array<CellType>(BOARD_WIDTH).fill(CellType.Indestructible)
        : Array.from({ length: BOARD_WIDTH }, (_, x) =>
            x === safeHole ? CellType.Empty : CellType.Garbage,
          );
    nextGrid.push(garbageRow);
  }

  return { grid: nextGrid, pushedOut };
}

export function isBoardEmpty(grid: readonly (readonly CellType[])[]): boolean {
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < BOARD_WIDTH; x++) {
      if (grid[y][x] !== CellType.Empty) {
        return false;
      }
    }
  }
  return true;
}

export function createInitialPlayerState(params: {
  id: string;
  name: string;
  isMaster: boolean;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
  status?: PlayerEngineState['status'];
  visibleRows?: number;
  startLevel?: number;
  wins?: number;
}): PlayerEngineState {
  const visibleRows = params.visibleRows ?? DEFAULT_VISIBLE_ROWS;
  const startLevel = Math.max(1, params.startLevel ?? 1);
  return {
    id: params.id,
    name: params.name,
    isMaster: params.isMaster,
    isBot: params.isBot,
    botDifficulty: params.botDifficulty,
    status: params.status ?? 'ready',
    grid: createEmptyGrid(visibleRows),
    visibleRows,
    activePiece: null,
    pieceIndex: 0,
    holdPiece: null,
    canHold: true,
    pendingGarbage: [],
    score: 0,
    level: startLevel,
    lines: 0,
    combo: -1,
    b2b: false,
    wins: params.wins ?? 0,
    piecesPlaced: 0,
    garbageSent: 0,
    startedAtMs: 0,
    finishedAtMs: undefined,
    gravityAccMs: 0,
    lockTimerMs: 0,
    lockResets: 0,
    grounded: false,
    lastMoveWasRotation: false,
    lastKickIndex: 0,
    lastFx: undefined,
  };
}

export function spawnPieceFromType(
  grid: readonly (readonly CellType[])[],
  type: PieceType,
): { piece: ActivePiece; toppedOut: boolean } {
  const pos = getSpawnPos(type);
  const piece: ActivePiece = { type, rot: 0, pos };
  if (hasCollision(grid, type, 0, pos)) {
    const elevated: Pos = { x: pos.x, y: pos.y - 1 };
    if (!hasCollision(grid, type, 0, elevated)) {
      return {
        piece: { type, rot: 0, pos: elevated },
        toppedOut: false,
      };
    }
    return { piece, toppedOut: true };
  }
  return { piece, toppedOut: false };
}

export function spawnNextPiece(
  player: PlayerEngineState,
  pieceStream: readonly PieceType[],
): { player: PlayerEngineState; toppedOut: boolean } {
  const nextType = pieceStream[player.pieceIndex];
  if (nextType === undefined) {
    throw new Error(`Piece stream exhausted at index ${player.pieceIndex}`);
  }
  const { piece, toppedOut } = spawnPieceFromType(player.grid, nextType);
  const grounded = hasCollision(player.grid, piece.type, piece.rot, {
    x: piece.pos.x,
    y: piece.pos.y + 1,
  });
  return {
    player: {
      ...player,
      activePiece: toppedOut ? null : piece,
      pieceIndex: player.pieceIndex + 1,
      canHold: true,
      gravityAccMs: 0,
      lockTimerMs: 0,
      lockResets: 0,
      grounded,
      lastMoveWasRotation: false,
      lastKickIndex: 0,
      status: toppedOut ? 'lost' : player.status,
    },
    toppedOut,
  };
}

function updateLockGrounded(
  player: PlayerEngineState,
  piece: ActivePiece,
  wasActionReset: boolean,
): PlayerEngineState {
  const grounded = hasCollision(player.grid, piece.type, piece.rot, {
    x: piece.pos.x,
    y: piece.pos.y + 1,
  });

  if (!grounded) {
    return {
      ...player,
      activePiece: piece,
      grounded: false,
      lockTimerMs: 0,
    };
  }

  if (wasActionReset && player.grounded && player.lockResets < MAX_LOCK_RESETS) {
    return {
      ...player,
      activePiece: piece,
      grounded: true,
      lockTimerMs: 0,
      lockResets: player.lockResets + 1,
    };
  }

  return {
    ...player,
    activePiece: piece,
    grounded: true,
  };
}

function cancelPendingGarbage(
  pending: readonly GarbageEntry[],
  outgoing: number,
): { remainingPending: GarbageEntry[]; remainingOutgoing: number } {
  let attack = outgoing;
  const nextPending: GarbageEntry[] = [];

  for (const entry of pending) {
    if (attack <= 0) {
      nextPending.push(entry);
      continue;
    }
    if (attack >= entry.lines) {
      attack -= entry.lines;
    } else {
      nextPending.push({ ...entry, lines: entry.lines - attack });
      attack = 0;
    }
  }

  return { remainingPending: nextPending, remainingOutgoing: attack };
}

function lockCurrentPiece(
  player: PlayerEngineState,
  piece: ActivePiece,
  pieceStream: readonly PieceType[],
  options: RoomOptions,
  nextFxSeq: () => number,
  bonusScore: number,
  wasHardDrop: boolean,
): MoveOutcome {
  const fxEvents: FxEvent[] = [];
  const tSpin = detectTSpin(
    player.grid,
    piece,
    player.lastMoveWasRotation,
    player.lastKickIndex,
  );

  const { grid: mergedGrid, allInBuffer } = mergePieceIntoGrid(player.grid, piece);
  if (allInBuffer) {
    const koFx: FxEvent = { seq: nextFxSeq(), kind: 'ko', label: 'TOP OUT' };
    return {
      player: {
        ...player,
        grid: mergedGrid,
        activePiece: null,
        status: 'lost',
        score: player.score + bonusScore,
        lastFx: koFx,
      },
      outgoingGarbage: 0,
      fxEvents: [koFx],
      locked: true,
      toppedOut: true,
      sprintCompleted: false,
    };
  }

  const { grid: clearedGrid, clearedRows } = clearCompletedLines(mergedGrid);
  const linesCleared = clearedRows.length;
  const nextCombo = linesCleared > 0 ? player.combo + 1 : -1;
  const perfectClear = linesCleared > 0 && isBoardEmpty(clearedGrid);

  const evalResult = evaluateClear({
    linesCleared,
    tSpin,
    level: player.level,
    combo: Math.max(0, nextCombo),
    b2b: player.b2b,
    perfectClear,
  });

  const nextTotalLines = player.lines + linesCleared;
  const nextLevel =
    options.mode === 'sprint'
      ? player.level
      : getLevelForLines(options.startLevel, nextTotalLines);

  if (nextLevel > player.level) {
    fxEvents.push({
      seq: nextFxSeq(),
      kind: 'level_up',
      label: `LEVEL ${nextLevel}`,
      amount: nextLevel,
    });
  }

  if (wasHardDrop && linesCleared === 0 && tSpin === 'none') {
    fxEvents.push({
      seq: nextFxSeq(),
      kind: 'hard_drop',
    });
  }

  if (linesCleared > 0 || tSpin !== 'none') {
    let kind: FxEvent['kind'] = 'clear';
    if (perfectClear) {
      kind = 'perfect_clear';
    } else if (tSpin !== 'none') {
      kind = 'tspin';
    } else if (linesCleared >= 4) {
      kind = 'tetris';
    }
    fxEvents.push({
      seq: nextFxSeq(),
      kind,
      label: evalResult.label || undefined,
      lines: linesCleared,
      clearedRows,
      combo: nextCombo > 0 ? nextCombo : undefined,
      b2b: player.b2b && evalResult.nextB2b && linesCleared > 0,
      isMini: tSpin === 'mini',
      amount: evalResult.garbageOut,
    });
  }

  // Cancel incoming garbage with our outgoing attack
  const { remainingPending, remainingOutgoing } = cancelPendingGarbage(
    player.pendingGarbage,
    evalResult.garbageOut,
  );

  // If no lines were cleared, apply ready garbage lines up to cap
  let gridAfterGarbage = clearedGrid;
  let nextPending = remainingPending;
  let garbagePushedOut = false;

  if (linesCleared === 0 && options.garbageMode !== 'off' && remainingPending.length > 0) {
    let budget = MAX_GARBAGE_PER_DROP;
    const stillWaiting: GarbageEntry[] = [];
    let totalApplied = 0;

    for (const entry of remainingPending) {
      if (entry.remainingMs > 0 || budget <= 0) {
        stillWaiting.push(entry);
        continue;
      }
      const toApply = Math.min(entry.lines, budget);
      const res = applyGarbageLines(
        gridAfterGarbage,
        toApply,
        entry.holeX,
        options.garbageMode,
      );
      gridAfterGarbage = res.grid;
      if (res.pushedOut) {
        garbagePushedOut = true;
      }
      budget -= toApply;
      totalApplied += toApply;
      if (entry.lines > toApply) {
        stillWaiting.push({ ...entry, lines: entry.lines - toApply });
      }
    }

    nextPending = stillWaiting;
    if (totalApplied > 0) {
      fxEvents.push({
        seq: nextFxSeq(),
        kind: 'garbage_in',
        amount: totalApplied,
        label: `+${totalApplied} GARBAGE`,
      });
    }
  }

  let updatedPlayer: PlayerEngineState = {
    ...player,
    grid: gridAfterGarbage,
    activePiece: null,
    pendingGarbage: nextPending,
    score: player.score + bonusScore + evalResult.scoreDelta,
    level: nextLevel,
    lines: nextTotalLines,
    combo: nextCombo,
    b2b: evalResult.nextB2b,
    piecesPlaced: player.piecesPlaced + 1,
    garbageSent: player.garbageSent + remainingOutgoing,
  };

  if (options.mode === 'sprint' && nextTotalLines >= SPRINT_TARGET_LINES) {
    const winFx: FxEvent = { seq: nextFxSeq(), kind: 'win', label: '40L COMPLETE!' };
    fxEvents.push(winFx);
    return {
      player: {
        ...updatedPlayer,
        status: 'won',
        wins: updatedPlayer.wins + 1,
        lastFx: winFx,
      },
      outgoingGarbage: remainingOutgoing,
      fxEvents,
      locked: true,
      toppedOut: false,
      sprintCompleted: true,
    };
  }

  if (garbagePushedOut) {
    const koFx: FxEvent = { seq: nextFxSeq(), kind: 'ko', label: 'TOP OUT' };
    fxEvents.push(koFx);
    return {
      player: {
        ...updatedPlayer,
        status: 'lost',
        lastFx: koFx,
      },
      outgoingGarbage: remainingOutgoing,
      fxEvents,
      locked: true,
      toppedOut: true,
      sprintCompleted: false,
    };
  }

  const spawned = spawnNextPiece(updatedPlayer, pieceStream);
  updatedPlayer = spawned.player;

  if (spawned.toppedOut) {
    const koFx: FxEvent = { seq: nextFxSeq(), kind: 'ko', label: 'BLOCK OUT' };
    fxEvents.push(koFx);
  }

  const finalFx = fxEvents.length > 0 ? fxEvents[fxEvents.length - 1] : player.lastFx;
  return {
    player: {
      ...updatedPlayer,
      lastFx: finalFx,
    },
    outgoingGarbage: remainingOutgoing,
    fxEvents,
    locked: true,
    toppedOut: spawned.toppedOut,
    sprintCompleted: false,
  };
}

function emptyOutcome(player: PlayerEngineState): MoveOutcome {
  return {
    player,
    outgoingGarbage: 0,
    fxEvents: [],
    locked: false,
    toppedOut: false,
    sprintCompleted: false,
  };
}

export function applyMove(
  player: PlayerEngineState,
  action: MoveAction,
  pieceStream: readonly PieceType[],
  options: RoomOptions,
  nextFxSeq: () => number,
): MoveOutcome {
  if (player.status !== 'playing' || !player.activePiece) {
    return emptyOutcome(player);
  }

  const piece = player.activePiece;

  if (action === 'HOLD') {
    if (!player.canHold) {
      return emptyOutcome(player);
    }
    const currentType = piece.type;
    if (player.holdPiece === null) {
      const nextType = pieceStream[player.pieceIndex];
      if (nextType === undefined) {
        return emptyOutcome(player);
      }
      const { piece: spawned, toppedOut } = spawnPieceFromType(player.grid, nextType);
      const nextPlayer = updateLockGrounded(
        {
          ...player,
          holdPiece: currentType,
          canHold: false,
          pieceIndex: player.pieceIndex + 1,
          gravityAccMs: 0,
          lockTimerMs: 0,
          lockResets: 0,
          lastMoveWasRotation: false,
          lastKickIndex: 0,
          status: toppedOut ? 'lost' : player.status,
          activePiece: toppedOut ? null : spawned,
        },
        spawned,
        false,
      );
      return {
        player: toppedOut ? { ...nextPlayer, activePiece: null, status: 'lost' } : nextPlayer,
        outgoingGarbage: 0,
        fxEvents: toppedOut ? [{ seq: nextFxSeq(), kind: 'ko', label: 'BLOCK OUT' }] : [],
        locked: false,
        toppedOut,
        sprintCompleted: false,
      };
    }

    const { piece: swapped, toppedOut } = spawnPieceFromType(player.grid, player.holdPiece);
    const nextPlayer = updateLockGrounded(
      {
        ...player,
        holdPiece: currentType,
        canHold: false,
        gravityAccMs: 0,
        lockTimerMs: 0,
        lockResets: 0,
        lastMoveWasRotation: false,
        lastKickIndex: 0,
        status: toppedOut ? 'lost' : player.status,
        activePiece: toppedOut ? null : swapped,
      },
      swapped,
      false,
    );
    return {
      player: toppedOut ? { ...nextPlayer, activePiece: null, status: 'lost' } : nextPlayer,
      outgoingGarbage: 0,
      fxEvents: toppedOut ? [{ seq: nextFxSeq(), kind: 'ko', label: 'BLOCK OUT' }] : [],
      locked: false,
      toppedOut,
      sprintCompleted: false,
    };
  }

  if (action === 'LEFT' || action === 'RIGHT') {
    const dx = action === 'LEFT' ? -1 : 1;
    const candidatePos: Pos = { x: piece.pos.x + dx, y: piece.pos.y };
    if (hasCollision(player.grid, piece.type, piece.rot, candidatePos)) {
      return emptyOutcome(player);
    }
    const movedPiece: ActivePiece = { ...piece, pos: candidatePos };
    const nextPlayer = updateLockGrounded(
      {
        ...player,
        lastMoveWasRotation: false,
        lastKickIndex: 0,
      },
      movedPiece,
      true,
    );
    return emptyOutcome(nextPlayer);
  }

  if (action === 'DOWN') {
    const candidatePos: Pos = { x: piece.pos.x, y: piece.pos.y + 1 };
    if (hasCollision(player.grid, piece.type, piece.rot, candidatePos)) {
      return emptyOutcome({
        ...player,
        grounded: true,
      });
    }
    const movedPiece: ActivePiece = { ...piece, pos: candidatePos };
    const nextPlayer = updateLockGrounded(
      {
        ...player,
        score: player.score + 1,
        gravityAccMs: 0,
        lastMoveWasRotation: false,
        lastKickIndex: 0,
      },
      movedPiece,
      false,
    );
    return emptyOutcome(nextPlayer);
  }

  if (action === 'DROP') {
    const ghostY = computeGhostY(player.grid, piece);
    const dropDist = Math.max(0, ghostY - piece.pos.y);
    const droppedPiece: ActivePiece = {
      ...piece,
      pos: { x: piece.pos.x, y: ghostY },
    };
    return lockCurrentPiece(
      player,
      droppedPiece,
      pieceStream,
      options,
      nextFxSeq,
      dropDist * 2,
      true,
    );
  }

  // Rotation: ROT_CW, ROT_CCW, ROT_180
  const dir = action === 'ROT_CW' ? 'CW' : action === 'ROT_CCW' ? 'CCW' : '180';
  const nextRot = rotateState(piece.rot, dir);
  const kicks = getWallKicks(piece.type, piece.rot, nextRot);

  for (let i = 0; i < kicks.length; i++) {
    const [dx, dy] = kicks[i];
    const testPos: Pos = {
      x: piece.pos.x + dx,
      y: piece.pos.y - dy, // grid +y is downward, SRS +y is upward
    };
    if (!hasCollision(player.grid, piece.type, nextRot, testPos)) {
      const rotatedPiece: ActivePiece = {
        type: piece.type,
        rot: nextRot,
        pos: testPos,
      };
      const nextPlayer = updateLockGrounded(
        {
          ...player,
          lastMoveWasRotation: true,
          lastKickIndex: i,
        },
        rotatedPiece,
        true,
      );
      return emptyOutcome(nextPlayer);
    }
  }

  return emptyOutcome(player);
}

export function tickPlayer(
  player: PlayerEngineState,
  deltaMs: number,
  pieceStream: readonly PieceType[],
  options: RoomOptions,
  nextFxSeq: () => number,
): MoveOutcome {
  if (player.status !== 'playing' || !player.activePiece) {
    return emptyOutcome(player);
  }

  // 1. Tick garbage telegraph timers
  const nextPending = player.pendingGarbage.map((entry) => ({
    ...entry,
    remainingMs: Math.max(0, entry.remainingMs - deltaMs),
  }));

  let workingPlayer: PlayerEngineState = {
    ...player,
    pendingGarbage: nextPending,
  };

  // 2. Advance gravity if not grounded
  const piece = workingPlayer.activePiece!;
  const isGroundedNow = hasCollision(workingPlayer.grid, piece.type, piece.rot, {
    x: piece.pos.x,
    y: piece.pos.y + 1,
  });

  if (!isGroundedNow) {
    const interval = getGravityIntervalMs(workingPlayer.level);
    let acc = workingPlayer.gravityAccMs + deltaMs;
    let currentPiece = piece;

    while (acc >= interval) {
      const nextY = currentPiece.pos.y + 1;
      if (hasCollision(workingPlayer.grid, currentPiece.type, currentPiece.rot, { x: currentPiece.pos.x, y: nextY })) {
        break;
      }
      currentPiece = {
        ...currentPiece,
        pos: { x: currentPiece.pos.x, y: nextY },
      };
      acc -= interval;
      workingPlayer = {
        ...workingPlayer,
        lastMoveWasRotation: false,
        lastKickIndex: 0,
      };
    }

    const nowGrounded = hasCollision(
      workingPlayer.grid,
      currentPiece.type,
      currentPiece.rot,
      { x: currentPiece.pos.x, y: currentPiece.pos.y + 1 },
    );

    workingPlayer = {
      ...workingPlayer,
      activePiece: currentPiece,
      gravityAccMs: nowGrounded ? 0 : acc,
      grounded: nowGrounded,
      lockTimerMs: nowGrounded ? workingPlayer.lockTimerMs : 0,
    };

    return emptyOutcome(workingPlayer);
  }

  // 3. Increment lock delay timer when grounded
  const nextLockMs = workingPlayer.lockTimerMs + deltaMs;
  if (nextLockMs >= LOCK_DELAY_MS) {
    return lockCurrentPiece(
      workingPlayer,
      piece,
      pieceStream,
      options,
      nextFxSeq,
      0,
      false,
    );
  }

  return emptyOutcome({
    ...workingPlayer,
    grounded: true,
    lockTimerMs: nextLockMs,
  });
}

export function toPlayerSnapshot(
  player: PlayerEngineState,
  pieceStream: readonly PieceType[],
  elapsedMs: number,
): PlayerSnapshot {
  const ghostY =
    player.activePiece && player.status === 'playing'
      ? computeGhostY(player.grid, player.activePiece)
      : null;

  const nextPieces: PieceType[] =
    player.status === 'playing' || player.status === 'ready'
      ? pieceStream.slice(player.pieceIndex, player.pieceIndex + NEXT_PREVIEW_COUNT)
      : [];

  const activeDurationSec = Math.max(
    0.5,
    ((player.finishedAtMs ?? elapsedMs) - player.startedAtMs) / 1000,
  );
  const pps =
    player.piecesPlaced > 0 ? Number((player.piecesPlaced / activeDurationSec).toFixed(2)) : 0;
  const apm =
    player.garbageSent > 0
      ? Number(((player.garbageSent * 60) / activeDurationSec).toFixed(1))
      : 0;

  return {
    id: player.id,
    name: player.name,
    isMaster: player.isMaster,
    isBot: player.isBot,
    botDifficulty: player.botDifficulty,
    status: player.status,
    grid: player.grid,
    visibleRows: player.visibleRows,
    activePiece: player.activePiece,
    ghostY,
    holdPiece: player.holdPiece,
    canHold: player.canHold,
    nextPieces,
    pendingGarbage: player.pendingGarbage,
    score: player.score,
    level: player.level,
    lines: player.lines,
    combo: Math.max(0, player.combo),
    b2b: player.b2b,
    pps,
    apm,
    wins: player.wins,
    spectrum: computeSpectrum(player.grid, player.visibleRows),
    lastFx: player.lastFx,
    finishTimeMs:
      player.finishedAtMs !== undefined
        ? Math.max(0, player.finishedAtMs - player.startedAtMs)
        : undefined,
  };
}
