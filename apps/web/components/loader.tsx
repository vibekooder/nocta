'use client';

import { RaikaMark, cn } from '@nocta/ui';
import { useEffect, useState } from 'react';
import { reducedMotion } from './coin-fx';
import { useSession } from './session-provider';

/** The Raika cat hopping in place while colour rises through it like liquid. */
export function CatLoader({ className, loop }: { className?: string; loop?: boolean }) {
  return (
    <span className={cn('@container relative block size-32', className)} aria-hidden>
      <span className="absolute inset-x-[12%] -bottom-[9%] h-[11%] animate-hop-shadow rounded-full bg-black/60 blur-[5px]" />
      <span className="absolute inset-0 origin-bottom animate-hop">
        <RaikaMark className="absolute inset-0 size-full brightness-[0.28] saturate-[0.35]" />
        <RaikaMark className={cn('liquid absolute inset-0 size-full', loop && 'liquid-loop')} />
      </span>
    </span>
  );
}

const FIRST_MS = 1250;
const AGAIN_MS = 550;

/** Opening screen on a full page load. It leaves through a round window once the page knows who is visiting. */
export function Preloader() {
  const { loading } = useSession();
  const [stage, setStage] = useState<'on' | 'leaving' | 'gone'>('on');
  useEffect(() => {
    if (stage === 'gone') return;
    if (stage === 'leaving') { const t = setTimeout(() => setStage('gone'), reducedMotion() ? 0 : 700); return () => clearTimeout(t); }
    let least = FIRST_MS;
    try { if (sessionStorage.getItem('raika:loaded')) least = AGAIN_MS; } catch { /* private mode */ }
    // A slow connection never holds the page back for longer than this.
    const until = loading ? 4000 : reducedMotion() ? 0 : least;
    const t = setTimeout(() => { try { sessionStorage.setItem('raika:loaded', '1'); } catch { /* private mode */ } setStage('leaving'); }, Math.max(0, until - performance.now()));
    return () => clearTimeout(t);
  }, [stage, loading]);
  if (stage === 'gone') return null;
  return (
    <div className={cn('preloader pointer-events-none fixed inset-0 z-[90] grid place-items-center overflow-hidden bg-canvas', stage === 'leaving' && 'preloader-out')} aria-hidden>
      <span className="absolute left-1/2 top-1/2 size-[120vmax] -translate-x-1/2 -translate-y-1/2 bg-[radial-gradient(circle,#3a1f9a,transparent_58%)]" />
      <span className="absolute left-1/2 top-1/2 size-[150vmax] -translate-x-1/2 -translate-y-1/2"><span className="sunburst block size-full animate-[spin_30s_linear_infinite] text-white/5" /></span>
      <span className="preloader-mark relative flex flex-col items-center">
        <CatLoader className="size-36 md:size-44" />
        <span className="mt-9 font-display text-3xl font-black tracking-[-0.06em] md:text-4xl">raika<span className="text-accent">.wtf</span></span>
      </span>
    </div>
  );
}

/** Shown in place of a page that is still on its way. */
export function PageLoader() {
  return <div role="status" aria-label="Loading" className="grid min-h-[60vh] animate-late place-items-center"><CatLoader loop className="size-24" /></div>;
}
