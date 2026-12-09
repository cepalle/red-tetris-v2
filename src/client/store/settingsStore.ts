import { create } from 'zustand';

export type BindableAction =
  | 'left'
  | 'right'
  | 'down'
  | 'drop'
  | 'rotCw'
  | 'rotCcw'
  | 'rot180'
  | 'hold';

export type KeyBindings = Record<BindableAction, string>;

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  left: 'ArrowLeft',
  right: 'ArrowRight',
  down: 'ArrowDown',
  drop: 'Space',
  rotCw: 'ArrowUp',
  rotCcw: 'KeyZ',
  rot180: 'KeyA',
  hold: 'KeyC',
};

export interface SettingsState {
  dasMs: number;
  arrMs: number;
  sdfMs: number;
  showGhost: boolean;
  opponentView: 'spectrum' | 'color';
  crtScanlines: boolean;
  screenShake: boolean;
  musicEnabled: boolean;
  sfxEnabled: boolean;
  musicVolume: number;
  sfxVolume: number;
  keyBindings: KeyBindings;
  setSetting: <K extends keyof Omit<SettingsState, 'setSetting' | 'setKeyBinding' | 'resetDefaults'>>(
    key: K,
    value: SettingsState[K],
  ) => void;
  setKeyBinding: (action: BindableAction, code: string) => void;
  resetDefaults: () => void;
}

const STORAGE_KEY = 'red-tetris-v2-settings';

interface PersistedSettings {
  dasMs: number;
  arrMs: number;
  sdfMs: number;
  showGhost: boolean;
  opponentView: 'spectrum' | 'color';
  crtScanlines: boolean;
  screenShake: boolean;
  musicEnabled: boolean;
  sfxEnabled: boolean;
  musicVolume: number;
  sfxVolume: number;
  keyBindings: KeyBindings;
}

const DEFAULT_PERSISTED: PersistedSettings = {
  dasMs: 145,
  arrMs: 32,
  sdfMs: 30,
  showGhost: true,
  opponentView: 'spectrum',
  crtScanlines: false,
  screenShake: true,
  musicEnabled: true,
  sfxEnabled: true,
  musicVolume: 0.35,
  sfxVolume: 0.65,
  keyBindings: DEFAULT_KEY_BINDINGS,
};

function loadInitialSettings(): PersistedSettings {
  if (typeof window === 'undefined') {
    return DEFAULT_PERSISTED;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return DEFAULT_PERSISTED;
    }
    const parsed = JSON.parse(raw) as Partial<PersistedSettings>;
    return {
      ...DEFAULT_PERSISTED,
      ...parsed,
      keyBindings: {
        ...DEFAULT_KEY_BINDINGS,
        ...(parsed.keyBindings ?? {}),
      },
    };
  } catch {
    return DEFAULT_PERSISTED;
  }
}

function saveSettings(state: SettingsState): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    const payload: PersistedSettings = {
      dasMs: state.dasMs,
      arrMs: state.arrMs,
      sdfMs: state.sdfMs,
      showGhost: state.showGhost,
      opponentView: state.opponentView,
      crtScanlines: state.crtScanlines,
      screenShake: state.screenShake,
      musicEnabled: state.musicEnabled,
      sfxEnabled: state.sfxEnabled,
      musicVolume: state.musicVolume,
      sfxVolume: state.sfxVolume,
      keyBindings: state.keyBindings,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export const useSettingsStore = create<SettingsState>((set) => ({
  ...loadInitialSettings(),
  setSetting: (key, value) =>
    set((prev) => {
      const next = { ...prev, [key]: value };
      saveSettings(next);
      return next;
    }),
  setKeyBinding: (action, code) =>
    set((prev) => {
      const next: SettingsState = {
        ...prev,
        keyBindings: {
          ...prev.keyBindings,
          [action]: code,
        },
      };
      saveSettings(next);
      return next;
    }),
  resetDefaults: () =>
    set((prev) => {
      const next: SettingsState = {
        ...prev,
        ...DEFAULT_PERSISTED,
      };
      saveSettings(next);
      return next;
    }),
}));
