import type { Socket } from 'socket.io';
import {
  applyMove,
  computeVisibleRows,
  createInitialPlayerState,
  spawnNextPiece,
  tickPlayer,
  toPlayerSnapshot,
} from '@common/engine';
import type { ClientToServerEvents, ServerToClientEvents } from '@common/protocol';
import { createRng, extendPieceStream } from '@common/randomizer';
import {
  BOARD_WIDTH,
  DEFAULT_ROOM_OPTIONS,
  GARBAGE_TELEGRAPH_MS,
  type BotDifficulty,
  type ChatMessage,
  type MoveAction,
  type PieceType,
  type PlayerEngineState,
  type RoomOptions,
  type RoomPhase,
  type RoomSnapshot,
  type RoomSummary,
} from '@common/types';
import { BOT_CONFIG, planBotActions } from '@server/BotAI';

export type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

const TICK_INTERVAL_MS = 50;
const COUNTDOWN_STEP_MS = 800;
const COUNTDOWN_TOTAL_MS = COUNTDOWN_STEP_MS * 3;
const MAX_CHAT_HISTORY = 50;
const MAX_BOTS_PER_ROOM = 7;
const MAX_PLAYERS_PER_ROOM = 12;

interface RoomPlayer {
  engine: PlayerEngineState;
  socket?: TypedSocket;
  botQueue: MoveAction[];
  botAccMs: number;
  botTargetPieceIdx: number;
}

export class GameRoom {
  readonly roomName: string;
  private players = new Map<string, RoomPlayer>();
  private options: RoomOptions = { ...DEFAULT_ROOM_OPTIONS };
  private phase: RoomPhase = 'lobby';
  private countdownRemainingMs = 0;
  private elapsedMs = 0;
  private winnerName: string | undefined;
  private pieceStream: PieceType[] = [];
  private rng: () => number = createRng(Date.now());
  private chat: ChatMessage[] = [];
  private dirty = false;
  private nextFxSeqVal = 1;
  private nextGarbageIdVal = 1;
  private botCounter = 0;
  private chatCounter = 0;
  private tickTimer: ReturnType<typeof setInterval>;
  private onSummaryChange?: () => void;
  private onPlayerKicked?: (socket: TypedSocket) => void;

  constructor(
    roomName: string,
    callbacks?: {
      onSummaryChange?: () => void;
      onPlayerKicked?: (socket: TypedSocket) => void;
    },
  ) {
    this.roomName = roomName;
    this.onSummaryChange = callbacks?.onSummaryChange;
    this.onPlayerKicked = callbacks?.onPlayerKicked;
    this.tickTimer = setInterval(() => this.tick(TICK_INTERVAL_MS), TICK_INTERVAL_MS);
  }

  private nextFxSeq = (): number => {
    return this.nextFxSeqVal++;
  };

  private pushSystemChat(text: string): void {
    this.chat.push({
      id: `sys-${++this.chatCounter}`,
      sender: 'SYSTEM',
      text,
      timestamp: Date.now(),
      isSystem: true,
    });
    if (this.chat.length > MAX_CHAT_HISTORY) {
      this.chat.shift();
    }
  }

  getHumanCount(): number {
    let count = 0;
    for (const p of this.players.values()) {
      if (!p.engine.isBot) {
        count++;
      }
    }
    return count;
  }

  hasPlayer(id: string): boolean {
    return this.players.has(id);
  }

  getSummary(): RoomSummary {
    const playerNames: string[] = [];
    let humanCount = 0;
    let botCount = 0;
    for (const p of this.players.values()) {
      playerNames.push(p.engine.name);
      if (p.engine.isBot) {
        botCount++;
      } else {
        humanCount++;
      }
    }
    return {
      roomName: this.roomName,
      phase: this.phase,
      mode: this.options.mode,
      playerCount: this.players.size,
      humanCount,
      botCount,
      playerNames,
    };
  }

  getSnapshot(): RoomSnapshot {
    const countdownValue =
      this.phase === 'countdown'
        ? Math.max(1, Math.ceil(this.countdownRemainingMs / COUNTDOWN_STEP_MS))
        : 0;

    return {
      roomName: this.roomName,
      phase: this.phase,
      countdownValue,
      elapsedMs: this.elapsedMs,
      options: { ...this.options },
      players: Array.from(this.players.values()).map((rp) =>
        toPlayerSnapshot(rp.engine, this.pieceStream, this.elapsedMs),
      ),
      winnerName: this.winnerName,
      chat: [...this.chat],
    };
  }

  private emitError(socket: TypedSocket | undefined, code: string, message: string): void {
    socket?.emit('room:error', { code, message });
  }

  private broadcastState(): void {
    const snapshot = this.getSnapshot();
    for (const rp of this.players.values()) {
      if (!rp.engine.isBot && rp.socket) {
        rp.socket.emit('room:state', snapshot);
      }
    }
    this.dirty = false;
  }

  private getParticipantCount(): number {
    let count = 0;
    for (const rp of this.players.values()) {
      if (rp.engine.status !== 'spectator') {
        count++;
      }
    }
    return Math.max(1, count);
  }

  private syncLobbyGridHeights(): void {
    const visibleRows = computeVisibleRows(this.options, this.getParticipantCount());
    for (const [id, rp] of this.players.entries()) {
      if (rp.engine.visibleRows !== visibleRows) {
        this.players.set(id, {
          ...rp,
          engine: createInitialPlayerState({
            id: rp.engine.id,
            name: rp.engine.name,
            isMaster: rp.engine.isMaster,
            isBot: rp.engine.isBot,
            botDifficulty: rp.engine.botDifficulty,
            status: rp.engine.status,
            visibleRows,
            startLevel: this.options.startLevel,
            wins: rp.engine.wins,
          }),
        });
      }
    }
  }

  addHuman(socket: TypedSocket, playerName: string, spectate = false): boolean {
    if (this.players.size >= MAX_PLAYERS_PER_ROOM) {
      this.emitError(socket, 'ROOM_FULL', 'Room is full');
      return false;
    }

    const lower = playerName.toLowerCase();
    for (const rp of this.players.values()) {
      if (rp.engine.name.toLowerCase() === lower) {
        this.emitError(socket, 'DUPLICATE_NAME', 'A player with this name is already in the room');
        return false;
      }
    }

    const isMaster = this.getHumanCount() === 0;
    const isMatchActive = this.phase === 'countdown' || this.phase === 'playing';
    const status = spectate || isMatchActive ? 'spectator' : 'ready';
    const visibleRows = computeVisibleRows(this.options, this.getParticipantCount());

    const engine = createInitialPlayerState({
      id: socket.id,
      name: playerName,
      isMaster,
      isBot: false,
      status,
      visibleRows,
      startLevel: this.options.startLevel,
    });

    this.players.set(socket.id, {
      engine,
      socket,
      botQueue: [],
      botAccMs: 0,
      botTargetPieceIdx: -1,
    });

    if (this.phase === 'lobby' || this.phase === 'finished') {
      this.syncLobbyGridHeights();
    }

    this.pushSystemChat(`${playerName} joined the room`);
    this.broadcastState();
    this.onSummaryChange?.();
    return true;
  }

  removePlayer(playerId: string, silent = false): void {
    const removed = this.players.get(playerId);
    if (!removed) {
      return;
    }
    this.players.delete(playerId);

    if (removed.engine.isMaster) {
      for (const [id, rp] of this.players.entries()) {
        if (!rp.engine.isBot) {
          this.players.set(id, {
            ...rp,
            engine: { ...rp.engine, isMaster: true },
          });
          this.pushSystemChat(`${rp.engine.name} is now room host`);
          break;
        }
      }
    }

    if (!silent) {
      this.pushSystemChat(`${removed.engine.name} left the room`);
    }

    if (this.phase === 'playing' || this.phase === 'countdown') {
      this.checkMatchEnd();
    } else {
      this.syncLobbyGridHeights();
    }

    if (this.getHumanCount() > 0) {
      this.broadcastState();
    }
    this.onSummaryChange?.();
  }

  updateOptions(actorId: string, patch: Partial<RoomOptions>): void {
    const actor = this.players.get(actorId);
    if (!actor || !actor.engine.isMaster) {
      this.emitError(actor?.socket, 'NOT_MASTER', 'Only the room host can change options');
      return;
    }
    if (this.phase !== 'lobby' && this.phase !== 'finished') {
      this.emitError(actor.socket, 'MATCH_IN_PROGRESS', 'Cannot change options mid-game');
      return;
    }

    const nextLevel =
      patch.startLevel !== undefined
        ? Math.max(1, Math.min(20, Math.floor(patch.startLevel)))
        : this.options.startLevel;

    this.options = {
      mode: patch.mode ?? this.options.mode,
      startLevel: nextLevel,
      garbageMode: patch.garbageMode ?? this.options.garbageMode,
      targetMode: patch.targetMode ?? this.options.targetMode,
      groundResizer: patch.groundResizer ?? this.options.groundResizer,
    };

    this.syncLobbyGridHeights();
    this.broadcastState();
    this.onSummaryChange?.();
  }

  toggleSpectate(actorId: string): void {
    const actor = this.players.get(actorId);
    if (!actor) {
      return;
    }
    if (this.phase !== 'lobby' && this.phase !== 'finished') {
      this.emitError(actor.socket, 'MATCH_IN_PROGRESS', 'Wait for the current game to finish');
      return;
    }

    const nextStatus = actor.engine.status === 'spectator' ? 'ready' : 'spectator';
    this.players.set(actorId, {
      ...actor,
      engine: { ...actor.engine, status: nextStatus },
    });
    this.syncLobbyGridHeights();
    this.broadcastState();
  }

  addBot(actorId: string, difficulty: BotDifficulty): void {
    const actor = this.players.get(actorId);
    if (!actor || !actor.engine.isMaster) {
      this.emitError(actor?.socket, 'NOT_MASTER', 'Only the room host can add bots');
      return;
    }
    if (this.phase !== 'lobby' && this.phase !== 'finished') {
      this.emitError(actor.socket, 'MATCH_IN_PROGRESS', 'Cannot add bots mid-game');
      return;
    }
    if (this.players.size >= MAX_PLAYERS_PER_ROOM) {
      this.emitError(actor.socket, 'ROOM_FULL', 'Room is full');
      return;
    }

    let botCount = 0;
    for (const rp of this.players.values()) {
      if (rp.engine.isBot) {
        botCount++;
      }
    }
    if (botCount >= MAX_BOTS_PER_ROOM) {
      this.emitError(actor.socket, 'TOO_MANY_BOTS', 'Bot limit reached');
      return;
    }

    this.botCounter++;
    const diffTag = difficulty.toUpperCase().slice(0, 3);
    let botName = `BOT-${diffTag}-${this.botCounter}`;
    while (
      Array.from(this.players.values()).some(
        (rp) => rp.engine.name.toLowerCase() === botName.toLowerCase(),
      )
    ) {
      this.botCounter++;
      botName = `BOT-${diffTag}-${this.botCounter}`;
    }

    const botId = `bot-${this.botCounter}`;
    const visibleRows = computeVisibleRows(this.options, this.getParticipantCount() + 1);
    const engine = createInitialPlayerState({
      id: botId,
      name: botName,
      isMaster: false,
      isBot: true,
      botDifficulty: difficulty,
      status: 'ready',
      visibleRows,
      startLevel: this.options.startLevel,
    });

    this.players.set(botId, {
      engine,
      botQueue: [],
      botAccMs: 0,
      botTargetPieceIdx: -1,
    });

    this.syncLobbyGridHeights();
    this.pushSystemChat(`${botName} (${difficulty}) added`);
    this.broadcastState();
    this.onSummaryChange?.();
  }

  removeBot(actorId: string, botId: string): void {
    const actor = this.players.get(actorId);
    if (!actor || !actor.engine.isMaster) {
      this.emitError(actor?.socket, 'NOT_MASTER', 'Only the room host can remove bots');
      return;
    }
    if (this.phase !== 'lobby' && this.phase !== 'finished') {
      this.emitError(actor.socket, 'MATCH_IN_PROGRESS', 'Cannot remove bots mid-game');
      return;
    }
    const target = this.players.get(botId);
    if (!target || !target.engine.isBot) {
      return;
    }
    this.removePlayer(botId);
  }

  kickPlayer(actorId: string, targetId: string): void {
    const actor = this.players.get(actorId);
    if (!actor || !actor.engine.isMaster) {
      this.emitError(actor?.socket, 'NOT_MASTER', 'Only the room host can kick players');
      return;
    }
    if (actorId === targetId) {
      return;
    }
    const target = this.players.get(targetId);
    if (!target) {
      return;
    }

    if (target.engine.isBot) {
      this.removePlayer(targetId);
      return;
    }

    const targetSocket = target.socket;
    this.pushSystemChat(`${target.engine.name} was kicked`);
    this.removePlayer(targetId, true);
    if (targetSocket) {
      targetSocket.emit('room:left', { reason: 'Removed from room by host' });
      this.onPlayerKicked?.(targetSocket);
    }
  }

  startGame(actorId: string): void {
    const actor = this.players.get(actorId);
    if (!actor || !actor.engine.isMaster) {
      this.emitError(actor?.socket, 'NOT_MASTER', 'Only the room host can start the game');
      return;
    }
    if (this.phase === 'countdown' || this.phase === 'playing') {
      return;
    }

    const participants = Array.from(this.players.values()).filter(
      (rp) => rp.engine.status !== 'spectator',
    );
    if (participants.length === 0) {
      this.emitError(actor.socket, 'NO_PLAYERS', 'At least one active player is required');
      return;
    }

    const seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    this.rng = createRng(seed);
    this.pieceStream = extendPieceStream([], 64, this.rng);
    const visibleRows = computeVisibleRows(this.options, participants.length);

    for (const [id, rp] of this.players.entries()) {
      if (rp.engine.status === 'spectator') {
        const specEngine = createInitialPlayerState({
          id: rp.engine.id,
          name: rp.engine.name,
          isMaster: rp.engine.isMaster,
          isBot: rp.engine.isBot,
          botDifficulty: rp.engine.botDifficulty,
          status: 'spectator',
          visibleRows,
          startLevel: this.options.startLevel,
          wins: rp.engine.wins,
        });
        this.players.set(id, {
          ...rp,
          engine: specEngine,
          botQueue: [],
          botAccMs: 0,
          botTargetPieceIdx: -1,
        });
        continue;
      }

      const fresh = createInitialPlayerState({
        id: rp.engine.id,
        name: rp.engine.name,
        isMaster: rp.engine.isMaster,
        isBot: rp.engine.isBot,
        botDifficulty: rp.engine.botDifficulty,
        status: 'playing',
        visibleRows,
        startLevel: this.options.startLevel,
        wins: rp.engine.wins,
      });
      const spawned = spawnNextPiece(fresh, this.pieceStream);
      this.players.set(id, {
        ...rp,
        engine: spawned.player,
        botQueue: [],
        botAccMs: 0,
        botTargetPieceIdx: -1,
      });
    }

    this.phase = 'countdown';
    this.countdownRemainingMs = COUNTDOWN_TOTAL_MS;
    this.elapsedMs = 0;
    this.winnerName = undefined;

    this.broadcastState();
    this.onSummaryChange?.();
  }

  sendChat(actorId: string, rawText: string): void {
    const actor = this.players.get(actorId);
    if (!actor) {
      return;
    }
    const text = rawText.trim().slice(0, 140);
    if (!text) {
      return;
    }
    this.chat.push({
      id: `msg-${++this.chatCounter}`,
      sender: actor.engine.name,
      text,
      timestamp: Date.now(),
    });
    if (this.chat.length > MAX_CHAT_HISTORY) {
      this.chat.shift();
    }
    this.broadcastState();
  }

  private ensurePieceBuffer(minPieceIndex: number): void {
    if (minPieceIndex + 24 >= this.pieceStream.length) {
      this.pieceStream = extendPieceStream(
        this.pieceStream,
        this.pieceStream.length + 35,
        this.rng,
      );
    }
  }

  private routeGarbage(attackerId: string, attackerName: string, amount: number): void {
    if (amount <= 0 || this.options.garbageMode === 'off') {
      return;
    }
    const candidates = Array.from(this.players.values()).filter(
      (rp) => rp.engine.id !== attackerId && rp.engine.status === 'playing',
    );
    if (candidates.length === 0) {
      return;
    }

    let targets: RoomPlayer[];
    if (this.options.targetMode === 'random') {
      const idx = Math.floor(this.rng() * candidates.length);
      targets = [candidates[idx]];
    } else if (this.options.targetMode === 'leader') {
      let leader = candidates[0];
      for (let i = 1; i < candidates.length; i++) {
        if (candidates[i].engine.score > leader.engine.score) {
          leader = candidates[i];
        }
      }
      targets = [leader];
    } else {
      targets = candidates;
    }

    for (const target of targets) {
      const holeX = Math.floor(this.rng() * BOARD_WIDTH);
      const nextGarbage = [
        ...target.engine.pendingGarbage,
        {
          id: this.nextGarbageIdVal++,
          lines: amount,
          holeX,
          remainingMs: GARBAGE_TELEGRAPH_MS,
          fromName: attackerName,
        },
      ];
      this.players.set(target.engine.id, {
        ...target,
        engine: {
          ...target.engine,
          pendingGarbage: nextGarbage,
        },
      });
    }
  }

  private applyOutcome(
    rp: RoomPlayer,
    outcome: ReturnType<typeof applyMove>,
  ): void {
    let nextEngine = outcome.player;
    if ((outcome.toppedOut || outcome.sprintCompleted) && nextEngine.finishedAtMs === undefined) {
      nextEngine = {
        ...nextEngine,
        finishedAtMs: this.elapsedMs,
      };
    }

    this.players.set(nextEngine.id, {
      ...rp,
      engine: nextEngine,
    });

    if (outcome.outgoingGarbage > 0) {
      this.routeGarbage(nextEngine.id, nextEngine.name, outcome.outgoingGarbage);
    }

    this.dirty = true;
  }

  handleMove(actorId: string, action: MoveAction): void {
    if (this.phase !== 'playing') {
      return;
    }
    const rp = this.players.get(actorId);
    if (!rp || rp.engine.status !== 'playing') {
      return;
    }

    this.ensurePieceBuffer(rp.engine.pieceIndex);
    const outcome = applyMove(
      rp.engine,
      action,
      this.pieceStream,
      this.options,
      this.nextFxSeq,
    );

    if (outcome.player !== rp.engine || outcome.fxEvents.length > 0) {
      this.applyOutcome(rp, outcome);
      if (outcome.toppedOut || outcome.sprintCompleted) {
        this.checkMatchEnd();
      }
      if (this.dirty) {
        this.broadcastState();
      }
    }
  }

  private checkMatchEnd(): void {
    if (this.phase !== 'playing' && this.phase !== 'countdown') {
      return;
    }

    const participants = Array.from(this.players.values()).filter(
      (rp) => rp.engine.status !== 'spectator',
    );
    const alive = participants.filter((rp) => rp.engine.status === 'playing');

    if (this.options.mode === 'sprint') {
      const winner = participants.find((rp) => rp.engine.status === 'won');
      if (winner) {
        this.phase = 'finished';
        this.winnerName = winner.engine.name;
        this.pushSystemChat(`${winner.engine.name} cleared 40 lines!`);
        this.dirty = true;
        this.onSummaryChange?.();
        return;
      }
      if (alive.length === 0) {
        this.phase = 'finished';
        this.dirty = true;
        this.onSummaryChange?.();
      }
      return;
    }

    if (this.options.mode === 'marathon') {
      if (alive.length === 0) {
        this.phase = 'finished';
        if (participants.length > 1) {
          let best = participants[0];
          for (let i = 1; i < participants.length; i++) {
            if (participants[i].engine.score > best.engine.score) {
              best = participants[i];
            }
          }
          const winFx = { seq: this.nextFxSeq(), kind: 'win' as const, label: 'HIGH SCORE!' };
          this.players.set(best.engine.id, {
            ...best,
            engine: {
              ...best.engine,
              status: 'won',
              wins: best.engine.wins + 1,
              lastFx: winFx,
            },
          });
          this.winnerName = best.engine.name;
        }
        this.dirty = true;
        this.onSummaryChange?.();
      }
      return;
    }

    // Battle mode
    if (participants.length > 1 && alive.length === 1) {
      const survivor = alive[0];
      const winFx = { seq: this.nextFxSeq(), kind: 'win' as const, label: 'VICTORY!' };
      this.players.set(survivor.engine.id, {
        ...survivor,
        engine: {
          ...survivor.engine,
          status: 'won',
          wins: survivor.engine.wins + 1,
          finishedAtMs: this.elapsedMs,
          lastFx: winFx,
        },
      });
      this.phase = 'finished';
      this.winnerName = survivor.engine.name;
      this.pushSystemChat(`${survivor.engine.name} wins the match!`);
      this.dirty = true;
      this.onSummaryChange?.();
    } else if (alive.length === 0) {
      this.phase = 'finished';
      this.dirty = true;
      this.onSummaryChange?.();
    }
  }

  tick(deltaMs: number = TICK_INTERVAL_MS): void {
    if (this.phase === 'countdown') {
      const prevStep = Math.ceil(this.countdownRemainingMs / COUNTDOWN_STEP_MS);
      this.countdownRemainingMs = Math.max(0, this.countdownRemainingMs - deltaMs);
      const nextStep = Math.ceil(this.countdownRemainingMs / COUNTDOWN_STEP_MS);

      if (this.countdownRemainingMs <= 0) {
        this.phase = 'playing';
        this.elapsedMs = 0;
        this.dirty = true;
        this.onSummaryChange?.();
      } else if (nextStep !== prevStep) {
        this.dirty = true;
      }

      if (this.dirty) {
        this.broadcastState();
      }
      return;
    }

    if (this.phase !== 'playing') {
      return;
    }

    this.elapsedMs += deltaMs;

    const playerIds = Array.from(this.players.keys());
    for (const id of playerIds) {
      let rp = this.players.get(id);
      if (!rp || rp.engine.status !== 'playing') {
        continue;
      }

      this.ensurePieceBuffer(rp.engine.pieceIndex);
      const tickOutcome = tickPlayer(
        rp.engine,
        deltaMs,
        this.pieceStream,
        this.options,
        this.nextFxSeq,
      );

      if (tickOutcome.player !== rp.engine || tickOutcome.fxEvents.length > 0) {
        this.applyOutcome(rp, tickOutcome);
        rp = this.players.get(id);
      }

      if (rp && rp.engine.isBot && rp.engine.status === 'playing' && rp.engine.activePiece) {
        const diff = rp.engine.botDifficulty ?? 'medium';
        const cfg = BOT_CONFIG[diff];
        let nextAcc = rp.botAccMs + deltaMs;
        let queue = rp.botQueue;
        let targetIdx = rp.botTargetPieceIdx;

        if (queue.length === 0 || targetIdx !== rp.engine.pieceIndex) {
          this.ensurePieceBuffer(rp.engine.pieceIndex);
          queue = planBotActions(rp.engine, this.pieceStream, diff, this.rng);
          targetIdx = rp.engine.pieceIndex;
        }

        if (nextAcc >= cfg.actionIntervalMs && queue.length > 0) {
          nextAcc -= cfg.actionIntervalMs;
          const [action, ...rest] = queue;
          this.players.set(id, {
            ...rp,
            botQueue: rest,
            botAccMs: nextAcc,
            botTargetPieceIdx: targetIdx,
          });
          this.ensurePieceBuffer(rp.engine.pieceIndex);
          const botOutcome = applyMove(
            rp.engine,
            action,
            this.pieceStream,
            this.options,
            this.nextFxSeq,
          );
          if (botOutcome.player !== rp.engine || botOutcome.fxEvents.length > 0) {
            const latestRp = this.players.get(id)!;
            this.applyOutcome(latestRp, botOutcome);
          }
        } else {
          this.players.set(id, {
            ...rp,
            botQueue: queue,
            botAccMs: nextAcc,
            botTargetPieceIdx: targetIdx,
          });
        }
      }
    }

    this.checkMatchEnd();

    if (this.dirty) {
      this.broadcastState();
    }
  }

  dispose(): void {
    clearInterval(this.tickTimer);
  }
}
