'use client';

import { crashMultiplierAt } from '@nocta/fair';
import { cn } from '@nocta/ui';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { Art, themeBackground } from './game-art';

interface Live { serverTime: number; round: { status: 'betting' | 'running' | 'crashed'; bettingEndsAt: string; startedAt: string | null; crashPoint: number | null } | null }

/** Lobby feature tile showing the shared Crash round as it happens. */
export function CrashLive({ className }: { className?: string }) {
  const [st, setSt] = useState<Live | null>(null);
  const [now, setNow] = useState(0);
  const offset = useRef(0);

  useEffect(() => {
    let alive = true;
    const load = () => {
      if (document.hidden) return;
      api<Live>('/v1/games/crash/state').then((s) => { if (alive) { offset.current = s.serverTime - Date.now(); setSt(s); } }).catch(() => undefined);
    };
    load();
    const poll = setInterval(load, 1500);
    const tick = setInterval(() => setNow(Date.now() + offset.current), 90);
    return () => { alive = false; clearInterval(poll); clearInterval(tick); };
  }, []);

  const r = st?.round;
  const wait = r?.status === 'betting' ? Math.max(0, (Date.parse(r.bettingEndsAt) - now) / 1000) : 0;
  const mult = r?.status === 'running' && r.startedAt ? crashMultiplierAt(now - Date.parse(r.startedAt)) : r?.status === 'crashed' ? r.crashPoint ?? 1 : 1;

  return (
    <Link href="/casino/crash" style={{ background: themeBackground('crash') }}
      className={cn('group relative isolate block overflow-hidden rounded-card shadow-[inset_0_1px_0_rgb(255_255_255/0.35),0_14px_30px_-18px_rgb(0_0_0/0.9)]', className)}>
      <span className="sunburst absolute left-[62%] top-[42%] -z-10 size-[170%] -translate-x-1/2 -translate-y-1/2 text-white/10" aria-hidden />
      <span className="absolute -top-[6%] right-0 aspect-square h-[96%] lg:-right-[8%] lg:-top-[4%] lg:h-auto lg:w-[92%]" aria-hidden>
        <svg viewBox="0 0 100 100" className="absolute inset-0 size-full overflow-visible">
          <path d="M-70 122 C-20 121 8 106 24 76" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" opacity="0.9" />
        </svg>
        <Art name="crash" eager className="absolute inset-0 size-full drop-shadow-[0_24px_24px_rgb(0_0_0/0.35)] transition-transform duration-500 ease-[var(--ease-out-soft)] group-hover:-translate-y-3 group-hover:translate-x-3" />
      </span>
      <span className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/60 to-transparent" aria-hidden />
      <span className="absolute left-4 top-4 flex items-center gap-2 rounded-full bg-black/40 px-3 py-1.5 text-xs font-bold text-white md:left-5 md:top-5">
        <span className="size-2 animate-pulse rounded-full bg-positive" aria-hidden />Live room
      </span>
      <span className="absolute inset-x-4 bottom-4 text-white md:inset-x-5 md:bottom-5">
        <span className="block font-display text-[clamp(38px,5vw,68px)] font-black leading-none tracking-[-0.05em] tabular [text-shadow:0_3px_0_rgb(0_0_0/0.3)]">
          {r?.status === 'betting' ? `${wait.toFixed(1)}s` : `${mult.toFixed(2)}×`}
        </span>
        <span className="mt-2 flex items-center justify-between gap-3">
          <span className="font-display text-xl font-black uppercase leading-none tracking-[-0.03em]">Crash</span>
          <span className="text-sm font-medium text-white/85">{!r ? 'One shared round' : r.status === 'betting' ? 'Taking bets' : r.status === 'running' ? 'Climbing now' : 'Crashed'}</span>
        </span>
      </span>
    </Link>
  );
}
