// Subtle Web Audio API synthesizer for BondBox tactile game feedback

let audioCtx: AudioContext | null = null;
let isMuted = false;
let sfxEnabled = true;

try {
  const savedMuted = localStorage.getItem('bondbox_muted');
  if (savedMuted === 'true') isMuted = true;
  const savedSfx = localStorage.getItem('bondbox_sfx_enabled');
  if (savedSfx === 'false') sfxEnabled = false;
} catch {
  // Ignore storage restrictions
}

function getContext(): AudioContext | null {
  if (isMuted || !sfxEnabled || typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function getSoundMuted(): boolean {
  return isMuted;
}

export function setSoundMuted(muted: boolean): void {
  isMuted = muted;
  try {
    localStorage.setItem('bondbox_muted', String(muted));
  } catch {
    // Ignore
  }
}

export function getSfxEnabled(): boolean {
  return sfxEnabled;
}

export function setSfxEnabled(enabled: boolean): void {
  sfxEnabled = enabled;
  try {
    localStorage.setItem('bondbox_sfx_enabled', String(enabled));
  } catch {
    // Ignore
  }
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.08,
  delay = 0,
  endFreq?: number
) {
  const ctx = getContext();
  if (!ctx) return;

  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export const sfx = {
  click() {
    playTone(520, 0.06, 'triangle', 0.06, 0, 380);
  },
  join() {
    playTone(440, 0.12, 'sine', 0.07, 0);
    playTone(659.25, 0.16, 'sine', 0.07, 0.08);
  },
  correct() {
    playTone(523.25, 0.12, 'triangle', 0.08, 0);
    playTone(659.25, 0.12, 'triangle', 0.08, 0.07);
    playTone(783.99, 0.2, 'triangle', 0.09, 0.14);
  },
  wrong() {
    playTone(260, 0.14, 'sawtooth', 0.04, 0, 210);
    playTone(210, 0.18, 'sawtooth', 0.04, 0.11, 175);
  },
  tick() {
    playTone(880, 0.04, 'square', 0.025, 0, 620);
  },
  flip() {
    playTone(340, 0.09, 'sine', 0.06, 0, 640);
  },
  spinTick() {
    playTone(740, 0.035, 'triangle', 0.045, 0, 480);
  },
  reaction() {
    playTone(580, 0.08, 'sine', 0.04, 0, 860);
  },
  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      playTone(n, 0.22, 'triangle', 0.08, idx * 0.085);
    });
  },
};
