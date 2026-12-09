import type {
  BotDifficulty,
  MoveAction,
  RoomOptions,
  RoomSnapshot,
  RoomSummary,
} from '@common/types';

const NAME_REGEX = /^[a-zA-Z0-9_-]{2,16}$/;

export function validateName(raw: string): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (!NAME_REGEX.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export interface ClientToServerEvents {
  'lobby:subscribe': () => void;
  'lobby:unsubscribe': () => void;
  'room:join': (payload: { roomName: string; playerName: string; spectate?: boolean }) => void;
  'room:leave': () => void;
  'room:options': (payload: Partial<RoomOptions>) => void;
  'room:toggle_spectate': () => void;
  'room:add_bot': (payload: { difficulty: BotDifficulty }) => void;
  'room:remove_bot': (payload: { botId: string }) => void;
  'room:kick': (payload: { targetId: string }) => void;
  'room:start': () => void;
  'game:move': (payload: { action: MoveAction }) => void;
  'room:chat': (payload: { text: string }) => void;
}

export interface ServerToClientEvents {
  'lobby:rooms': (rooms: RoomSummary[]) => void;
  'room:state': (snapshot: RoomSnapshot) => void;
  'room:left': (payload: { reason?: string }) => void;
  'room:error': (payload: { code: string; message: string }) => void;
}
