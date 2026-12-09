import { useEffect, useRef } from 'react';
import { GameArena } from '@client/components/GameArena';
import { HomeLobby } from '@client/components/HomeLobby';
import { SettingsModal } from '@client/components/SettingsModal';
import { StarfieldCanvas } from '@client/components/StarfieldCanvas';
import {
  initSocketClient,
  parseHashInvite,
  socketActions,
} from '@client/services/socketClient';
import { useGameStore } from '@client/store/gameStore';
import { useSettingsStore } from '@client/store/settingsStore';

export function App() {
  const connected = useGameStore((s) => s.connected);
  const room = useGameStore((s) => s.room);
  const settingsOpen = useGameStore((s) => s.settingsOpen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const crtScanlines = useSettingsStore((s) => s.crtScanlines);

  const initialInviteRef = useRef(parseHashInvite());
  const autoJoinedRef = useRef(false);

  useEffect(() => {
    const socket = initSocketClient();
    const invite = initialInviteRef.current;

    if (invite && invite.roomName && invite.playerName && !autoJoinedRef.current) {
      autoJoinedRef.current = true;
      const tryJoin = () => {
        socketActions.joinRoom(invite.roomName, invite.playerName!);
      };
      if (socket.connected) {
        tryJoin();
      } else {
        socket.once('connect', tryJoin);
      }
    }
  }, []);

  return (
    <>
      <StarfieldCanvas />
      {crtScanlines && <div className="crt-overlay" aria-hidden="true" />}

      <div className="app-shell">
        {!connected ? (
          <div className="home-container" style={{ alignItems: 'center', marginTop: 80 }}>
            <div className="arcade-panel" style={{ textAlign: 'center', maxWidth: 420, padding: 28 }}>
              <h1 className="font-arcade" style={{ fontSize: 16, color: '#f87171', margin: '0 0 12px' }}>
                CONNECTING TO SERVER...
              </h1>
              <p style={{ fontSize: 12, color: '#94a3b8', margin: 0 }}>
                Waiting for WebSocket link to Red Tetris V2 server.
              </p>
            </div>
          </div>
        ) : room ? (
          <GameArena onOpenSettings={() => setSettingsOpen(true)} />
        ) : (
          <HomeLobby
            initialRoomName={initialInviteRef.current?.roomName}
            initialPlayerName={initialInviteRef.current?.playerName}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}
      </div>

      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </>
  );
}
