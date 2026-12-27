// Subtle Apple-inspired synthesized Web Audio UI sound effects + haptics

export type SoundCue =
  | 'tap'
  | 'nav'
  | 'pop'
  | 'react'
  | 'send'
  | 'receive'
  | 'toggle'
  | 'recordStart'
  | 'recordStop'
  | 'win'
  | 'alert';

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    try {
      audioCtx = new AudioCtor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function triggerHaptic(pattern: number | number[] = 8): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore on unsupported devices
  }
}

export function playUiSound(cue: SoundCue, enabled: boolean): void {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime;

  const playTone = (
    freq: number,
    endFreq: number,
    duration: number,
    gainPeak: number,
    type: OscillatorType = 'sine',
    delay = 0
  ) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + delay);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + delay + duration);
    }
    gain.gain.setValueAtTime(0.0001, now + delay);
    gain.gain.linearRampToValueAtTime(gainPeak, now + delay + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + delay);
    osc.stop(now + delay + duration + 0.02);
  };

  switch (cue) {
    case 'tap':
      triggerHaptic(6);
      playTone(540, 420, 0.05, 0.032, 'sine');
      break;
    case 'nav':
      triggerHaptic(8);
      playTone(680, 520, 0.045, 0.028, 'sine');
      playTone(960, 900, 0.04, 0.012, 'triangle', 0.015);
      break;
    case 'pop':
      triggerHaptic(10);
      playTone(360, 740, 0.08, 0.036, 'sine');
      playTone(980, 1080, 0.06, 0.014, 'sine', 0.028);
      break;
    case 'react':
      triggerHaptic([8, 22, 8]);
      playTone(740, 1108.73, 0.085, 0.035, 'sine');
      playTone(1318.5, 1480, 0.095, 0.022, 'triangle', 0.035);
      break;
    case 'toggle':
      triggerHaptic(10);
      playTone(460, 640, 0.062, 0.036, 'triangle');
      break;
    case 'recordStart':
      triggerHaptic([12, 20, 8]);
      playTone(440, 660, 0.09, 0.04, 'sine');
      playTone(880, 880, 0.1, 0.03, 'sine', 0.07);
      break;
    case 'recordStop':
      triggerHaptic(14);
      playTone(820, 520, 0.11, 0.038, 'sine');
      break;
    case 'send':
      triggerHaptic(12);
      playTone(480, 780, 0.1, 0.048, 'sine');
      playTone(780, 980, 0.085, 0.028, 'sine', 0.042);
      break;
    case 'receive':
      playTone(620, 660, 0.09, 0.034, 'sine');
      playTone(880, 880, 0.12, 0.026, 'sine', 0.055);
      break;
    case 'alert':
      triggerHaptic([12, 40, 12]);
      playTone(587.33, 587.33, 0.12, 0.04, 'sine');
      playTone(880, 880, 0.16, 0.04, 'sine', 0.09);
      break;
    case 'win':
      triggerHaptic([16, 30, 24]);
      playTone(523.25, 523.25, 0.14, 0.048, 'triangle', 0);
      playTone(659.25, 659.25, 0.14, 0.048, 'triangle', 0.08);
      playTone(783.99, 783.99, 0.24, 0.055, 'triangle', 0.16);
      break;
  }
}

/**
 * Plays a short preview chime shaped like the selected voice modulation effect.
 */
export function playVoicePreviewChime(effect: 'natural' | 'studio' | 'warm' | 'bright' | 'robot'): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const cfg = {
    natural: { freqs: [440, 554.37, 659.25], type: 'sine' as OscillatorType, dur: 0.11 },
    studio: { freqs: [392, 493.88, 587.33], type: 'triangle' as OscillatorType, dur: 0.13 },
    warm: { freqs: [261.63, 329.63, 392], type: 'sine' as OscillatorType, dur: 0.16 },
    bright: { freqs: [587.33, 783.99, 1046.5], type: 'sine' as OscillatorType, dur: 0.09 },
    robot: { freqs: [220, 330, 220, 440], type: 'square' as OscillatorType, dur: 0.065 },
  }[effect];

  cfg.freqs.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = cfg.type;
    osc.frequency.setValueAtTime(freq, now + idx * 0.065);
    gain.gain.setValueAtTime(0.0001, now + idx * 0.065);
    gain.gain.linearRampToValueAtTime(effect === 'robot' ? 0.022 : 0.036, now + idx * 0.065 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.065 + cfg.dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + idx * 0.065);
    osc.stop(now + idx * 0.065 + cfg.dur + 0.02);
  });
}
