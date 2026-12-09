import { validateName } from '@common/protocol';
import type { RoomSummary } from '@common/types';
import { GameRoom, type TypedSocket } from '@server/GameRoom';

export class RoomManager {
  private rooms = new Map<string, GameRoom>();
  private socketToRoom = new Map<string, string>();
  private lobbySubscribers = new Set<TypedSocket>();

  getRoomCount(): number {
    return this.rooms.size;
  }

  getTotalHumanCount(): number {
    let total = 0;
    for (const room of this.rooms.values()) {
      total += room.getHumanCount();
    }
    return total;
  }

  getSummaries(): RoomSummary[] {
    return Array.from(this.rooms.values()).map((r) => r.getSummary());
  }

  private broadcastLobby = (): void => {
    const summaries = this.getSummaries();
    for (const socket of this.lobbySubscribers) {
      socket.emit('lobby:rooms', summaries);
    }
  };

  private cleanupEmptyRooms(): void {
    let removedAny = false;
    for (const [name, room] of this.rooms.entries()) {
      if (room.getHumanCount() === 0) {
        room.dispose();
        this.rooms.delete(name);
        removedAny = true;
      }
    }
    if (removedAny) {
      this.broadcastLobby();
    }
  }

  private leaveCurrentRoom(socket: TypedSocket): void {
    const roomName = this.socketToRoom.get(socket.id);
    if (!roomName) {
      return;
    }
    this.socketToRoom.delete(socket.id);
    const room = this.rooms.get(roomName);
    if (room) {
      room.removePlayer(socket.id);
      this.cleanupEmptyRooms();
    }
  }

  attachSocket(socket: TypedSocket): void {
    socket.on('lobby:subscribe', () => {
      this.lobbySubscribers.add(socket);
      socket.emit('lobby:rooms', this.getSummaries());
    });

    socket.on('lobby:unsubscribe', () => {
      this.lobbySubscribers.delete(socket);
    });

    socket.on('room:join', (payload) => {
      const roomName = validateName(payload?.roomName ?? '');
      const playerName = validateName(payload?.playerName ?? '');

      if (!roomName || !playerName) {
        socket.emit('room:error', {
          code: 'INVALID_NAME',
          message: 'Room and player names must be 2-16 characters (letters, numbers, _ or -).',
        });
        return;
      }

      const prevRoom = this.socketToRoom.get(socket.id);
      if (prevRoom && prevRoom !== roomName) {
        this.leaveCurrentRoom(socket);
      }

      let room = this.rooms.get(roomName);
      if (!room) {
        room = new GameRoom(roomName, {
          onSummaryChange: this.broadcastLobby,
          onPlayerKicked: (kickedSocket) => {
            this.socketToRoom.delete(kickedSocket.id);
            this.cleanupEmptyRooms();
          },
        });
        this.rooms.set(roomName, room);
      }

      if (room.hasPlayer(socket.id)) {
        return;
      }

      const ok = room.addHuman(socket, playerName, Boolean(payload?.spectate));
      if (!ok) {
        this.cleanupEmptyRooms();
        return;
      }

      this.socketToRoom.set(socket.id, roomName);
      this.lobbySubscribers.delete(socket);
      this.broadcastLobby();
    });

    socket.on('room:leave', () => {
      this.leaveCurrentRoom(socket);
      socket.emit('room:left', {});
    });

    socket.on('room:options', (patch) => {
      const roomName = this.socketToRoom.get(socket.id);
      if (!roomName) {
        return;
      }
      this.rooms.get(roomName)?.updateOptions(socket.id, patch ?? {});
    });

    socket.on('room:toggle_spectate', () => {
      const roomName = this.socketToRoom.get(socket.id);
      if (!roomName) {
        return;
      }
      this.rooms.get(roomName)?.toggleSpectate(socket.id);
    });

    socket.on('room:add_bot', (payload) => {
      const roomName = this.socketToRoom.get(socket.id);
      if (!roomName) {
        return;
      }
      const difficulty = payload?.difficulty ?? 'medium';
      this.rooms.get(roomName)?.addBot(socket.id, difficulty);
    });

    socket.on('room:remove_bot', (payload) => {
      const roomName = this.socketToRoom.get(socket.id);
      if (!roomName || !payload?.botId) {
        return;
      }
      this.rooms.get(roomName)?.removeBot(socket.id, payload.botId);
    });

    socket.on('room:kick', (payload) => {
      const roomName = this.socketToRoom.get(socket.id);
      if (!roomName || !payload?.targetId) {
        return;
      }
      this.rooms.get(roomName)?.kickPlayer(socket.id, payload.targetId);
    });

    socket.on('room:start', () => {
      const roomName = this.socketToRoom.get(socket.id);
      if (!roomName) {
        return;
      }
      this.rooms.get(roomName)?.startGame(socket.id);
    });

    socket.on('game:move', (payload) => {
      const roomName = this.socketToRoom.get(socket.id);
      if (!roomName || !payload?.action) {
        return;
      }
      this.rooms.get(roomName)?.handleMove(socket.id, payload.action);
    });

    socket.on('room:chat', (payload) => {
      const roomName = this.socketToRoom.get(socket.id);
      if (!roomName || typeof payload?.text !== 'string') {
        return;
      }
      this.rooms.get(roomName)?.sendChat(socket.id, payload.text);
    });

    socket.on('disconnect', () => {
      this.lobbySubscribers.delete(socket);
      this.leaveCurrentRoom(socket);
    });
  }

  dispose(): void {
    for (const room of this.rooms.values()) {
      room.dispose();
    }
    this.rooms.clear();
    this.socketToRoom.clear();
    this.lobbySubscribers.clear();
  }
}
