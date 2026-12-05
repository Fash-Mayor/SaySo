let audioCtx: AudioContext | null = null;
let muted = false;

function getContext(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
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

export function isAudioMuted(): boolean {
  return muted;
}

export function setAudioMuted(next: boolean): void {
  muted = next;
}

function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.14,
  delaySec = 0,
): void {
  const ctx = getContext();
  if (!ctx) return;

  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export function playCorrectChime(): void {
  playTone(587.33, 0.12, 'triangle', 0.15, 0);
  playTone(880, 0.18, 'triangle', 0.16, 0.07);
}

export function playWrongThud(): void {
  playTone(260, 0.12, 'sine', 0.11, 0);
  playTone(210, 0.14, 'sine', 0.09, 0.06);
}

export function playFailedBuzzer(): void {
  playTone(175, 0.22, 'sawtooth', 0.1, 0);
  playTone(138, 0.26, 'sawtooth', 0.1, 0.1);
}

export function playCountdownTick(urgent = false): void {
  playTone(urgent ? 920 : 660, 0.06, 'sine', urgent ? 0.11 : 0.06, 0);
}

export function playTurnEndFanfare(): void {
  playTone(523.25, 0.14, 'triangle', 0.13, 0);
  playTone(659.25, 0.14, 'triangle', 0.13, 0.1);
  playTone(783.99, 0.28, 'triangle', 0.15, 0.2);
}
