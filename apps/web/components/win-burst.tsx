'use client';

import { useEffect, useRef } from 'react';

const EVENT = 'raika:win';
/** Fires the win effect in the current game stage. Call it for a net profit only. */
export const celebrateWin = () => window.dispatchEvent(new Event(EVENT));

const COLORS = ['#ff8a1f', '#ffd23f', '#2fe3a2', '#ffffff', '#8b5cff'];

/** Coins and confetti that shoot up from the foot of a game stage. Fills its positioned parent. */
export function WinBurst() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!; const ctx = canvas.getContext('2d');
    if (!ctx || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const coins = ['heads', 'tails'].map((n) => { const i = new Image(); i.src = `/art/${n}.webp`; return i; });
    type Bit = { x: number; y: number; vx: number; vy: number; r: number; spin: number; vs: number; coin: number; color: string };
    let bits: Bit[] = []; let raf = 0; let last = 0;
    const frame = (t: number) => {
      const dt = Math.min(0.04, (t - last) / 1000); last = t;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      ctx.clearRect(0, 0, w, h);
      bits = bits.filter((b) => b.y < h + 60);
      for (const b of bits) {
        b.vy += 1500 * dt; b.vx *= 1 - 0.7 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.spin += b.vs * dt;
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.spin * 0.35); ctx.scale(Math.cos(b.spin), 1);
        const img = coins[b.coin];
        if (img?.complete && img.naturalWidth) ctx.drawImage(img, -b.r, -b.r, b.r * 2, b.r * 2);
        else { ctx.fillStyle = b.color; ctx.fillRect(-b.r / 2, -b.r / 4, b.r, b.r / 2); }
        ctx.restore();
      }
      if (bits.length) raf = requestAnimationFrame(frame); else { raf = 0; ctx.clearRect(0, 0, w, h); }
    };
    const burst = () => {
      const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(2, window.devicePixelRatio);
      canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const up = Math.sqrt(2 * 1500 * h);
      for (let i = 0; i < 64; i++) {
        const left = i % 2 === 0; const coin = i % 5 === 0 ? (i / 5) % 4 >> 1 : -1;
        bits.push({
          x: left ? w * 0.08 : w * 0.92, y: h + 20, vx: (left ? 1 : -1) * w * (0.15 + Math.random() * 0.75), vy: -up * (0.55 + Math.random() * 0.45),
          r: coin >= 0 ? 17 + Math.random() * 13 : 9 + Math.random() * 7, spin: Math.random() * 6, vs: 4 + Math.random() * 9, coin, color: COLORS[i % COLORS.length]!,
        });
      }
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    };
    window.addEventListener(EVENT, burst);
    return () => { window.removeEventListener(EVENT, burst); cancelAnimationFrame(raf); };
  }, []);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 z-20 size-full" aria-hidden />;
}
