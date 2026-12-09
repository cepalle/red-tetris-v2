import { useEffect, useState } from 'react';
import {
  useSettingsStore,
  type BindableAction,
} from '@client/store/settingsStore';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

const ACTION_LABELS: ReadonlyArray<{ action: BindableAction; label: string }> = [
  { action: 'left', label: 'Move Left' },
  { action: 'right', label: 'Move Right' },
  { action: 'down', label: 'Soft Drop' },
  { action: 'drop', label: 'Hard Drop' },
  { action: 'rotCw', label: 'Rotate CW' },
  { action: 'rotCcw', label: 'Rotate CCW' },
  { action: 'rot180', label: 'Rotate 180°' },
  { action: 'hold', label: 'Hold Piece' },
];

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const settings = useSettingsStore();
  const [capturing, setCapturing] = useState<BindableAction | null>(null);

  useEffect(() => {
    if (!open || !capturing) {
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setCapturing(null);
        return;
      }
      settings.setKeyBinding(capturing, e.code);
      setCapturing(null);
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, capturing, settings]);

  if (!open) {
    return null;
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        backgroundColor: 'rgba(4, 7, 15, 0.82)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        className="arcade-panel"
        style={{
          width: '100%',
          maxWidth: 560,
          maxHeight: '90vh',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 className="font-arcade" style={{ fontSize: 15, margin: 0, color: '#22d3ee' }}>
            SETTINGS &amp; CONTROLS
          </h2>
          <button type="button" className="arcade-btn arcade-btn-sm" onClick={onClose}>
            CLOSE
          </button>
        </div>

        {/* Handling (DAS / ARR / SDF) */}
        <div className="arcade-subpanel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="font-arcade" style={{ fontSize: 10, color: '#facc15' }}>
            HANDLING (DAS / ARR / SDF)
          </div>
          <label style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
            <span>DAS (Auto-Shift Delay): {settings.dasMs} ms</span>
            <input
              type="range"
              min={60}
              max={300}
              step={5}
              value={settings.dasMs}
              onChange={(e) => settings.setSetting('dasMs', Number(e.target.value))}
            />
          </label>
          <label style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
            <span>ARR (Auto-Repeat Rate): {settings.arrMs === 0 ? 'INSTANT' : `${settings.arrMs} ms`}</span>
            <input
              type="range"
              min={0}
              max={80}
              step={2}
              value={settings.arrMs}
              onChange={(e) => settings.setSetting('arrMs', Number(e.target.value))}
            />
          </label>
          <label style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
            <span>SDF (Soft Drop Interval): {settings.sdfMs} ms</span>
            <input
              type="range"
              min={15}
              max={90}
              step={5}
              value={settings.sdfMs}
              onChange={(e) => settings.setSetting('sdfMs', Number(e.target.value))}
            />
          </label>
        </div>

        {/* Audio & Visual */}
        <div className="arcade-subpanel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="font-arcade" style={{ fontSize: 10, color: '#facc15' }}>
            AUDIO &amp; VISUALS
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={settings.musicEnabled}
                onChange={(e) => settings.setSetting('musicEnabled', e.target.checked)}
              />
              Chiptune Music
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={settings.sfxEnabled}
                onChange={(e) => settings.setSetting('sfxEnabled', e.target.checked)}
              />
              Sound FX
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={settings.showGhost}
                onChange={(e) => settings.setSetting('showGhost', e.target.checked)}
              />
              Ghost Piece
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={settings.screenShake}
                onChange={(e) => settings.setSetting('screenShake', e.target.checked)}
              />
              Screen Shake
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={settings.crtScanlines}
                onChange={(e) => settings.setSetting('crtScanlines', e.target.checked)}
              />
              CRT Scanlines
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>Opponents:</span>
              <select
                value={settings.opponentView}
                onChange={(e) =>
                  settings.setSetting('opponentView', e.target.value as 'spectrum' | 'color')
                }
                style={{ background: '#070b14', color: '#f8fafc', border: '1px solid #334155', padding: 2 }}
              >
                <option value="spectrum">Red Spectrum</option>
                <option value="color">Color Boards</option>
              </select>
            </label>
          </div>
          <label style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
            <span>Music Volume: {Math.round(settings.musicVolume * 100)}%</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.musicVolume}
              onChange={(e) => settings.setSetting('musicVolume', Number(e.target.value))}
            />
          </label>
          <label style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
            <span>SFX Volume: {Math.round(settings.sfxVolume * 100)}%</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.sfxVolume}
              onChange={(e) => settings.setSetting('sfxVolume', Number(e.target.value))}
            />
          </label>
        </div>

        {/* Keybindings */}
        <div className="arcade-subpanel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="font-arcade" style={{ fontSize: 10, color: '#facc15' }}>
              KEY BINDINGS
            </span>
            <span style={{ fontSize: 11, color: '#94a3b8' }}>
              Also active: X=CW, S/Shift=Hold
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            {ACTION_LABELS.map(({ action, label }) => {
              const isWaiting = capturing === action;
              return (
                <div
                  key={action}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    background: '#060a12',
                    padding: '4px 8px',
                    border: '1px solid #1e293b',
                    fontSize: 12,
                  }}
                >
                  <span>{label}</span>
                  <button
                    type="button"
                    className={`arcade-btn arcade-btn-sm ${isWaiting ? 'arcade-btn-primary' : ''}`}
                    onClick={() => setCapturing(action)}
                  >
                    {isWaiting ? 'PRESS KEY...' : settings.keyBindings[action]}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
          <button
            type="button"
            className="arcade-btn arcade-btn-sm"
            onClick={() => settings.resetDefaults()}
          >
            RESET DEFAULTS
          </button>
          <button type="button" className="arcade-btn arcade-btn-cyan" onClick={onClose}>
            DONE
          </button>
        </div>
      </div>
    </div>
  );
}
