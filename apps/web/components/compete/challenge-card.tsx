import type { ChallengeView } from '@nocta/contracts';
import { cn } from '@nocta/ui';
import Link from 'next/link';
import { Art, themeBackground, type ArtName } from '@/components/game-art';
import { usd } from '@/lib/compete';

export function ChallengeCard({ challenge: c }: { challenge: ChallengeView }) {
  const open = c.status === 'open';
  return (
    <Link href={`/casino/${c.game}`} className={cn('group flex overflow-hidden rounded-card bg-raised transition-colors hover:bg-overlay', !open && 'opacity-70')}>
      <span className="relative isolate w-[104px] shrink-0 overflow-hidden" style={{ background: themeBackground(c.game) }}>
        <span className="sunburst absolute left-1/2 top-1/2 -z-10 size-[260px] -translate-x-1/2 -translate-y-1/2 text-white/12" aria-hidden />
        <Art name={c.game as ArtName} className="absolute left-1/2 top-1/2 size-[116px] max-w-none -translate-x-1/2 -translate-y-1/2 transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-center px-4 py-3.5">
        <span className="font-display text-lg font-black leading-none tracking-[-0.04em]">{c.minMultiplier.toLocaleString('en-US')}×</span>
        <span className="mt-1 truncate text-sm font-semibold">{c.gameName}</span>
        <span className="mt-0.5 text-xs text-ink-2">Bet {usd(c.minStakeUsd)} or more</span>
        {!open && <span className="mt-1 text-xs text-positive">{c.winner ? `Won by ${c.winner}${c.multiplier ? ` with ${c.multiplier.toLocaleString('en-US')}×` : ''}` : 'Ended'}</span>}
      </span>
      <span className="flex flex-col items-end justify-center pr-4">
        <span className={cn('font-display text-xl font-black tracking-[-0.04em]', open ? 'text-gold' : 'text-ink-3 line-through')}>{usd(c.prizeUsd)}</span>
      </span>
    </Link>
  );
}
