/** Slot sounds made in the browser. They stay silent until the player has tapped, and the choice to mute is remembered. */
const KEY = 'raika:sound';
export const soundOn = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export const setSound = (on: boolean) => { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private mode */ } window.dispatchEvent(new Event(`${KEY}-change`)); };

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let hiss: AudioBuffer | null = null;

function audio() {
  if (!soundOn()) return null;
  if (!(navigator.userActivation?.hasBeenActive ?? true)) return null;
  ctx ??= new AudioContext();
  if (!out) { out = ctx.createGain(); out.gain.value = 0.2; const c = ctx.createDynamicsCompressor(); out.connect(c); c.connect(ctx.destination); }
  if (!hiss) { hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}
function envelope(c: AudioContext, at: number, len: number, gain: number) { const g = c.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(gain, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, at + len); g.connect(out!); return g; }
function tone(freq: number, len: number, gain: number, { to, at = 0, type = 'triangle' }: { to?: number; at?: number; type?: OscillatorType } = {}) { const c = audio(); if (!c) return; const t = c.currentTime + at; const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len); o.connect(envelope(c, t, len, gain)); o.start(t); o.stop(t + len + 0.05); }
function noise(from: number, to: number, len: number, gain: number, at = 0, q = 0.8) { const c = audio(); if (!c) return; const t = c.currentTime + at; const s = c.createBufferSource(); s.buffer = hiss; s.loop = true; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len); s.connect(f); f.connect(envelope(c, t, len, gain)); s.start(t); s.stop(t + len + 0.05); }

export const thud = (step = 0) => { tone(150 - step * 6, 0.12, 0.7, { to: 60 }); noise(900, 300, 0.05, 0.2); };
export const whoosh = () => noise(300, 1800, 0.45, 0.5);
export const pop = (n: number) => { noise(2600, 500, 0.22, 0.8); [0, 4, 7].forEach((s, i) => tone(520 * 2 ** ((s + Math.min(12, n - 5)) / 12), 0.3, 0.35, { at: i * 0.05, type: 'sine' })); };
export const boom = () => { tone(110, 0.8, 1.3, { to: 34 }); noise(500, 60, 0.7, 0.9); };
export const thunder = () => { noise(5200, 900, 0.12, 1.5, 0, 0.5); noise(420, 55, 1.3, 1.5, 0.04, 0.6); tone(75, 0.9, 1, { to: 30, at: 0.03 }); };
export const roar = () => { tone(95, 1.1, 0.8, { to: 52, type: 'sawtooth' }); tone(101, 1.1, 0.7, { to: 47, type: 'sawtooth' }); noise(700, 180, 1.2, 1.1, 0.05, 0.6); };
export const fire = () => noise(1200, 260, 0.9, 1.2, 0, 0.4);
export const swell = () => { noise(160, 700, 0.9, 1, 0, 0.7); tone(58, 0.9, 1, { to: 90 }); };
export const charge = (n: number) => { const f = 440 * 2 ** (Math.min(20, n) / 12); tone(f, 0.35, 0.5, { to: f * 1.5, type: 'sine' }); tone(f * 2, 0.25, 0.25, { at: 0.04, type: 'sine' }); };
