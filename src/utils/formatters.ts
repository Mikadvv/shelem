import { notifySpeakerPlayback } from './audioProcessor';

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toFa(value: string | number): string {
  return String(value).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

export function formatCoins(amount: number): string {
  return toFa(Math.round(amount).toLocaleString('en-US'));
}

export function formatUsdt(amount: number): string {
  return toFa(amount.toFixed(2));
}

// Lightweight Web Audio API sound effects (no external audio assets required)
let audioCtx: AudioContext | null = null;
function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export type CardImpactKind = 'normal' | 'trump' | 'cut' | 'joker';

export function triggerCardImpactHaptic(kind: CardImpactKind): void {
  if (typeof window === 'undefined') return;
  try {
    const native = (window as unknown as { ShelemNative?: { vibrate?: (ms: number) => void } }).ShelemNative;
    if (native?.vibrate) {
      const ms = kind === 'joker' ? 95 : kind === 'cut' ? 80 : kind === 'trump' ? 45 : 15;
      native.vibrate(ms);
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      if (kind === 'joker') navigator.vibrate([65, 28, 85]);
      else if (kind === 'cut') navigator.vibrate([50, 22, 65]);
      else if (kind === 'trump') navigator.vibrate(38);
      else navigator.vibrate(12);
    }
  } catch {
    // Ignore unsupported vibration
  }
}

export function playTickTockSound(step: number, enabled = true): void {
  if (!enabled) return;
  notifySpeakerPlayback(120);
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const isTick = step % 2 === 1;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isTick ? 1120 : 820, now);
    osc.frequency.exponentialRampToValueAtTime(isTick ? 540 : 410, now + 0.045);

    gain.gain.setValueAtTime(0.085, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  } catch {
    // Ignore audio context restrictions
  }
}

function playFilteredNoiseBurst(
  ctx: AudioContext,
  now: number,
  duration: number,
  freq: number,
  q: number,
  gainAmount: number
) {
  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    const env = Math.pow(1 - i / sampleCount, 1.8);
    data[i] = (Math.random() * 2 - 1) * env;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(freq, now);
  filter.Q.setValueAtTime(q, now);

  const g = ctx.createGain();
  g.gain.setValueAtTime(gainAmount, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + duration);

  src.connect(filter);
  filter.connect(g);
  g.connect(ctx.destination);
  src.start(now);
}

export function playCardSlamSound(kind: CardImpactKind = 'normal', enabled = true): void {
  if (!enabled) return;
  notifySpeakerPlayback(kind === 'normal' ? 180 : 340);
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Felt thud sub-bass
    const thudOsc = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thudOsc.type = 'sine';
    const startFreq = kind === 'joker' ? 175 : kind === 'cut' ? 160 : kind === 'trump' ? 145 : 195;
    const endFreq = kind === 'joker' ? 38 : kind === 'cut' ? 42 : kind === 'trump' ? 52 : 78;
    const thudDur = kind === 'joker' ? 0.24 : kind === 'cut' ? 0.21 : kind === 'trump' ? 0.16 : 0.095;
    const thudVol = kind === 'joker' ? 0.34 : kind === 'cut' ? 0.3 : kind === 'trump' ? 0.22 : 0.11;

    thudOsc.frequency.setValueAtTime(startFreq, now);
    thudOsc.frequency.exponentialRampToValueAtTime(endFreq, now + thudDur);
    thudGain.gain.setValueAtTime(thudVol, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + thudDur);

    thudOsc.connect(thudGain);
    thudGain.connect(ctx.destination);
    thudOsc.start(now);
    thudOsc.stop(now + thudDur + 0.01);

    // 2. Crisp card snap noise on wooden table
    const snapFreq = kind === 'joker' ? 1600 : kind === 'cut' ? 1450 : kind === 'trump' ? 1250 : 1100;
    const snapGain = kind === 'joker' ? 0.28 : kind === 'cut' ? 0.24 : kind === 'trump' ? 0.18 : 0.11;
    playFilteredNoiseBurst(ctx, now, kind === 'normal' ? 0.045 : 0.075, snapFreq, 1.3, snapGain);

    // 3. Dramatic second punch / accent for trump cut or joker
    if (kind === 'cut' || kind === 'joker') {
      const punch = ctx.createOscillator();
      const punchGain = ctx.createGain();
      punch.type = 'triangle';
      punch.frequency.setValueAtTime(kind === 'joker' ? 420 : 320, now);
      punch.frequency.exponentialRampToValueAtTime(kind === 'joker' ? 190 : 110, now + 0.14);
      punchGain.gain.setValueAtTime(0.14, now);
      punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      punch.connect(punchGain);
      punchGain.connect(ctx.destination);
      punch.start(now);
      punch.stop(now + 0.16);
    }
  } catch {
    // Ignore audio context restrictions
  }
}

export function playUiTone(type: 'click' | 'card' | 'win' | 'tick' | 'coin', enabled = true): void {
  if (!enabled) return;
  notifySpeakerPlayback(type === 'win' ? 420 : 220);
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'click') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(310, now + 0.05);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc.start(now);
      osc.stop(now + 0.06);
    } else if (type === 'card') {
      playCardSlamSound('normal', true);
      return;
    } else if (type === 'tick') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(760, now);
      gain.gain.setValueAtTime(0.03, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
      osc.start(now);
      osc.stop(now + 0.035);
    } else if (type === 'coin') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.setValueAtTime(1320, now + 0.06);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.23);
    } else if (type === 'win') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.09);
      osc.frequency.setValueAtTime(783.99, now + 0.18);
      osc.frequency.setValueAtTime(1046.5, now + 0.27);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.start(now);
      osc.stop(now + 0.5);
    }
  } catch {
    // Ignore audio context restrictions
  }
}
