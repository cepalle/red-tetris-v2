import { useSettingsStore } from '@client/store/settingsStore';

type NoteEvent = readonly [freq: number, beats: number];

// Authentic Korobeiniki (Tetris Theme A) lead + bass pattern (in beats)
const LEAD_MELODY: readonly NoteEvent[] = [
  [659.25, 1], [493.88, 0.5], [523.25, 0.5], [587.33, 1], [523.25, 0.5], [493.88, 0.5],
  [440.0, 1], [440.0, 0.5], [523.25, 0.5], [659.25, 1], [587.33, 0.5], [523.25, 0.5],
  [493.88, 1.5], [523.25, 0.5], [587.33, 1], [659.25, 1],
  [523.25, 1], [440.0, 1], [440.0, 2],
  [0, 0.5], [587.33, 1], [698.46, 0.5], [880.0, 1], [783.99, 0.5], [698.46, 0.5],
  [659.25, 1.5], [523.25, 0.5], [659.25, 1], [587.33, 0.5], [523.25, 0.5],
  [493.88, 1], [493.88, 0.5], [523.25, 0.5], [587.33, 1], [659.25, 1],
  [523.25, 1], [440.0, 1], [440.0, 2],
];

const BASS_LINE: readonly NoteEvent[] = [
  [164.81, 0.5], [329.63, 0.5], [164.81, 0.5], [329.63, 0.5],
  [164.81, 0.5], [329.63, 0.5], [164.81, 0.5], [329.63, 0.5],
  [110.0, 0.5], [220.0, 0.5], [110.0, 0.5], [220.0, 0.5],
  [110.0, 0.5], [220.0, 0.5], [110.0, 0.5], [220.0, 0.5],
  [164.81, 0.5], [329.63, 0.5], [164.81, 0.5], [329.63, 0.5],
  [110.0, 0.5], [220.0, 0.5], [110.0, 0.5], [220.0, 0.5],
  [146.83, 0.5], [293.66, 0.5], [146.83, 0.5], [293.66, 0.5],
  [130.81, 0.5], [261.63, 0.5], [110.0, 0.5], [220.0, 0.5],
  [164.81, 0.5], [329.63, 0.5], [164.81, 0.5], [329.63, 0.5],
  [110.0, 0.5], [220.0, 0.5], [110.0, 0.5], [220.0, 0.5],
  [164.81, 0.5], [329.63, 0.5], [164.81, 0.5], [329.63, 0.5],
  [110.0, 0.5], [220.0, 0.5], [110.0, 0.5], [220.0, 0.5],
];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private isMusicPlaying = false;
  private tempoMultiplier = 1;
  private leadIndex = 0;
  private bassIndex = 0;
  private nextLeadTime = 0;
  private nextBassTime = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') {
      return null;
    }
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) {
          return null;
        }
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  unlock(): void {
    this.ensureContext();
  }

  private getSfxGain(): number {
    const state = useSettingsStore.getState();
    return state.sfxEnabled ? state.sfxVolume : 0;
  }

  private getMusicGain(): number {
    const state = useSettingsStore.getState();
    return state.musicEnabled ? state.musicVolume : 0;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    delaySec = 0,
    endFreq?: number,
  ): void {
    if (volume <= 0 || freq <= 0) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }

    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq && endFreq > 0) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, start + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  }

  playMove(): void {
    const v = this.getSfxGain() * 0.14;
    this.playTone(260, 0.035, 'square', v, 0, 290);
  }

  playRotate(): void {
    const v = this.getSfxGain() * 0.18;
    this.playTone(440, 0.055, 'triangle', v, 0, 580);
  }

  playHold(): void {
    const v = this.getSfxGain() * 0.18;
    this.playTone(330, 0.045, 'square', v, 0);
    this.playTone(495, 0.06, 'square', v, 0.045);
  }

  playSoftDrop(): void {
    const v = this.getSfxGain() * 0.08;
    this.playTone(170, 0.025, 'triangle', v);
  }

  playHardDrop(): void {
    const v = this.getSfxGain() * 0.25;
    this.playTone(190, 0.075, 'sawtooth', v, 0, 75);
  }

  playClear(lines: number, combo = 0): void {
    const v = this.getSfxGain() * 0.24;
    const pitchBoost = Math.min(1.6, 1 + combo * 0.08);
    const notes =
      lines >= 4
        ? [523.25, 659.25, 783.99, 1046.5]
        : lines === 3
          ? [493.88, 659.25, 880]
          : lines === 2
            ? [440, 659.25]
            : [392, 523.25];
    notes.forEach((n, idx) => {
      this.playTone(n * pitchBoost, 0.11, 'square', v, idx * 0.055);
    });
  }

  playTSpin(): void {
    const v = this.getSfxGain() * 0.26;
    [587.33, 739.99, 880, 1174.66].forEach((n, idx) => {
      this.playTone(n, 0.09, 'sawtooth', v * 0.85, idx * 0.04);
    });
  }

  playPerfectClear(): void {
    const v = this.getSfxGain() * 0.28;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((n, idx) => {
      this.playTone(n, 0.14, 'square', v, idx * 0.06);
    });
  }

  playGarbageHit(): void {
    const v = this.getSfxGain() * 0.26;
    this.playTone(140, 0.14, 'sawtooth', v, 0, 58);
  }

  playLevelUp(): void {
    const v = this.getSfxGain() * 0.22;
    [440, 554.37, 659.25, 880].forEach((n, idx) => {
      this.playTone(n, 0.08, 'triangle', v, idx * 0.05);
    });
  }

  playCountdown(go = false): void {
    const v = this.getSfxGain() * 0.24;
    if (go) {
      this.playTone(880, 0.22, 'square', v);
    } else {
      this.playTone(440, 0.1, 'square', v);
    }
  }

  playWin(): void {
    const v = this.getSfxGain() * 0.26;
    [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((n, idx) => {
      this.playTone(n, 0.14, 'square', v, idx * 0.09);
    });
  }

  playLose(): void {
    const v = this.getSfxGain() * 0.25;
    [392, 349.23, 311.13, 261.63].forEach((n, idx) => {
      this.playTone(n, 0.16, 'sawtooth', v, idx * 0.1);
    });
  }

  setTempoDanger(highDanger: boolean): void {
    this.tempoMultiplier = highDanger ? 1.14 : 1.0;
  }

  startMusic(): void {
    if (this.isMusicPlaying) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    this.isMusicPlaying = true;
    this.leadIndex = 0;
    this.bassIndex = 0;
    this.nextLeadTime = ctx.currentTime + 0.06;
    this.nextBassTime = ctx.currentTime + 0.06;

    this.musicTimer = setInterval(() => this.scheduleMusic(), 60);
  }

  stopMusic(): void {
    this.isMusicPlaying = false;
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private scheduleMusic(): void {
    if (!this.isMusicPlaying || !this.ctx) {
      return;
    }
    const musicGain = this.getMusicGain();
    const beatSec = 60 / (144 * this.tempoMultiplier);
    const lookahead = this.ctx.currentTime + 0.22;

    while (this.nextLeadTime < lookahead) {
      const [freq, beats] = LEAD_MELODY[this.leadIndex];
      const dur = beats * beatSec;
      if (musicGain > 0 && freq > 0) {
        this.scheduleNote(freq, this.nextLeadTime, dur * 0.86, 'square', musicGain * 0.12);
      }
      this.nextLeadTime += dur;
      this.leadIndex = (this.leadIndex + 1) % LEAD_MELODY.length;
    }

    while (this.nextBassTime < lookahead) {
      const [freq, beats] = BASS_LINE[this.bassIndex];
      const dur = beats * beatSec;
      if (musicGain > 0 && freq > 0) {
        this.scheduleNote(freq, this.nextBassTime, dur * 0.78, 'triangle', musicGain * 0.16);
      }
      this.nextBassTime += dur;
      this.bassIndex = (this.bassIndex + 1) % BASS_LINE.length;
    }
  }

  private scheduleNote(
    freq: number,
    startTime: number,
    dur: number,
    type: OscillatorType,
    volume: number,
  ): void {
    if (!this.ctx || startTime < this.ctx.currentTime - 0.05) {
      return;
    }
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.01);
  }
}

export const soundEngine = new SoundEngine();
