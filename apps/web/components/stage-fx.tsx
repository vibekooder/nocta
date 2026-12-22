'use client';

import { cn } from '@nocta/ui';
import { useEffect, useState } from 'react';
import { GAME_THEME } from './game-art';
import { useWin } from './win-burst';

/** Casino sign lamps around the positioned parent: every other lamp lights in turn, faster after a win. */
export function Bulbs({ radius = 20, fast, className }: { radius?: number; fast?: boolean; className?: string }) {
  const lamp = { x: 8, y: 8, rx: radius, fill: 'none', strokeWidth: 6, strokeLinecap: 'round' as const, style: { width: 'calc(100% - 16px)', height: 'calc(100% - 16px)' } };
  return (
    <svg className={cn('pointer-events-none absolute inset-0 size-full', className)} aria-hidden>
      <rect {...lamp} stroke="#000" strokeOpacity="0.35" strokeWidth={9} strokeDasharray="0 24" />
      <rect {...lamp} stroke="#ffd98a" strokeOpacity="0.28" strokeDasharray="0 24" />
      {[0, 24].map((off) => (
        <g key={off} className={cn('animate-lamp', fast && '[animation-duration:0.4s]')} style={off ? { animationDelay: fast ? '-0.2s' : '-0.6s' } : undefined}>
          <rect {...lamp} stroke="#ff8a1f" strokeOpacity="0.35" strokeWidth={13} strokeDasharray="0 48" strokeDashoffset={off} />
          <rect {...lamp} stroke="#fff1c9" strokeDasharray="0 48" strokeDashoffset={off} />
        </g>
      ))}
    </svg>
  );
}

/** What every game stands on: its own colours, two sweeping lights, a neon floor and the lamp frame. */
export function StageScene({ game }: { game: string }) {
  const t = GAME_THEME[game]!;
  const [hot, setHot] = useState(0);
  useWin(() => setHot((n) => n + 1));
  useEffect(() => { if (!hot) return; const id = setTimeout(() => setHot(0), 2600); return () => clearTimeout(id); }, [hot]);
  return (
    <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden
      style={{ background: `radial-gradient(95% 75% at 50% 0%, color-mix(in oklab, ${t.to} 88%, transparent), transparent 78%), radial-gradient(70% 45% at 50% 108%, color-mix(in oklab, ${t.from} 55%, transparent), transparent 75%), #0a0c24` }}>
      {[-1, 1].map((s) => (
        <span key={s} className="absolute -top-[12%] h-[130%] w-[46%] origin-top animate-sway mix-blend-screen" style={{ left: s < 0 ? '4%' : '50%', animationDelay: s < 0 ? '0s' : '-4.5s', maskImage: 'linear-gradient(#000, transparent 88%)', background: `conic-gradient(from 160deg at 50% 0, transparent, color-mix(in oklab, ${t.from} 70%, transparent) 14deg 26deg, transparent 40deg)` }} />
      ))}
      <span className="absolute inset-x-[-40%] bottom-0 h-[38%] [mask-image:linear-gradient(transparent,#000_75%)] [perspective:300px]">
        <span className="absolute inset-0 origin-bottom overflow-hidden opacity-35 [transform:rotateX(62deg)_scale(1.6)]">
          <span className="absolute inset-x-0 -top-12 bottom-0 animate-floor" style={{ backgroundImage: `linear-gradient(${t.from} 2px, transparent 2px), linear-gradient(90deg, ${t.from} 2px, transparent 2px)`, backgroundSize: '48px 48px' }} />
        </span>
      </span>
      {hot > 0 && <span key={hot} className="absolute inset-0 animate-flash bg-white" />}
      <Bulbs fast={hot > 0} />
    </div>
  );
}
