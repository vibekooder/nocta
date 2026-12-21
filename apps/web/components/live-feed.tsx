'use client';

import { cn } from '@nocta/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { fmt } from '@/lib/wallet';
import { GameThumb } from './game-art';

export interface FeedRow {
  id: string; game: string; gameName: string; player: string; currency: string; decimals: number;
  stake: string; payout: string; multiplier: number; settledAt: string;
}

/** Polls the public feed of settled bets. Every row is a real round from the ledger-backed game engine. */
export function useFeed(kind: 'all' | 'big', every = 5000) {
  const [rows, setRows] = useState<FeedRow[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => api<FeedRow[]>(`/v1/games/feed${kind === 'big' ? '?kind=big' : ''}`).then((r) => alive && setRows(r)).catch(() => alive && setRows((x) => x ?? []));
    void load();
    const t = setInterval(load, every);
    return () => { alive = false; clearInterval(t); };
  }, [kind, every]);
  return rows;
}

/** Horizontal ticker of recent wins at the top of the home page. */
export function WinsTicker() {
  const rows = useFeed('all', 8000);
  const wins = (rows ?? []).filter((r) => BigInt(r.payout) > BigInt(r.stake));
  if (wins.length === 0) return null;
  const loop = [...wins, ...wins];
  return (
    <section className="relative -my-2 overflow-hidden" aria-label="Recent wins">
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-canvas to-transparent" />
      <div className="flex w-max animate-marquee gap-2.5 hover:[animation-play-state:paused]">
        {loop.map((r, i) => (
          <Link key={`${r.id}-${i}`} href={`/casino/${r.game}`} aria-hidden={i >= wins.length || undefined} tabIndex={i >= wins.length ? -1 : undefined}
            className="flex items-center gap-3 rounded-input bg-raised py-2 pl-2 pr-4 hover:bg-overlay">
            <GameThumb slug={r.game} className="size-11" />
            <span className="leading-tight">
              <span className="block text-xs text-ink-3">{r.player}</span>
              <span className="mt-0.5 block text-sm font-bold text-positive tabular">+{fmt(BigInt(r.payout) - BigInt(r.stake), r.decimals)} <span className="font-medium text-ink-3">{r.currency}</span></span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

/** Live bets table with All / Big wins tabs. */
export function LiveBets() {
  const [kind, setKind] = useState<'all' | 'big'>('all');
  const rows = useFeed(kind);
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 font-display text-xl font-extrabold tracking-[-0.03em] md:text-2xl">
          <span className="relative flex size-2.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-positive opacity-60" /><span className="relative inline-flex size-2.5 rounded-full bg-positive" /></span>
          Live bets
        </h2>
        <div className="flex rounded-input bg-raised p-1 text-sm font-semibold" role="tablist">
          {(['all', 'big'] as const).map((k) => (
            <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)}
              className={cn('rounded-[9px] px-3.5 py-1.5 transition-colors', kind === k ? 'bg-hover text-ink' : 'text-ink-2 hover:text-ink')}>
              {k === 'all' ? 'All bets' : 'Big wins'}
            </button>
          ))}
        </div>
      </div>
      <div className="overflow-hidden rounded-card bg-raised p-2">
        {rows === null ? <div className="h-48 animate-pulse" /> : rows.length === 0 ? (
          <p className="p-6 text-sm text-ink-2">No bets yet. The first sandbox round played anywhere on Raika shows up here.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-xs text-ink-3">
                <tr><th className="px-4 py-3 font-semibold">Game</th><th className="font-semibold">Player</th><th className="font-semibold">Bet</th><th className="font-semibold">Multiplier</th><th className="pr-4 text-right font-semibold">Profit</th></tr>
              </thead>
              <tbody>
                {rows.slice(0, 12).map((r) => {
                  const net = BigInt(r.payout) - BigInt(r.stake);
                  const won = net > 0n;
                  return (
                    <tr key={r.id} className="animate-pop odd:bg-canvas/45 [&>td:first-child]:rounded-l-[10px] [&>td:last-child]:rounded-r-[10px]">
                      <td className="px-4 py-2.5">
                        <Link href={`/casino/${r.game}`} className="flex items-center gap-3 font-semibold hover:text-accent">
                          <GameThumb slug={r.game} className="size-8" />
                          {r.gameName}
                        </Link>
                      </td>
                      <td className="text-ink-2">{r.player}</td>
                      <td className="tabular">{fmt(r.stake, r.decimals)} <span className="text-ink-3">{r.currency}</span></td>
                      <td className={cn('tabular', won ? 'text-ink' : 'text-ink-3')}>{r.multiplier.toFixed(2)}×</td>
                      <td className={cn('pr-4 text-right font-semibold tabular', won ? 'text-positive' : 'text-ink-3')}>
                        {won ? '+' : ''}{fmt(net, r.decimals)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
