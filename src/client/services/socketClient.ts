import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@common/protocol';
import type { BotDifficulty, MoveAction, RoomOptions } from '@common/types';
import { soundEngine } from '@client/audio/SoundEngine';
import { useGameStore } from '@client/store/gameStore';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: ClientSocket | null = null;
let initialized = false;

export function parseHashInvite(): { roomName: string; playerName?: string } | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const raw = window.location.hash.replace(/^#/, '').trim();
  if (!raw) {
    return null;
  }
  const match = raw.match(/^([a-zA-Z0-9_-]{2,16})(?:\[([a-zA-Z0-9_-]{2,16})\])?$/);
  if (!match) {
    return null;
  }
  return {
    roomName: match[1],
    playerName: match[2],
  };
}

export function setHashInvite(roomName: string | null, playerName?: string | null): void {
  if (typeof window === 'undefined') {
    return;
  }
  if (!roomName) {
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    return;
  }
  const hash = playerName ? `#${roomName}[${playerName}]` : `#${roomName}`;
  if (window.location.hash !== hash) {
    window.history.replaceState(null, '', hash);
  }
}

export function initSocketClient(): ClientSocket {
  if (socket && initialized) {
    return socket;
  }

  socket = io({
    autoConnect: true,
    transports: ['websocket', 'polling'],
  });
  initialized = true;

  socket.on('connect', () => {
    useGameStore.getState().setConnected(true, socket?.id ?? null);
    if (!useGameStore.getState().room) {
      socket?.emit('lobby:subscribe');
    }
  });

  socket.on('disconnect', () => {
    useGameStore.getState().setConnected(false, null);
  });

  socket.on('lobby:rooms', (rooms) => {
    useGameStore.getState().setLobbyRooms(rooms);
  });

  socket.on('room:state', (snapshot) => {
    useGameStore.getState().setRoomSnapshot(snapshot);
  });

  socket.on('room:left', (payload) => {
    useGameStore.getState().clearRoom();
    if (payload?.reason) {
      useGameStore.getState().setError(payload.reason);
    }
    setHashInvite(null);
    socket?.emit('lobby:subscribe');
  });

  socket.on('room:error', (payload) => {
    useGameStore.getState().setError(payload.message);
  });

  return socket;
}

export const socketActions = {
  subscribeLobby(): void {
    initSocketClient().emit('lobby:subscribe');
  },

  unsubscribeLobby(): void {
    initSocketClient().emit('lobby:unsubscribe');
  },

  joinRoom(roomName: string, playerName: string, spectate = false): void {
    soundEngine.unlock();
    const s = initSocketClient();
    useGameStore.getState().setSession(roomName, playerName);
    setHashInvite(roomName, playerName);
    s.emit('room:join', { roomName, playerName, spectate });
  },

  leaveRoom(): void {
    const s = initSocketClient();
    s.emit('room:leave');
    useGameStore.getState().clearRoom();
    setHashInvite(null);
    s.emit('lobby:subscribe');
  },

  updateOptions(patch: Partial<RoomOptions>): void {
    initSocketClient().emit('room:options', patch);
  },

  toggleSpectate(): void {
    initSocketClient().emit('room:toggle_spectate');
  },

  addBot(difficulty: BotDifficulty): void {
    initSocketClient().emit('room:add_bot', { difficulty });
  },

  removeBot(botId: string): void {
    initSocketClient().emit('room:remove_bot', { botId });
  },

  kickPlayer(targetId: string): void {
    initSocketClient().emit('room:kick', { targetId });
  },

  startGame(): void {
    soundEngine.unlock();
    initSocketClient().emit('room:start');
  },

  sendMove(action: MoveAction): void {
    initSocketClient().emit('game:move', { action });
  },

  sendChat(text: string): void {
    initSocketClient().emit('room:chat', { text });
  },

  quickPlay(mode: 'bot' | 'sprint' | 'marathon', playerNameInput?: string): void {
    soundEngine.unlock();
    const s = initSocketClient();
    const cleanName = (playerNameInput ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 14);
    const playerName = cleanName.length >= 2 ? cleanName : `Player${Math.floor(10 + Math.random() * 89)}`;
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    const roomName = `${mode === 'bot' ? 'VS' : mode === 'sprint' ? '40L' : 'MAR'}-${suffix}`;

    useGameStore.getState().setSession(roomName, playerName);
    setHashInvite(roomName, playerName);

    const cleanup = () => {
      s.off('room:state', onRoomReady);
      s.off('room:error', onRoomErr);
    };

    const onRoomErr = () => {
      cleanup();
    };

    const onRoomReady = (snapshot: { roomName: string; phase: string }) => {
      if (snapshot.roomName !== roomName) {
        return;
      }
      cleanup();
      if (mode === 'sprint') {
        s.emit('room:options', { mode: 'sprint', garbageMode: 'off' });
      } else if (mode === 'marathon') {
        s.emit('room:options', { mode: 'marathon', garbageMode: 'off' });
      } else {
        s.emit('room:options', { mode: 'battle', garbageMode: 'holes' });
        s.emit('room:add_bot', { difficulty: 'medium' });
      }
      setTimeout(() => {
        s.emit('room:start');
      }, 60);
    };

    s.on('room:state', onRoomReady);
    s.once('room:error', onRoomErr);
    s.emit('room:join', { roomName, playerName });
  },
};
