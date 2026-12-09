import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@common/protocol';
import { RoomManager } from '@server/RoomManager';

export interface RedTetrisServer {
  app: express.Express;
  httpServer: http.Server;
  io: Server<ClientToServerEvents, ServerToClientEvents>;
  roomManager: RoomManager;
  listen: (port?: number) => Promise<number>;
  close: () => Promise<void>;
}

export function createRedTetrisServer(): RedTetrisServer {
  const app = express();
  const httpServer = http.createServer(app);
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
  });

  const roomManager = new RoomManager();

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      rooms: roomManager.getRoomCount(),
      players: roomManager.getTotalHumanCount(),
    });
  });

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const clientDistDir = path.resolve(__dirname, '../client');
  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/socket.io') || req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  io.on('connection', (socket) => {
    roomManager.attachSocket(socket);
  });

  const listen = (port = Number(process.env.PORT) || 4433): Promise<number> =>
    new Promise((resolve) => {
      httpServer.listen(port, () => {
        const addr = httpServer.address();
        const boundPort = typeof addr === 'object' && addr ? addr.port : port;
        resolve(boundPort);
      });
    });

  const close = async (): Promise<void> => {
    roomManager.dispose();
    await new Promise<void>((resolve) => {
      io.close(() => {
        resolve();
      });
    });
  };

  return { app, httpServer, io, roomManager, listen, close };
}

const isEntrypoint =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  const server = createRedTetrisServer();
  const port = Number(process.env.PORT) || 4433;
  server.listen(port).then((boundPort) => {
    console.log(`Red Tetris V2 server listening on http://localhost:${boundPort}`);
  });
}
