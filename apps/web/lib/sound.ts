'use client';

import { useSyncExternalStore } from 'react';

/** Small synthesised sounds, so nothing is downloaded. They only follow something the player did. */
const KEY = 'raika:sound';
const CHANGE = 'raika:sound-change';
let ctx: AudioContext | null = null;
let out: GainNode | null = null;

export const soundOn = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export const setSound = (next: boolean) => { try { localStorage.setItem(KEY, next ? 'on' : 'off'); } catch { /* private mode */ } window.dispatchEvent(new Event(CHANGE)); };
const subscribe = (f: () => void) => { window.addEventListener(CHANGE, f); return () => window.removeEventListener(CHANGE, f); };
export const useSoundOn = () => useSyncExternalStore(subscribe, soundOn, () => true);

function audio() {
  // Browsers allow audio only after a tap or key press, so stay silent until there has been one.
  if (!soundOn() || !(navigator.userActivation?.hasBeenActive ?? true)) return null;
  ctx ??= new AudioContext();
  if (!out) { out = ctx.createGain(); out.gain.value = 0.16; const c = ctx.createDynamicsCompressor(); out.connect(c); c.connect(ctx.destination); }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function note(freq: number, at: number, len: number, { type = 'triangle', gain = 1, to }: { type?: OscillatorType; gain?: number; to?: number } = {}) {
  const c = audio(); if (!c || !out) return;
  const t = c.currentTime + at; const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.02);
}
const chime = (freq: number, at: number, gain = 0.6) => { note(freq, at, 0.5, { type: 'sine', gain }); note(freq * 2.76, at, 0.22, { type: 'sine', gain: gain * 0.35 }); };

export const sound = {
  tap: () => { note(190, 0, 0.09, { gain: 0.9, to: 85 }); note(1500, 0, 0.03, { type: 'square', gain: 0.12 }); },
  tick: () => note(1150, 0, 0.035, { type: 'square', gain: 0.2 }),
  /** Coins; `step` climbs a scale with each poke. */
  coin: (step = 0) => { const f = 880 * 2 ** ([0, 2, 4, 7, 9, 12][step % 6]! / 12); chime(f, 0); chime(f * 1.5, 0.07); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => chime(f, i * 0.08, 0.7)),
  bigWin: () => {
    [262, 330, 392, 523].forEach((f, i) => { note(f, i * 0.13, 0.3, { type: 'sawtooth', gain: 0.32 }); note(f * 2, i * 0.13, 0.3, { gain: 0.5 }); });
    [523, 659, 784].forEach((f) => note(f, 0.56, 1.5, { type: 'sawtooth', gain: 0.22 }));
    for (let i = 0; i < 26; i++) chime(1200 + Math.random() * 1700, 0.6 + i * 0.085, 0.28);
  },
  laser: () => { note(1900, 0, 0.5, { type: 'sawtooth', gain: 0.45, to: 110 }); note(2500, 0.07, 0.5, { type: 'square', gain: 0.16, to: 140 }); },
  door: () => { note(70, 0, 0.5, { gain: 1.4, to: 42 }); note(310, 0.02, 0.12, { type: 'square', gain: 0.2, to: 120 }); },
};
