import { create } from 'zustand';
import type {
  BotDifficulty,
  MoveAction,
  RoomOptions,
  RoomSnapshot,
  RoomSummary,
} from '@common/types';

export interface GameStoreState {
  connected: boolean;
  socketId: string | null;
  playerName: string | null;
  roomName: string | null;
  rooms: RoomSummary[];
  room: RoomSnapshot | null;
  error: string | null;
  settingsOpen: boolean;
  setConnected: (connected: boolean, socketId?: string | null) => void;
  setLobbyRooms: (rooms: RoomSummary[]) => void;
  setRoomSnapshot: (room: RoomSnapshot) => void;
  setSession: (roomName: string | null, playerName: string | null) => void;
  setError: (error: string | null) => void;
  setSettingsOpen: (open: boolean) => void;
  clearRoom: () => void;
}

export const useGameStore = create<GameStoreState>((set) => ({
  connected: false,
  socketId: null,
  playerName: null,
  roomName: null,
  rooms: [],
  room: null,
  error: null,
  settingsOpen: false,
  setConnected: (connected, socketId = null) =>
    set((prev) => ({
      connected,
      socketId: connected ? (socketId ?? prev.socketId) : null,
      room: connected ? prev.room : null,
    })),
  setLobbyRooms: (rooms) => set({ rooms }),
  setRoomSnapshot: (room) =>
    set((prev) => ({
      room,
      roomName: room.roomName,
      playerName:
        prev.playerName ??
        room.players.find((p) => p.id === prev.socketId)?.name ??
        null,
      error: null,
    })),
  setSession: (roomName, playerName) => set({ roomName, playerName, error: null }),
  setError: (error) => set({ error }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  clearRoom: () => set({ room: null, roomName: null, playerName: null }),
}));

export type GameActions = {
  subscribeLobby: () => void;
  unsubscribeLobby: () => void;
  joinRoom: (roomName: string, playerName: string, spectate?: boolean) => void;
  leaveRoom: () => void;
  updateOptions: (patch: Partial<RoomOptions>) => void;
  toggleSpectate: () => void;
  addBot: (difficulty: BotDifficulty) => void;
  removeBot: (botId: string) => void;
  kickPlayer: (targetId: string) => void;
  startGame: () => void;
  sendMove: (action: MoveAction) => void;
  sendChat: (text: string) => void;
};
