import { afterEach, describe, expect, it } from 'vitest';
import { io as ioc, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@common/protocol';
import type { RoomSnapshot, RoomSummary } from '@common/types';
import { createRedTetrisServer, type RedTetrisServer } from '@server/main';

type ClientSock = Socket<ServerToClientEvents, ClientToServerEvents>;

async function waitForEvent<T>(
  socket: ClientSock,
  event: keyof ServerToClientEvents,
  predicate: (data: T) => boolean = () => true,
  timeoutMs = 5000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler as never);
      reject(new Error(`Timed out waiting for ${String(event)}`));
    }, timeoutMs);

    const handler = (data: T) => {
      if (predicate(data)) {
        clearTimeout(timer);
        socket.off(event, handler as never);
        resolve(data);
      }
    };

    socket.on(event, handler as never);
  });
}

describe('Multiplayer Socket.IO Integration', () => {
  let server: RedTetrisServer | null = null;
  const clients: ClientSock[] = [];

  async function startTestServer(): Promise<string> {
    server = createRedTetrisServer();
    const port = await server.listen(0);
    return `http://127.0.0.1:${port}`;
  }

  async function connectClient(url: string): Promise<ClientSock> {
    const s: ClientSock = ioc(url, {
      transports: ['websocket'],
      forceNew: true,
    });
    clients.push(s);
    await new Promise<void>((resolve, reject) => {
      s.once('connect', () => resolve());
      s.once('connect_error', reject);
    });
    return s;
  }

  afterEach(async () => {
    for (const c of clients) {
      c.disconnect();
    }
    clients.length = 0;
    if (server) {
      await server.close();
      server = null;
    }
  });

  it('rejects duplicate player names and enforces master-only permissions', async () => {
    const url = await startTestServer();
    const p1 = await connectClient(url);
    const p2 = await connectClient(url);

    const p1Joined = waitForEvent<RoomSnapshot>(p1, 'room:state');
    p1.emit('room:join', { roomName: 'duel', playerName: 'Alice' });
    const snap1 = await p1Joined;
    expect(snap1.players[0].isMaster).toBe(true);

    // Duplicate name rejected
    const errPromise = waitForEvent<{ code: string }>(p2, 'room:error');
    p2.emit('room:join', { roomName: 'duel', playerName: 'Alice' });
    const err = await errPromise;
    expect(err.code).toBe('DUPLICATE_NAME');

    // Join with unique name
    const p2Joined = waitForEvent<RoomSnapshot>(p2, 'room:state');
    p2.emit('room:join', { roomName: 'duel', playerName: 'Bob' });
    const snap2 = await p2Joined;
    expect(snap2.players.length).toBe(2);
    expect(snap2.players.find((p) => p.name === 'Bob')?.isMaster).toBe(false);

    // Non-master cannot start or change options
    const notMasterErr = waitForEvent<{ code: string }>(p2, 'room:error');
    p2.emit('room:start');
    expect((await notMasterErr).code).toBe('NOT_MASTER');
  });

  it('shares the same piece sequence, transfers host on leave, and cleans up empty rooms with bots', async () => {
    const url = await startTestServer();
    const lobbyWatcher = await connectClient(url);
    const p1 = await connectClient(url);
    const p2 = await connectClient(url);

    lobbyWatcher.emit('lobby:subscribe');

    const p1Join = waitForEvent<RoomSnapshot>(p1, 'room:state');
    p1.emit('room:join', { roomName: 'arena1', playerName: 'Host' });
    await p1Join;

    const p2Join = waitForEvent<RoomSnapshot>(p2, 'room:state');
    p2.emit('room:join', { roomName: 'arena1', playerName: 'Challenger' });
    await p2Join;

    // Add a bot and start match
    const botAdded = waitForEvent<RoomSnapshot>(
      p1,
      'room:state',
      (s) => s.players.length === 3,
    );
    p1.emit('room:add_bot', { difficulty: 'medium' });
    await botAdded;

    const countdownSnapPromise = waitForEvent<RoomSnapshot>(
      p1,
      'room:state',
      (s) => s.phase === 'countdown',
    );
    p1.emit('room:start');
    const countdownSnap = await countdownSnapPromise;

    // All active players share exact same starting piece + next 5 queue
    const activePlayers = countdownSnap.players.filter((p) => p.status === 'playing');
    expect(activePlayers.length).toBe(3);
    expect(activePlayers[0].activePiece?.type).toBe(activePlayers[1].activePiece?.type);
    expect(activePlayers[0].nextPieces).toEqual(activePlayers[1].nextPieces);

    // Host leaves -> Challenger becomes master
    const hostTransfer = waitForEvent<RoomSnapshot>(
      p2,
      'room:state',
      (s) => s.players.some((p) => p.name === 'Challenger' && p.isMaster),
    );
    p1.emit('room:leave');
    const transferredSnap = await hostTransfer;
    expect(transferredSnap.players.find((p) => p.name === 'Challenger')?.isMaster).toBe(true);

    // Challenger leaves -> room still had 1 bot, must be destroyed completely since 0 humans remain!
    const emptyLobby = waitForEvent<RoomSummary[]>(
      lobbyWatcher,
      'lobby:rooms',
      (rooms) => rooms.length === 0,
    );
    p2.emit('room:leave');
    const roomsAfter = await emptyLobby;
    expect(roomsAfter).toEqual([]);
    expect(server?.roomManager.getRoomCount()).toBe(0);
  });

  it('plays with bots and prevents spectators from receiving garbage (V1 bug fix)', async () => {
    const url = await startTestServer();
    const p1 = await connectClient(url);
    const spec = await connectClient(url);

    const p1Join = waitForEvent<RoomSnapshot>(p1, 'room:state');
    p1.emit('room:join', { roomName: 'botbattle', playerName: 'Hero' });
    await p1Join;

    const specJoin = waitForEvent<RoomSnapshot>(spec, 'room:state');
    spec.emit('room:join', { roomName: 'botbattle', playerName: 'Viewer', spectate: true });
    const specSnap = await specJoin;
    expect(specSnap.players.find((p) => p.name === 'Viewer')?.status).toBe('spectator');

    const botAdd = waitForEvent<RoomSnapshot>(p1, 'room:state', (s) => s.players.length === 3);
    p1.emit('room:add_bot', { difficulty: 'master' });
    await botAdd;

    p1.emit('room:start');

    // Wait for countdown (2.4s) + bot to place pieces
    const playingSnap = await waitForEvent<RoomSnapshot>(
      p1,
      'room:state',
      (s) => {
        const bot = s.players.find((p) => p.isBot);
        return s.phase === 'playing' && Boolean(bot && bot.score > 0);
      },
      7000,
    );

    const viewer = playingSnap.players.find((p) => p.name === 'Viewer');
    expect(viewer?.status).toBe('spectator');
    expect(viewer?.pendingGarbage.length).toBe(0);
    expect(viewer?.grid.flat().every((c) => c === 0)).toBe(true);
  });
});
