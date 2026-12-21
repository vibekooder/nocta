'use client';

import { cn } from '@nocta/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { fmt } from '@/lib/wallet';
import { GAME_THEME } from './game-art';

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
    <div className="relative overflow-hidden rounded-card border border-white/5 bg-raised/60" aria-label="Recent big wins">
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-canvas to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-canvas to-transparent" />
      <div className="flex w-max animate-marquee gap-2 p-2 hover:[animation-play-state:paused]">
        {loop.map((r, i) => {
          const t = GAME_THEME[r.game];
          return (
            <Link key={`${r.id}-${i}`} href={`/casino/${r.game}`} className="flex items-center gap-2.5 rounded-input bg-overlay/70 py-1.5 pl-1.5 pr-3 hover:bg-hover">
              <span className="size-8 rounded-[8px]" style={{ background: t ? `linear-gradient(135deg, ${t.from}, ${t.to})` : undefined }} aria-hidden />
              <span className="leading-tight">
                <span className="block text-[11px] text-ink-3">{r.player} · {r.gameName}</span>
                <span className="block font-mono text-xs font-semibold text-accent tabular">+{fmt(r.payout, r.decimals)} {r.currency}</span>
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/** Live bets table with All / Big wins tabs. */
export function LiveBets() {
  const [kind, setKind] = useState<'all' | 'big'>('all');
  const rows = useFeed(kind);
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 font-display text-xl font-bold uppercase tracking-tight">
          <span className="relative flex size-2.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-positive opacity-60" /><span className="relative inline-flex size-2.5 rounded-full bg-positive" /></span>
          Live bets
        </h2>
        <div className="flex rounded-input border border-subtle bg-overlay p-1 text-xs font-semibold" role="tablist">
          {(['all', 'big'] as const).map((k) => (
            <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)}
              className={cn('rounded-[7px] px-3 py-1.5 transition-colors', kind === k ? 'bg-accent text-accent-ink' : 'text-ink-2 hover:text-ink')}>
              {k === 'all' ? 'All bets' : 'Big wins'}
            </button>
          ))}
        </div>
      </div>
      <div className="overflow-hidden rounded-card border border-subtle bg-raised/80">
        {rows === null ? <div className="h-48 animate-pulse" /> : rows.length === 0 ? (
          <p className="p-6 text-sm text-ink-2">No bets yet. The first sandbox round played anywhere on Raika shows up here.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-[11px] uppercase tracking-wider text-ink-3">
                <tr><th className="px-4 py-3 font-semibold">Game</th><th className="font-semibold">Player</th><th className="font-semibold">Bet</th><th className="font-semibold">Multiplier</th><th className="pr-4 text-right font-semibold">Payout</th></tr>
              </thead>
              <tbody>
                {rows.slice(0, 12).map((r) => {
                  const t = GAME_THEME[r.game];
                  const won = BigInt(r.payout) > 0n;
                  return (
                    <tr key={r.id} className="border-t border-white/5 animate-pop">
                      <td className="px-4 py-2.5">
                        <Link href={`/casino/${r.game}`} className="flex items-center gap-2.5 hover:text-accent">
                          <span className="size-6 rounded-[6px]" style={{ background: t ? `linear-gradient(135deg, ${t.from}, ${t.to})` : undefined }} aria-hidden />
                          {r.gameName}
                        </Link>
                      </td>
                      <td className="text-ink-2">{r.player}</td>
                      <td className="font-mono tabular">{fmt(r.stake, r.decimals)} <span className="text-ink-3">{r.currency}</span></td>
                      <td className={cn('font-mono tabular', won ? 'text-ink' : 'text-ink-3')}>{r.multiplier.toFixed(2)}×</td>
                      <td className={cn('pr-4 text-right font-mono font-semibold tabular', won ? 'text-accent' : 'text-ink-3')}>
                        {won ? '+' : ''}{fmt(won ? r.payout : `-${r.stake}`, r.decimals)}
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
