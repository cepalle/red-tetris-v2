import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { getPieceMatrix } from '@common/srs';
import {
  BOARD_WIDTH,
  BUFFER_ROWS,
  CellType,
  SPRINT_TARGET_LINES,
  type BotDifficulty,
  type GameMode,
  type GarbageMode,
  type PlayerSnapshot,
  type TargetMode,
} from '@common/types';
import { soundEngine } from '@client/audio/SoundEngine';
import { BoardFxOverlay } from '@client/components/BoardFxOverlay';
import { OpponentsStrip } from '@client/components/OpponentsStrip';
import { PieceMiniGrid } from '@client/components/PieceMiniGrid';
import { useTetrisInput } from '@client/input/useTetrisInput';
import { socketActions } from '@client/services/socketClient';
import { useGameStore } from '@client/store/gameStore';
import { useSettingsStore } from '@client/store/settingsStore';

interface GameArenaProps {
  onOpenSettings: () => void;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const tenths = Math.floor((totalSec * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function computeCellSize(visibleRows: number): number {
  const maxBoardHeight = typeof window !== 'undefined' ? Math.max(360, window.innerHeight - 195) : 520;
  const byHeight = Math.floor(maxBoardHeight / visibleRows);
  return Math.max(16, Math.min(27, byHeight));
}

interface DisplayGridCell {
  cell: number;
  ghostType?: number;
}

function buildPlayerDisplayGrid(
  player: PlayerSnapshot,
  showGhost: boolean,
): DisplayGridCell[][] {
  const rows = player.visibleRows;
  const grid: DisplayGridCell[][] = player.grid
    .slice(BUFFER_ROWS, BUFFER_ROWS + rows)
    .map((line) => line.map((c) => ({ cell: c })));

  if (player.activePiece && player.status === 'playing') {
    const { type, rot, pos } = player.activePiece;
    const matrix = getPieceMatrix(type, rot);

    if (showGhost && player.ghostY !== null && player.ghostY !== pos.y) {
      for (let my = 0; my < matrix.length; my++) {
        for (let mx = 0; mx < matrix[my].length; mx++) {
          if (matrix[my][mx] === 0) continue;
          const vy = player.ghostY + my - BUFFER_ROWS;
          const vx = pos.x + mx;
          if (vy >= 0 && vy < rows && vx >= 0 && vx < BOARD_WIDTH && grid[vy][vx].cell === 0) {
            grid[vy][vx] = { cell: 0, ghostType: type };
          }
        }
      }
    }

    for (let my = 0; my < matrix.length; my++) {
      for (let mx = 0; mx < matrix[my].length; mx++) {
        if (matrix[my][mx] === 0) continue;
        const vy = pos.y + my - BUFFER_ROWS;
        const vx = pos.x + mx;
        if (vy >= 0 && vy < rows && vx >= 0 && vx < BOARD_WIDTH) {
          grid[vy][vx] = { cell: type };
        }
      }
    }
  }

  return grid;
}

export function GameArena({ onOpenSettings }: GameArenaProps) {
  const room = useGameStore((s) => s.room);
  const socketId = useGameStore((s) => s.socketId);
  const playerName = useGameStore((s) => s.playerName);
  const error = useGameStore((s) => s.error);
  const setError = useGameStore((s) => s.setError);
  const settingsOpen = useGameStore((s) => s.settingsOpen);

  const settings = useSettingsStore();

  const [chatInput, setChatInput] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [cellSize, setCellSize] = useState(() =>
    computeCellSize(room?.players[0]?.visibleRows ?? 20),
  );

  const lastFxSeqRef = useRef<number>(0);
  const lastPhaseRef = useRef<string | null>(null);
  const lastCountdownRef = useRef<number>(0);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const selfPlayer = useMemo(() => {
    if (!room) return undefined;
    return (
      room.players.find((p) => p.id === socketId) ??
      room.players.find((p) => p.name === playerName) ??
      room.players[0]
    );
  }, [room, socketId, playerName]);

  const opponents = useMemo(() => {
    if (!room || !selfPlayer) return [];
    return room.players.filter((p) => p.id !== selfPlayer.id);
  }, [room, selfPlayer]);

  const isPlaying =
    Boolean(room && room.phase === 'playing' && selfPlayer && selfPlayer.status === 'playing');

  useTetrisInput({
    enabled: isPlaying,
    modalOpen: settingsOpen,
  });

  // Resize cell size cleanly when viewport or visibleRows changes
  useEffect(() => {
    const rows = selfPlayer?.visibleRows ?? 20;
    const update = () => setCellSize(computeCellSize(rows));
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [selfPlayer?.visibleRows]);

  // Music lifecycle + danger tempo
  useEffect(() => {
    if (!room) return;
    const shouldPlayMusic =
      (room.phase === 'countdown' || room.phase === 'playing') && settings.musicEnabled;

    if (shouldPlayMusic) {
      soundEngine.startMusic();
    } else {
      soundEngine.stopMusic();
    }

    const maxStack = selfPlayer ? Math.max(...selfPlayer.spectrum, 0) : 0;
    soundEngine.setTempoDanger(maxStack >= Math.max(12, (selfPlayer?.visibleRows ?? 20) - 6));

    return () => {
      if (!shouldPlayMusic) {
        soundEngine.stopMusic();
      }
    };
  }, [room?.phase, settings.musicEnabled, selfPlayer?.spectrum, selfPlayer?.visibleRows]);

  useEffect(() => {
    return () => {
      soundEngine.stopMusic();
    };
  }, []);

  // Countdown & match end sounds
  useEffect(() => {
    if (!room) return;
    if (room.phase === 'countdown' && room.countdownValue !== lastCountdownRef.current) {
      lastCountdownRef.current = room.countdownValue;
      soundEngine.playCountdown(false);
    }
    if (lastPhaseRef.current === 'countdown' && room.phase === 'playing') {
      soundEngine.playCountdown(true);
    }
    if (lastPhaseRef.current === 'playing' && room.phase === 'finished') {
      if (selfPlayer?.status === 'won') {
        soundEngine.playWin();
      } else if (selfPlayer?.status === 'lost') {
        soundEngine.playLose();
      }
    }
    lastPhaseRef.current = room.phase;
  }, [room?.phase, room?.countdownValue, selfPlayer?.status]);

  // SFX + micro-shake on player FX events
  useEffect(() => {
    const fx = selfPlayer?.lastFx;
    if (!fx || fx.seq === lastFxSeqRef.current) {
      return;
    }
    lastFxSeqRef.current = fx.seq;

    switch (fx.kind) {
      case 'clear':
      case 'tetris':
        soundEngine.playClear(fx.lines ?? 1, fx.combo ?? 0);
        break;
      case 'tspin':
        soundEngine.playTSpin();
        break;
      case 'perfect_clear':
        soundEngine.playPerfectClear();
        break;
      case 'garbage_in':
        soundEngine.playGarbageHit();
        break;
      case 'level_up':
        soundEngine.playLevelUp();
        break;
      case 'ko':
        soundEngine.playLose();
        break;
      case 'win':
        soundEngine.playWin();
        break;
    }

    if (
      settings.screenShake &&
      (fx.kind === 'hard_drop' ||
        fx.kind === 'tetris' ||
        fx.kind === 'tspin' ||
        fx.kind === 'perfect_clear' ||
        fx.kind === 'garbage_in')
    ) {
      setShaking(false);
      const raf = window.requestAnimationFrame(() => setShaking(true));
      const timer = setTimeout(() => setShaking(false), 180);
      return () => {
        window.cancelAnimationFrame(raf);
        clearTimeout(timer);
      };
    }
    return undefined;
  }, [selfPlayer?.lastFx, settings.screenShake]);

  // Auto-scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [room?.chat.length]);

  if (!room || !selfPlayer) {
    return (
      <div className="home-container" style={{ alignItems: 'center' }}>
        <div className="arcade-panel font-arcade" style={{ padding: 24, fontSize: 12 }}>
          LOADING ROOM...
        </div>
      </div>
    );
  }

  const displayGrid = buildPlayerDisplayGrid(selfPlayer, settings.showGhost);
  const boardWidthPx = BOARD_WIDTH * cellSize;
  const boardHeightPx = selfPlayer.visibleRows * cellSize;
  const maxStackHeight = Math.max(...selfPlayer.spectrum, 0);
  const inDanger =
    selfPlayer.status === 'playing' && maxStackHeight >= selfPlayer.visibleRows - 5;

  const isLobbyOrFinished = room.phase === 'lobby' || room.phase === 'finished';
  const canStart =
    selfPlayer.isMaster &&
    isLobbyOrFinished &&
    room.players.some((p) => p.status !== 'spectator');

  const handleCopyInvite = () => {
    const url = `${window.location.origin}/#${room.roomName}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 1800);
  };

  const handleChatSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    socketActions.sendChat(trimmed);
    setChatInput('');
  };

  // Build GarbageMeter pips
  const garbagePips: Array<'imminent' | 'incoming'> = [];
  for (const g of selfPlayer.pendingGarbage) {
    const kind = g.remainingMs <= 120 ? 'imminent' : 'incoming';
    for (let i = 0; i < g.lines && garbagePips.length < selfPlayer.visibleRows; i++) {
      garbagePips.push(kind);
    }
  }

  return (
    <div className="arena-shell">
      {/* Top Bar */}
      <header className="arcade-panel arena-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="arcade-btn arcade-btn-sm"
            onClick={() => socketActions.leaveRoom()}
          >
            ← LOBBY
          </button>
          <span className="font-arcade" style={{ fontSize: 13, color: '#f87171' }}>
            #{room.roomName}
          </span>
          <button
            type="button"
            className="arcade-btn arcade-btn-sm"
            onClick={handleCopyInvite}
          >
            {copiedInvite ? 'COPIED!' : 'INVITE LINK'}
          </button>
          <span className="badge badge-bot">{room.options.mode.toUpperCase()}</span>
          <span style={{ fontSize: 12, color: '#94a3b8' }}>
            {formatDuration(room.elapsedMs)}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`arcade-btn arcade-btn-sm ${settings.musicEnabled ? 'arcade-btn-cyan' : ''}`}
            onClick={() => settings.setSetting('musicEnabled', !settings.musicEnabled)}
          >
            ♪ MUSIC: {settings.musicEnabled ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            className={`arcade-btn arcade-btn-sm ${settings.sfxEnabled ? 'arcade-btn-cyan' : ''}`}
            onClick={() => settings.setSetting('sfxEnabled', !settings.sfxEnabled)}
          >
            SFX: {settings.sfxEnabled ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            className={`arcade-btn arcade-btn-sm ${settings.crtScanlines ? 'arcade-btn-primary' : ''}`}
            onClick={() => settings.setSetting('crtScanlines', !settings.crtScanlines)}
          >
            CRT
          </button>
          <button
            type="button"
            className="arcade-btn arcade-btn-sm"
            onClick={onOpenSettings}
          >
            ⚙ SETTINGS
          </button>
        </div>
      </header>

      {error && (
        <div
          className="arcade-panel"
          style={{
            borderColor: '#ef4444',
            backgroundColor: 'rgba(127, 29, 29, 0.5)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '8px 12px',
          }}
        >
          <span style={{ fontSize: 12, color: '#fecaca' }}>⚠ {error}</span>
          <button type="button" className="arcade-btn arcade-btn-sm" onClick={() => setError(null)}>
            OK
          </button>
        </div>
      )}

      {/* Main 3-Column Arcade Stage */}
      <div className="arena-main">
        {/* LEFT COLUMN: Hold, Stats, Controls Hint, Chat */}
        <aside className="arena-left">
          <div className="arcade-panel" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
              <span className="font-arcade" style={{ fontSize: 10, color: '#22d3ee' }}>
                HOLD
              </span>
              <span style={{ fontSize: 10, color: '#64748b' }}>
                {settings.keyBindings.hold}
              </span>
            </div>
            <div className="arcade-subpanel" style={{ minHeight: 54, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <PieceMiniGrid
                piece={selfPlayer.holdPiece}
                cellSize={16}
                dimmed={!selfPlayer.canHold}
              />
            </div>
          </div>

          <div className="arcade-panel" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="font-arcade" style={{ fontSize: 10, color: '#facc15' }}>
              TELEMETRY
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '4px 8px', fontSize: 12 }}>
              <span style={{ color: '#94a3b8' }}>SCORE</span>
              <strong style={{ color: '#f8fafc' }}>{selfPlayer.score.toLocaleString()}</strong>
              <span style={{ color: '#94a3b8' }}>LEVEL</span>
              <strong>{selfPlayer.level}</strong>
              <span style={{ color: '#94a3b8' }}>
                {room.options.mode === 'sprint' ? 'LEFT' : 'LINES'}
              </span>
              <strong>
                {room.options.mode === 'sprint'
                  ? Math.max(0, SPRINT_TARGET_LINES - selfPlayer.lines)
                  : selfPlayer.lines}
              </strong>
              <span style={{ color: '#94a3b8' }}>PPS / APM</span>
              <strong>
                {selfPlayer.pps.toFixed(1)} / {selfPlayer.apm.toFixed(0)}
              </strong>
              <span style={{ color: '#94a3b8' }}>WINS</span>
              <strong>{selfPlayer.wins}</strong>
            </div>

            {(selfPlayer.combo > 0 || selfPlayer.b2b) && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                {selfPlayer.combo > 0 && (
                  <span className="badge badge-master">COMBO x{selfPlayer.combo}</span>
                )}
                {selfPlayer.b2b && <span className="badge badge-bot">BACK-TO-BACK</span>}
              </div>
            )}
          </div>

          {/* Room Chat */}
          <div className="arcade-panel" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="font-arcade" style={{ fontSize: 10, color: '#cbd5e1' }}>
              COMMS
            </span>
            <div
              className="arcade-subpanel"
              style={{
                height: 120,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                fontSize: 11,
              }}
            >
              {room.chat.length === 0 ? (
                <span style={{ color: '#475569' }}>Room chat ready...</span>
              ) : (
                room.chat.map((m) => (
                  <div key={m.id} style={{ lineHeight: 1.35, color: m.isSystem ? '#64748b' : '#e2e8f0' }}>
                    {m.isSystem ? (
                      <em>* {m.text}</em>
                    ) : (
                      <>
                        <strong style={{ color: '#38bdf8' }}>{m.sender}: </strong>
                        <span>{m.text}</span>
                      </>
                    )}
                  </div>
                ))
              )}
              <div ref={chatEndRef} />
            </div>

            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {['GG!', 'NICE!', 'OOPS!', 'REMATCH!'].map((pill) => (
                <button
                  key={pill}
                  type="button"
                  className="arcade-btn arcade-btn-sm"
                  style={{ padding: '3px 6px', fontSize: 8 }}
                  onClick={() => socketActions.sendChat(pill)}
                >
                  {pill}
                </button>
              ))}
            </div>

            <form onSubmit={handleChatSubmit} style={{ display: 'flex', gap: 4 }}>
              <input
                className="arcade-input"
                style={{ padding: '5px 8px', fontSize: 11 }}
                type="text"
                maxLength={140}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Message..."
              />
              <button type="submit" className="arcade-btn arcade-btn-sm">
                SEND
              </button>
            </form>
          </div>
        </aside>

        {/* CENTER STAGE: Garbage Meter + Player Board + Next 5 */}
        <section className="arena-center">
          {/* Garbage Meter */}
          <div
            className="garbage-meter"
            style={{ height: boardHeightPx + 8 }}
            title={`Incoming garbage: ${garbagePips.length} lines`}
          >
            {garbagePips.map((kind, idx) => (
              <div
                key={idx}
                className={kind === 'imminent' ? 'garbage-pip-imminent' : 'garbage-pip-incoming'}
                style={{
                  height: Math.max(4, cellSize - 2),
                  width: '100%',
                  flexShrink: 0,
                }}
              />
            ))}
          </div>

          {/* Player Board Column */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
            <div
              className={`board-frame ${
                selfPlayer.status === 'won'
                  ? 'board-frame-win'
                  : selfPlayer.status === 'lost'
                    ? 'board-frame-lost'
                    : inDanger
                      ? 'board-frame-danger'
                      : ''
              } ${shaking ? 'board-shake' : ''}`}
              style={{ position: 'relative' }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${BOARD_WIDTH}, ${cellSize}px)`,
                  gridTemplateRows: `repeat(${selfPlayer.visibleRows}, ${cellSize}px)`,
                }}
              >
                {displayGrid.flatMap((row, ry) =>
                  row.map((item, cx) => {
                    const cls =
                      item.cell !== CellType.Empty
                        ? `cell cell-${item.cell}`
                        : item.ghostType
                          ? `cell cell-ghost cell-ghost-${item.ghostType}`
                          : 'cell cell-0';
                    return (
                      <div
                        key={`${ry}-${cx}`}
                        className={cls}
                        style={{ width: cellSize, height: cellSize }}
                      />
                    );
                  }),
                )}
              </div>

              <BoardFxOverlay
                fx={selfPlayer.lastFx}
                boardWidthPx={boardWidthPx}
                boardHeightPx={boardHeightPx}
                cellSize={cellSize}
              />

              {/* Countdown Overlay */}
              {room.phase === 'countdown' && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    backgroundColor: 'rgba(5, 8, 17, 0.72)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 10,
                    zIndex: 20,
                  }}
                >
                  <div className="font-arcade" style={{ fontSize: 44, color: '#facc15', textShadow: '0 4px 0 #991b1b' }}>
                    {room.countdownValue}
                  </div>
                  <div className="font-arcade" style={{ fontSize: 11, color: '#e2e8f0' }}>
                    GET READY!
                  </div>
                </div>
              )}

              {/* Lobby / Post-Match Overlay */}
              {(room.phase === 'lobby' ||
                room.phase === 'finished' ||
                selfPlayer.status === 'lost' ||
                selfPlayer.status === 'won' ||
                selfPlayer.status === 'spectator') &&
                room.phase !== 'countdown' && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      backgroundColor: 'rgba(5, 8, 17, 0.76)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 12,
                      padding: 14,
                      textAlign: 'center',
                      zIndex: 20,
                    }}
                  >
                    {room.phase === 'lobby' ? (
                      <>
                        <div className="font-arcade" style={{ fontSize: 13, color: '#22d3ee' }}>
                          {selfPlayer.status === 'spectator' ? 'SPECTATOR MODE' : 'READY IN LOBBY'}
                        </div>
                        <div style={{ fontSize: 12, color: '#cbd5e1' }}>
                          {selfPlayer.isMaster
                            ? 'Configure options or add bots on the right, then press PLAY!'
                            : 'Waiting for the room host to start the match...'}
                        </div>
                        {canStart && (
                          <button
                            type="button"
                            className="arcade-btn arcade-btn-primary"
                            onClick={() => socketActions.startGame()}
                          >
                            PLAY!
                          </button>
                        )}
                      </>
                    ) : room.phase === 'finished' ? (
                      <>
                        <div
                          className="font-arcade"
                          style={{
                            fontSize: 16,
                            color: selfPlayer.status === 'won' ? '#4ade80' : '#facc15',
                          }}
                        >
                          {room.winnerName
                            ? `${room.winnerName} WINS!`
                            : selfPlayer.status === 'lost'
                              ? 'GAME OVER'
                              : 'MATCH COMPLETE'}
                        </div>
                        <div style={{ fontSize: 12, color: '#cbd5e1' }}>
                          Score: <strong>{selfPlayer.score.toLocaleString()}</strong> · Lines:{' '}
                          <strong>{selfPlayer.lines}</strong>
                          {selfPlayer.finishTimeMs !== undefined && (
                            <> · Time: <strong>{formatDuration(selfPlayer.finishTimeMs)}</strong></>
                          )}
                        </div>
                        {canStart && (
                          <button
                            type="button"
                            className="arcade-btn arcade-btn-primary"
                            onClick={() => socketActions.startGame()}
                          >
                            PLAY AGAIN!
                          </button>
                        )}
                      </>
                    ) : selfPlayer.status === 'lost' ? (
                      <>
                        <div className="font-arcade" style={{ fontSize: 16, color: '#f87171' }}>
                          KNOCKED OUT
                        </div>
                        <div style={{ fontSize: 12, color: '#cbd5e1' }}>
                          Watching remaining players...
                        </div>
                      </>
                    ) : (
                      <div className="font-arcade" style={{ fontSize: 12, color: '#c084fc' }}>
                        SPECTATING MATCH
                      </div>
                    )}
                  </div>
                )}
            </div>

            {/* Player Nameplate */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
              <span className="font-arcade" style={{ fontSize: 11 }}>
                {selfPlayer.name}
              </span>
              {selfPlayer.isMaster && <span className="badge badge-master">HOST</span>}
              {selfPlayer.status === 'won' && <span className="badge badge-win">WIN</span>}
              {selfPlayer.status === 'lost' && <span className="badge badge-lost">KO</span>}
              {selfPlayer.status === 'spectator' && <span className="badge badge-spect">VIEWER</span>}
            </div>

            {/* Touch Controls on narrow viewports */}
            <div className="touch-controls">
              <button type="button" className="arcade-btn arcade-btn-sm" onClick={() => socketActions.sendMove('LEFT')}>
                ◀
              </button>
              <button type="button" className="arcade-btn arcade-btn-sm" onClick={() => socketActions.sendMove('DOWN')}>
                ▼
              </button>
              <button type="button" className="arcade-btn arcade-btn-sm" onClick={() => socketActions.sendMove('RIGHT')}>
                ▶
              </button>
              <button type="button" className="arcade-btn arcade-btn-sm arcade-btn-cyan" onClick={() => socketActions.sendMove('ROT_CW')}>
                ↻
              </button>
              <button type="button" className="arcade-btn arcade-btn-sm" onClick={() => socketActions.sendMove('ROT_CCW')}>
                ↺
              </button>
              <button type="button" className="arcade-btn arcade-btn-sm" onClick={() => socketActions.sendMove('HOLD')}>
                HOLD
              </button>
              <button
                type="button"
                className="arcade-btn arcade-btn-sm arcade-btn-primary"
                style={{ gridColumn: 'span 2' }}
                onClick={() => socketActions.sendMove('DROP')}
              >
                HARD DROP
              </button>
            </div>
          </div>

          {/* NEXT 5 Queue */}
          <div className="arcade-panel" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, minWidth: 96 }}>
            <span className="font-arcade" style={{ fontSize: 10, color: '#22d3ee' }}>
              NEXT
            </span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
              {(selfPlayer.nextPieces.length > 0 ? selfPlayer.nextPieces : [null, null, null]).map(
                (pieceType, idx) => (
                  <div
                    key={idx}
                    className="arcade-subpanel"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: idx === 0 ? 52 : 42,
                      borderColor: idx === 0 ? '#38bdf8' : undefined,
                    }}
                  >
                    <PieceMiniGrid piece={pieceType} cellSize={idx === 0 ? 15 : 12} />
                  </div>
                ),
              )}
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: Opponents + Room Options & Roster */}
        <aside className="arena-right">
          <OpponentsStrip opponents={opponents} />

          {/* Room Setup & Roster */}
          <div className="arcade-panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
              <span className="font-arcade" style={{ fontSize: 10, color: '#facc15' }}>
                ROOM CONTROLS ({room.players.length})
              </span>
              {isLobbyOrFinished && (
                <button
                  type="button"
                  className="arcade-btn arcade-btn-sm"
                  onClick={() => socketActions.toggleSpectate()}
                >
                  {selfPlayer.status === 'spectator' ? 'SWITCH TO PLAYER' : 'GO SPECTATOR'}
                </button>
              )}
            </div>

            {/* Host Match Options */}
            <div className="arcade-subpanel" style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <span style={{ fontSize: 10, color: '#94a3b8' }}>MODE</span>
                  <select
                    disabled={!selfPlayer.isMaster || !isLobbyOrFinished}
                    value={room.options.mode}
                    onChange={(e) =>
                      socketActions.updateOptions({ mode: e.target.value as GameMode })
                    }
                    className="arcade-input"
                    style={{ padding: '4px 6px', fontSize: 12 }}
                  >
                    <option value="battle">Battle Royale</option>
                    <option value="sprint">Sprint 40L</option>
                    <option value="marathon">Marathon</option>
                  </select>
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <span style={{ fontSize: 10, color: '#94a3b8' }}>
                    START LVL ({room.options.startLevel})
                  </span>
                  <input
                    type="range"
                    disabled={!selfPlayer.isMaster || !isLobbyOrFinished}
                    min={1}
                    max={15}
                    value={room.options.startLevel}
                    onChange={(e) =>
                      socketActions.updateOptions({ startLevel: Number(e.target.value) })
                    }
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <span style={{ fontSize: 10, color: '#94a3b8' }}>GARBAGE</span>
                  <select
                    disabled={!selfPlayer.isMaster || !isLobbyOrFinished}
                    value={room.options.garbageMode}
                    onChange={(e) =>
                      socketActions.updateOptions({ garbageMode: e.target.value as GarbageMode })
                    }
                    className="arcade-input"
                    style={{ padding: '4px 6px', fontSize: 12 }}
                  >
                    <option value="holes">Clearable Holes</option>
                    <option value="indestructible">Steel (Classic V1)</option>
                    <option value="off">Off</option>
                  </select>
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <span style={{ fontSize: 10, color: '#94a3b8' }}>TARGET</span>
                  <select
                    disabled={!selfPlayer.isMaster || !isLobbyOrFinished}
                    value={room.options.targetMode}
                    onChange={(e) =>
                      socketActions.updateOptions({ targetMode: e.target.value as TargetMode })
                    }
                    className="arcade-input"
                    style={{ padding: '4px 6px', fontSize: 12 }}
                  >
                    <option value="all">All Opponents</option>
                    <option value="random">Random</option>
                    <option value="leader">Leader</option>
                  </select>
                </label>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#cbd5e1' }}>
                <input
                  type="checkbox"
                  disabled={!selfPlayer.isMaster || !isLobbyOrFinished}
                  checked={room.options.groundResizer}
                  onChange={(e) =>
                    socketActions.updateOptions({ groundResizer: e.target.checked })
                  }
                />
                Ground Resizer (+2 rows/opponent)
              </label>
            </div>

            {/* AI Bot Spawner for Host */}
            {selfPlayer.isMaster && isLobbyOrFinished && (
              <div className="arcade-subpanel" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: 10, color: '#38bdf8', fontWeight: 700 }}>
                  ADD AI BOT
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 5 }}>
                  {(['easy', 'medium', 'hard', 'master'] as BotDifficulty[]).map((diff) => (
                    <button
                      key={diff}
                      type="button"
                      className="arcade-btn arcade-btn-sm"
                      onClick={() => socketActions.addBot(diff)}
                    >
                      +{diff}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Player Roster */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 150, overflowY: 'auto' }}>
              {room.players.map((p) => (
                <div
                  key={p.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    padding: '4px 6px',
                    background: '#060a12',
                    border: '1px solid #1e293b',
                    fontSize: 11,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: p.id === selfPlayer.id ? 700 : 400 }}>{p.name}</span>
                    {p.isMaster && <span className="badge badge-master">HOST</span>}
                    {p.isBot && <span className="badge badge-bot">{p.botDifficulty}</span>}
                    {p.status === 'spectator' && <span className="badge badge-spect">SPEC</span>}
                  </div>
                  {selfPlayer.isMaster && isLobbyOrFinished && p.id !== selfPlayer.id && (
                    <button
                      type="button"
                      className="arcade-btn arcade-btn-sm"
                      style={{ padding: '2px 5px', fontSize: 8 }}
                      onClick={() =>
                        p.isBot
                          ? socketActions.removeBot(p.id)
                          : socketActions.kickPlayer(p.id)
                      }
                    >
                      {p.isBot ? 'DEL' : 'KICK'}
                    </button>
                  )}
                </div>
              ))}
            </div>

            {canStart && (
              <button
                type="button"
                className="arcade-btn arcade-btn-primary"
                style={{ width: '100%', padding: '11px 14px', fontSize: 12 }}
                onClick={() => socketActions.startGame()}
              >
                {room.phase === 'finished' ? 'PLAY AGAIN!' : 'START MATCH!'}
              </button>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
