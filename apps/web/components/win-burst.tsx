'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { HistoryRound } from '@/lib/games';
import { fmt } from '@/lib/wallet';
import { sound } from '@/lib/sound';
import { CoinFx, reducedMotion } from './coin-fx';
import { Art } from './game-art';

const EVENT = 'raika:win';
/** Fires the win effect in the current game stage. Call it for a net profit only, with the round's id if there is one. */
export const celebrateWin = (roundId?: string) => window.dispatchEvent(new CustomEvent(EVENT, { detail: roundId }));

export function useWin(onWin: (roundId?: string) => void) {
  const fn = useRef(onWin);
  useEffect(() => { fn.current = onWin; });
  useEffect(() => {
    const h = (e: Event) => fn.current((e as CustomEvent<string | undefined>).detail);
    window.addEventListener(EVENT, h);
    return () => window.removeEventListener(EVENT, h);
  }, []);
}

/** Coins and confetti that shoot up from the foot of a game stage. Fills its positioned parent. */
export function WinBurst() {
  const ref = useRef<HTMLCanvasElement>(null);
  const fx = useRef<CoinFx | null>(null);
  useEffect(() => { const f = new CoinFx(ref.current!); fx.current = f; return () => f.destroy(); }, []);
  useWin(() => { sound.win(); if (!reducedMotion()) fx.current?.fountain(); });
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 z-20 size-full" aria-hidden />;
}

const TIERS = [
  { from: 100, title: 'Insane win', ms: 6500, coins: 320 },
  { from: 25, title: 'Huge win', ms: 5000, coins: 200 },
  { from: 10, title: 'Big win', ms: 4000, coins: 120 },
] as const;

/** Full-screen moment for a round that paid 10 times its stake or more. It never blocks the controls. */
export function BigWin({ game }: { game: string }) {
  const [win, setWin] = useState<{ round: HistoryRound; tier: (typeof TIERS)[number] } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const amount = useRef<HTMLSpanElement>(null);
  const latest = useRef<string | undefined>(undefined);

  useWin((id) => {
    latest.current = id;
    setWin(null);
    if (!id) return;
    // The settled round from the server decides, so no game has to report its own size of win.
    api<HistoryRound[]>(`/v1/games/history?game=${game}`).then((rows) => {
      const round = rows.find((r) => r.id === id);
      const tier = TIERS.find((t) => (round?.multiplier ?? 0) >= t.from);
      if (round && tier && latest.current === id && BigInt(round.payout) > BigInt(round.stake)) setWin({ round, tier });
    }).catch(() => undefined);
  });

  useEffect(() => {
    if (!win) return;
    const { round, tier } = win; const calm = reducedMotion();
    const bye = setTimeout(() => setWin(null), tier.ms);
    const fx = new CoinFx(canvas.current!);
    sound.bigWin();
    if (!calm) fx.rain(tier.coins);
    const total = BigInt(round.payout); const t0 = performance.now(); let raf = 0;
    const count = (t: number) => {
      const k = calm ? 1 : Math.min(1, Math.max(0, (t - t0) / (tier.ms * 0.4)));
      if (amount.current) amount.current.textContent = fmt(k === 1 ? total : (total * BigInt(Math.round((1 - (1 - k) ** 3) * 1000))) / 1000n, round.decimals);
      if (k < 1) raf = requestAnimationFrame(count);
    };
    raf = requestAnimationFrame(count);
    return () => { clearTimeout(bye); cancelAnimationFrame(raf); fx.destroy(); };
  }, [win]);

  if (!win) return null;
  const { round, tier } = win;
  return (
    <div role="status" className="pointer-events-none fixed inset-0 z-50 grid animate-fade place-items-center overflow-hidden bg-[radial-gradient(circle_at_50%_45%,rgb(74_24_190/0.88),rgb(9_11_32/0.94)_70%)]">
      <span className="absolute left-1/2 top-[42%] size-[220vmax] -translate-x-1/2 -translate-y-1/2" aria-hidden><span className="sunburst block size-full animate-[spin_24s_linear_infinite] text-accent/35" /></span>
      <div className="relative flex flex-col items-center px-4 text-center">
        <Art name="boss" eager className="-mb-[6vmin] size-[min(56vmin,520px)] animate-slam drop-shadow-[0_30px_40px_rgb(0_0_0/0.5)]" />
        <span className="text-chunk animate-slam font-display text-[clamp(44px,11vw,150px)] font-black uppercase leading-[0.85] tracking-[-0.06em] text-[#ffd23f] [--chunk:#a12b00] [animation-delay:0.12s]">{tier.title}</span>
        <span className="mt-6 animate-slam rounded-full bg-canvas/90 px-7 py-3 font-display text-[clamp(20px,3.6vw,44px)] font-black tracking-[-0.04em] tabular text-white shadow-[inset_0_0_0_3px_var(--color-accent)] [animation-delay:0.25s]">
          <span ref={amount}>0</span> <span className="text-[0.6em] text-ink-2">{round.displayCode}</span> <span className="text-accent">{(round.multiplier ?? 0).toFixed(2)}×</span>
        </span>
      </div>
      <canvas ref={canvas} className="absolute inset-0 size-full" aria-hidden />
    </div>
  );
}
