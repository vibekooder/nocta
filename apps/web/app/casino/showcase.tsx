'use client';

import { Button, buttonClasses, cn } from '@nocta/ui';
import { Dices, Play } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { CoinFx, reducedMotion } from '@/components/coin-fx';
import { Art, GameThumb, themeBackground, type ArtName } from '@/components/game-art';
import { Bulbs } from '@/components/stage-fx';
import { sound } from '@/lib/sound';
import { GAMES } from '@/lib/nav';

const at = (i: number) => GAMES[(i + GAMES.length) % GAMES.length]!;

/** Lobby billboard. It walks through every game, and "Surprise me" spins it like a reel to a random one. */
export function Showcase() {
  const [i, setI] = useState(0);
  const [prev, setPrev] = useState(0);
  const [mode, setMode] = useState<'idle' | 'spinning' | 'picked'>('idle');
  const [held, setHeld] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const fx = useRef<CoinFx | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const game = at(i);

  useEffect(() => { const f = new CoinFx(canvas.current!); fx.current = f; return () => { f.destroy(); clearTimeout(timer.current); }; }, []);
  const go = (n: number) => { setPrev(i); setI((n + GAMES.length) % GAMES.length); };
  useEffect(() => {
    if (mode !== 'idle' || held || reducedMotion()) return;
    const t = setTimeout(() => { if (!document.hidden) go(i + 1); }, 5000);
    return () => clearTimeout(t);
  });

  const surprise = async () => {
    let target = Math.floor(Math.random() * (GAMES.length - 1)); if (target >= i) target++;
    if (reducedMotion()) { go(target); setMode('picked'); return; }
    setMode('spinning');
    const steps = 26; const path = Array.from({ length: steps }, (_, k) => (((target - steps + 1 + k) % GAMES.length) + GAMES.length) % GAMES.length);
    // Load what will fly past, but never wait long for it.
    await Promise.race([Promise.allSettled([...new Set(path)].map((n) => { const m = new Image(); m.src = `/art/${GAMES[n]!.slug}.webp`; return m.decode(); })), new Promise((r) => setTimeout(r, 900))]);
    let last = i;
    const step = (k: number) => {
      setPrev(last); setI(path[k]!); last = path[k]!;
      if (k === steps - 1) { setMode('picked'); fx.current?.fountain(80); sound.win(); return; }
      sound.tick();
      timer.current = setTimeout(() => step(k + 1), 55 + 420 * (k / steps) ** 4);
    };
    step(0);
  };

  return (
    <section aria-label="Featured games" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}
      className="relative isolate flex min-h-[380px] flex-col justify-end overflow-clip rounded-modal p-6 text-white md:min-h-[400px] md:justify-center md:p-12" style={{ background: themeBackground(at(prev).slug) }}>
      <span key={`bg${i}`} className="absolute inset-0 -z-20 animate-fade" style={{ background: themeBackground(game.slug) }} aria-hidden />
      <span className="absolute left-1/2 top-[34%] -z-20 size-[900px] -translate-x-1/2 -translate-y-1/2 md:left-[70%] md:top-1/2 md:size-[1300px]" aria-hidden><span className="sunburst block size-full animate-rays text-white/14" /></span>
      <span key={`art${i}`} aria-hidden className={cn('absolute left-1/2 top-[30%] -z-10 size-[270px] -translate-x-1/2 -translate-y-1/2 md:left-[70%] md:top-1/2 md:size-[460px]', mode === 'spinning' ? 'animate-reel' : 'animate-slam')}>
        <Art name={game.slug as ArtName} eager className="size-full animate-float drop-shadow-[0_30px_30px_rgb(0_0_0/0.45)]" />
      </span>
      <span className="absolute inset-0 -z-10 bg-gradient-to-t from-black/70 via-black/10 to-transparent md:bg-gradient-to-r md:from-black/55" aria-hidden />
      <div className="relative z-10 md:max-w-[52%]" aria-live={mode === 'idle' ? 'off' : 'polite'} aria-busy={mode === 'spinning'}>
        <h2 className="text-chunk font-display text-[clamp(34px,5.4vw,76px)] font-black uppercase leading-[0.9] tracking-[-0.06em]">{game.name}</h2>
        <p className="mt-4 line-clamp-2 min-h-10 max-w-md text-sm leading-relaxed text-white/90 md:text-base">{mode === 'spinning' ? 'Picking a game for you' : game.blurb}</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href={`/casino/${game.slug}`} className={buttonClasses({ size: 'lg', className: mode === 'spinning' ? 'pointer-events-none opacity-60' : '' })}><Play size={18} fill="currentColor" />Play</Link>
          <Button variant="secondary" size="lg" onClick={surprise} disabled={mode === 'spinning'}><Dices size={18} />{mode === 'picked' ? 'Another one' : 'Surprise me'}</Button>
        </div>
      </div>
      <div className="absolute bottom-7 right-8 z-10 hidden gap-2 lg:flex">
        {[1, 2, 3, 4].map((k) => { const g = at(i + k); return (
          <button key={k} type="button" onClick={() => { setMode('idle'); go(i + k); }} disabled={mode === 'spinning'} aria-label={`Show ${g.name}`} className="rounded-[14px] p-0.5 opacity-80 transition hover:-translate-y-1 hover:opacity-100"><GameThumb slug={g.slug} className="size-13 rounded-input shadow-lg" /></button>
        ); })}
      </div>
      <Bulbs radius={18} fast={mode === 'spinning'} />
      <canvas ref={canvas} className="pointer-events-none absolute inset-0 size-full" aria-hidden />
    </section>
  );
}
