import { useState, type FormEvent } from 'react';
import { validateName } from '@common/protocol';
import { PieceMiniGrid } from '@client/components/PieceMiniGrid';
import { socketActions } from '@client/services/socketClient';
import { useGameStore } from '@client/store/gameStore';

interface HomeLobbyProps {
  initialRoomName?: string;
  initialPlayerName?: string;
  onOpenSettings: () => void;
}

export function HomeLobby({
  initialRoomName = '',
  initialPlayerName = '',
  onOpenSettings,
}: HomeLobbyProps) {
  const rooms = useGameStore((s) => s.rooms);
  const error = useGameStore((s) => s.error);
  const setError = useGameStore((s) => s.setError);

  const [roomInput, setRoomInput] = useState(initialRoomName || 'arena');
  const [playerInput, setPlayerInput] = useState(initialPlayerName || '');
  const [spectate, setSpectate] = useState(false);

  const validRoom = validateName(roomInput);
  const validPlayer = validateName(playerInput);
  const canJoin = Boolean(validRoom && validPlayer);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!validRoom || !validPlayer) {
      setError('Use 2-16 letters, numbers, _ or - for both Room and Player name.');
      return;
    }
    socketActions.joinRoom(validRoom, validPlayer, spectate);
  };

  const handleQuickJoinRoom = (targetRoom: string, asSpectator: boolean) => {
    const cleanPlayer =
      validateName(playerInput) ?? `Pilot${Math.floor(10 + Math.random() * 89)}`;
    setPlayerInput(cleanPlayer);
    setRoomInput(targetRoom);
    socketActions.joinRoom(targetRoom, cleanPlayer, asSpectator);
  };

  return (
    <div className="home-container">
      {/* Arcade Marquee */}
      <div
        className="arcade-panel"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 12,
          padding: '22px 18px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', justifyContent: 'center' }}>
          <PieceMiniGrid piece={6} cellSize={13} />
          <h1 className="font-arcade marquee-title">RED TETRIS V2</h1>
          <PieceMiniGrid piece={1} cellSize={13} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
          <span className="badge badge-lost">RETRO SPACE-ARCADE</span>
          <span className="badge badge-bot">SRS + T-SPIN + 7-BAG</span>
          <span className="badge badge-master">MULTIPLAYER &amp; AI BOTS</span>
          <button
            type="button"
            className="arcade-btn arcade-btn-sm"
            onClick={onOpenSettings}
          >
            ⚙ SETTINGS
          </button>
        </div>
      </div>

      {error && (
        <div
          className="arcade-panel"
          style={{
            borderColor: '#ef4444',
            backgroundColor: 'rgba(127, 29, 29, 0.45)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <span style={{ color: '#fecaca', fontSize: 13 }}>⚠ {error}</span>
          <button
            type="button"
            className="arcade-btn arcade-btn-sm"
            onClick={() => setError(null)}
          >
            DISMISS
          </button>
        </div>
      )}

      <div className="home-grid">
        {/* Join / Create & Quick Play */}
        <div className="arcade-panel" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h2 className="font-arcade" style={{ fontSize: 13, margin: 0, color: '#22d3ee' }}>
            ENTER ARENA
          </h2>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label
                htmlFor="room-input"
                style={{ display: 'block', fontSize: 11, color: '#94a3b8', marginBottom: 4 }}
              >
                # ROOM NAME
              </label>
              <input
                id="room-input"
                className="arcade-input"
                type="text"
                maxLength={16}
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value)}
                placeholder="arena"
              />
            </div>

            <div>
              <label
                htmlFor="player-input"
                style={{ display: 'block', fontSize: 11, color: '#94a3b8', marginBottom: 4 }}
              >
                [ PLAYER NAME ]
              </label>
              <input
                id="player-input"
                className="arcade-input"
                type="text"
                maxLength={16}
                value={playerInput}
                onChange={(e) => setPlayerInput(e.target.value)}
                placeholder="Your handle (2-16 chars)"
                autoFocus
              />
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#cbd5e1' }}>
              <input
                type="checkbox"
                checked={spectate}
                onChange={(e) => setSpectate(e.target.checked)}
              />
              Join as Spectator (watch only)
            </label>

            {!canJoin && (
              <div style={{ fontSize: 11, color: '#fbbf24' }}>
                Names require 2–16 chars: letters, digits, <code>_</code> or <code>-</code>.
              </div>
            )}

            <button
              type="submit"
              className="arcade-btn arcade-btn-primary"
              disabled={!canJoin}
              style={{ width: '100%', padding: '12px 14px', fontSize: 12 }}
            >
              {spectate ? 'WATCH ROOM' : 'JOIN / CREATE ROOM'}
            </button>
          </form>

          {/* One-click Quick Play */}
          <div
            className="arcade-subpanel"
            style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
          >
            <div className="font-arcade" style={{ fontSize: 10, color: '#facc15' }}>
              QUICK PLAY (INSTANT START)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              <button
                type="button"
                className="arcade-btn arcade-btn-cyan arcade-btn-sm"
                onClick={() => socketActions.quickPlay('bot', playerInput)}
              >
                SOLO VS BOT
              </button>
              <button
                type="button"
                className="arcade-btn arcade-btn-green arcade-btn-sm"
                onClick={() => socketActions.quickPlay('sprint', playerInput)}
              >
                SPRINT 40L
              </button>
              <button
                type="button"
                className="arcade-btn arcade-btn-sm"
                onClick={() => socketActions.quickPlay('marathon', playerInput)}
              >
                MARATHON
              </button>
            </div>
          </div>
        </div>

        {/* Live Rooms Browser */}
        <div className="arcade-panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 className="font-arcade" style={{ fontSize: 13, margin: 0, color: '#f87171' }}>
              ACTIVE ROOMS ({rooms.length})
            </h2>
            <span style={{ fontSize: 11, color: '#64748b' }}>LIVE</span>
          </div>

          {rooms.length === 0 ? (
            <div
              className="arcade-subpanel"
              style={{
                padding: 26,
                textAlign: 'center',
                color: '#64748b',
                fontSize: 12,
                lineHeight: 1.7,
              }}
            >
              No active rooms right now.
              <br />
              Create one on the left or hit <strong>SOLO VS BOT</strong>!
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 330, overflowY: 'auto' }}>
              {rooms.map((r) => (
                <div
                  key={r.roomName}
                  className="arcade-subpanel"
                  style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span className="font-arcade" style={{ fontSize: 11, color: '#f8fafc' }}>
                        #{r.roomName}
                      </span>
                      <span className="badge badge-bot">{r.mode}</span>
                      <span
                        className={`badge ${
                          r.phase === 'playing' || r.phase === 'countdown'
                            ? 'badge-lost'
                            : 'badge-win'
                        }`}
                      >
                        {r.phase}
                      </span>
                    </div>
                    <span style={{ fontSize: 11, color: '#94a3b8' }}>
                      {r.humanCount}H{r.botCount > 0 ? ` + ${r.botCount}BOT` : ''}
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    {r.playerNames.map((n) => (
                      <span
                        key={n}
                        style={{
                          fontSize: 11,
                          padding: '2px 6px',
                          background: '#060b14',
                          border: '1px solid #1e293b',
                          color: '#cbd5e1',
                        }}
                      >
                        {n}
                      </span>
                    ))}
                  </div>

                  <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="arcade-btn arcade-btn-sm"
                      onClick={() => handleQuickJoinRoom(r.roomName, true)}
                    >
                      SPECTATE
                    </button>
                    <button
                      type="button"
                      className="arcade-btn arcade-btn-cyan arcade-btn-sm"
                      onClick={() => handleQuickJoinRoom(r.roomName, false)}
                    >
                      JOIN
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Direct invite tip */}
          <div style={{ fontSize: 11, color: '#64748b', marginTop: 'auto' }}>
            Tip: Share direct URLs like <code>/#arena[Player1]</code> to jump straight into a room.
          </div>
        </div>
      </div>
    </div>
  );
}
