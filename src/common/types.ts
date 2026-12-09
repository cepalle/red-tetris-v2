export const BOARD_WIDTH = 10;
export const BUFFER_ROWS = 4;
export const DEFAULT_VISIBLE_ROWS = 20;
export const MAX_EXTRA_ROWS = 8;
export const LOCK_DELAY_MS = 500;
export const MAX_LOCK_RESETS = 15;
export const GARBAGE_TELEGRAPH_MS = 500;
export const MAX_GARBAGE_PER_DROP = 8;
export const SPRINT_TARGET_LINES = 40;
export const NEXT_PREVIEW_COUNT = 5;

export enum CellType {
  Empty = 0,
  I = 1,
  J = 2,
  L = 3,
  O = 4,
  S = 5,
  T = 6,
  Z = 7,
  Garbage = 8,
  Indestructible = 9,
}

export type PieceType = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type RotationState = 0 | 1 | 2 | 3;

export type MoveAction =
  | 'LEFT'
  | 'RIGHT'
  | 'DOWN'
  | 'DROP'
  | 'ROT_CW'
  | 'ROT_CCW'
  | 'ROT_180'
  | 'HOLD';

export type GameMode = 'battle' | 'marathon' | 'sprint';
export type GarbageMode = 'holes' | 'indestructible' | 'off';
export type TargetMode = 'all' | 'random' | 'leader';
export type BotDifficulty = 'easy' | 'medium' | 'hard' | 'master';
export type RoomPhase = 'lobby' | 'countdown' | 'playing' | 'finished';
export type PlayerStatus = 'ready' | 'playing' | 'won' | 'lost' | 'spectator';

export interface Pos {
  x: number;
  y: number;
}

export interface ActivePiece {
  type: PieceType;
  rot: RotationState;
  pos: Pos;
}

export interface GarbageEntry {
  id: number;
  lines: number;
  holeX: number;
  remainingMs: number;
  fromName: string;
}

export interface RoomOptions {
  mode: GameMode;
  startLevel: number;
  garbageMode: GarbageMode;
  targetMode: TargetMode;
  groundResizer: boolean;
}

export const DEFAULT_ROOM_OPTIONS: RoomOptions = {
  mode: 'battle',
  startLevel: 1,
  garbageMode: 'holes',
  targetMode: 'all',
  groundResizer: false,
};

export interface FxEvent {
  seq: number;
  kind:
    | 'clear'
    | 'tspin'
    | 'tetris'
    | 'perfect_clear'
    | 'hard_drop'
    | 'garbage_in'
    | 'garbage_sent'
    | 'level_up'
    | 'ko'
    | 'win';
  label?: string;
  lines?: number;
  clearedRows?: number[];
  combo?: number;
  b2b?: boolean;
  isMini?: boolean;
  amount?: number;
}

export interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  timestamp: number;
  isSystem?: boolean;
}

export interface PlayerEngineState {
  id: string;
  name: string;
  isMaster: boolean;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
  status: PlayerStatus;
  grid: CellType[][];
  visibleRows: number;
  activePiece: ActivePiece | null;
  pieceIndex: number;
  holdPiece: PieceType | null;
  canHold: boolean;
  pendingGarbage: GarbageEntry[];
  score: number;
  level: number;
  lines: number;
  combo: number;
  b2b: boolean;
  wins: number;
  piecesPlaced: number;
  garbageSent: number;
  startedAtMs: number;
  finishedAtMs?: number;
  gravityAccMs: number;
  lockTimerMs: number;
  lockResets: number;
  grounded: boolean;
  lastMoveWasRotation: boolean;
  lastKickIndex: number;
  lastFx?: FxEvent;
}

export interface PlayerSnapshot {
  id: string;
  name: string;
  isMaster: boolean;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
  status: PlayerStatus;
  grid: CellType[][];
  visibleRows: number;
  activePiece: ActivePiece | null;
  ghostY: number | null;
  holdPiece: PieceType | null;
  canHold: boolean;
  nextPieces: PieceType[];
  pendingGarbage: GarbageEntry[];
  score: number;
  level: number;
  lines: number;
  combo: number;
  b2b: boolean;
  pps: number;
  apm: number;
  wins: number;
  spectrum: number[];
  lastFx?: FxEvent;
  finishTimeMs?: number;
}

export interface RoomSnapshot {
  roomName: string;
  phase: RoomPhase;
  countdownValue: number;
  elapsedMs: number;
  options: RoomOptions;
  players: PlayerSnapshot[];
  winnerName?: string;
  chat: ChatMessage[];
}

export interface RoomSummary {
  roomName: string;
  phase: RoomPhase;
  mode: GameMode;
  playerCount: number;
  humanCount: number;
  botCount: number;
  playerNames: string[];
}
