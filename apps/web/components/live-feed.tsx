'use client';

import type { FeedRow } from '@nocta/contracts';
import { cn } from '@nocta/ui';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { fmt } from '@/lib/wallet';
import { GameThumb } from './game-art';
import { CatIcon, CatNotice, SHOW_ONLINE_FROM, useLive } from './live-provider';

/** Recent wins of 2x or more by players, from the public feed. Demo bots are never in here. */
function useBigWins(every = 15_000) {
  const [rows, setRows] = useState<FeedRow[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => {
      if (document.hidden) return;
      api<FeedRow[]>('/v1/games/feed?kind=big').then((r) => alive && setRows(r)).catch(() => alive && setRows((x) => x ?? []));
    };
    load();
    const t = setInterval(load, every);
    return () => { alive = false; clearInterval(t); };
  }, [every]);
  return rows;
}

function ago(iso: string, now: number) {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 5) return 'now';
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  return s < 86_400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86_400)}d`;
}

/** Moving strip of recent wins by players: the game's poster with the player and the profit under it. */
export function WinsTicker() {
  const wins = useBigWins() ?? [];
  if (wins.length === 0) return null;
  // Enough copies to fill a wide screen, twice, so the loop has no gap.
  const half = Array.from({ length: Math.ceil(16 / wins.length) }, () => wins).flat();
  return (
    <section aria-label="Live wins">
      <h2 className="mb-3 flex items-center gap-2.5 font-display text-lg font-extrabold tracking-[-0.03em] md:text-xl">
        <span className="relative flex size-2.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-positive opacity-60" /><span className="relative inline-flex size-2.5 rounded-full bg-positive" /></span>
        Live wins
      </h2>
      <div className="-mx-4 overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_28px,#000_calc(100%-28px),transparent)] md:mx-0">
        <div className="flex w-max animate-marquee hover:[animation-play-state:paused]">
          {[...half, ...half].map((r, i) => (
            <Link key={`${r.id}-${i}`} href={`/casino/${r.game}`} aria-hidden={i >= wins.length || undefined} tabIndex={i >= wins.length ? -1 : undefined} className="group mr-2.5 w-[84px] shrink-0 text-center md:mr-3 md:w-24">
              <GameThumb slug={r.game} className="aspect-[4/5] w-full rounded-input! transition-transform duration-200 group-hover:-translate-y-1" />
              <span className="mt-2 block truncate text-[11px] font-medium text-ink-3">{r.player} · {r.multiplier.toFixed(2)}×</span>
              <span className="block truncate text-[13px] font-bold text-positive tabular">+{fmt(BigInt(r.payout) - BigInt(r.stake), r.decimals)} <span className="text-[10px] font-medium text-ink-3">{r.currency}</span></span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Counts from the previous value to the next one. */
function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / 900);
      from.current = a + (value - a) * (1 - (1 - p) ** 3);
      setShown(from.current);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{format(shown)}</>;
}

const whole = (n: number) => Math.round(n).toLocaleString('en-US');
const usd = (n: number) => `$${whole(n)}`;

/** All-time totals of the site, straight from settled rounds. */
export function LiveTotals() {
  const { totals } = useLive();
  const tiles = [
    { label: 'Bets settled', value: totals?.rounds, format: whole },
    { label: 'Wagered, demo funds', value: totals?.wageredUsd, format: usd },
    { label: 'Paid out, demo funds', value: totals?.paidUsd, format: usd },
    { label: 'Biggest multiplier', value: totals?.topMultiplier, format: (n: number) => `${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}×` },
    { label: 'Crash rounds run', value: totals?.crashRounds, format: whole },
  ];
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-card bg-canvas sm:grid-cols-3 lg:grid-cols-5" aria-label="All-time totals">
      {tiles.map((t) => (
        <div key={t.label} className="flex flex-col-reverse justify-end bg-raised px-5 py-4 last:max-sm:col-span-2 sm:max-lg:last:col-span-2">
          <dt className="mt-1 text-xs text-ink-3">{t.label}</dt>
          <dd className="font-display text-lg font-extrabold tracking-[-0.03em] tabular md:text-xl">
            {t.value === undefined ? <span className="inline-block h-5 w-20 animate-pulse rounded bg-overlay" /> : <CountUp value={t.value} format={t.format} />}
          </dd>
        </div>
      ))}
    </dl>
  );
}

const TABS = [['all', 'All bets'], ['players', 'Players only'], ['big', 'Big wins']] as const;

/** Bets as they settle, pushed by the server. Automated rows always carry the cat icon. */
export function LiveBets() {
  const { bets, online } = useLive();
  const wins = useBigWins();
  const [kind, setKind] = useState<(typeof TABS)[number][0]>('all');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(t); }, []);

  const rows = kind === 'big' ? wins : kind === 'players' ? bets?.filter((b) => !b.bot) ?? null : bets;
  const shown = rows?.slice(0, 12) ?? null;
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 font-display text-xl font-extrabold tracking-[-0.03em] md:text-2xl">
          <span className="relative flex size-2.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-positive opacity-60" /><span className="relative inline-flex size-2.5 rounded-full bg-positive" /></span>
          Live bets
          {online >= SHOW_ONLINE_FROM && <span className="font-sans text-sm font-semibold tracking-normal text-ink-2">{online} online</span>}
        </h2>
        <div className="flex rounded-input bg-raised p-1 text-sm font-semibold" role="tablist" aria-label="Which bets to show">
          {TABS.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)}
              className={cn('rounded-[9px] px-3 py-1.5 transition-colors sm:px-3.5', kind === k ? 'bg-hover text-ink' : 'text-ink-2 hover:text-ink')}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="overflow-hidden rounded-card bg-raised p-2">
        {kind === 'all' && <CatNotice className="mx-2 mb-1 mt-2 sm:mx-4">Demo bets by Raika&rsquo;s automated house cats, not players. Left out of big wins and all totals.</CatNotice>}
        {shown === null ? <div className="h-48 animate-pulse" /> : shown.length === 0 ? (
          <p className="p-6 text-sm text-ink-2">{kind === 'big' ? 'No big wins yet. A win of 2× or more shows up here.' : 'No player bets yet. The next round played anywhere on Raika shows up here.'}</p>
        ) : (
          <table className="w-full table-fixed text-sm">
            <thead className="text-left text-xs text-ink-3">
              <tr>
                <th className="w-[38%] px-2 py-3 font-semibold sm:w-[27%] sm:px-4">Game</th><th className="w-[34%] font-semibold sm:w-[23%]">Player</th>
                <th className="font-semibold max-sm:hidden">Bet</th><th className="w-[14%] font-semibold max-sm:hidden">Multiplier</th>
                <th className="pr-2 text-right font-semibold sm:pr-4">Profit</th><th className="w-14 pr-4 text-right font-semibold max-sm:hidden">Time</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const net = BigInt(r.payout) - BigInt(r.stake);
                const won = net > 0n;
                return (
                  <tr key={r.id} className="animate-pop odd:bg-canvas/45 [&>td:first-child]:rounded-l-[10px] [&>td:last-child]:rounded-r-[10px] max-sm:[&>td:nth-child(5)]:rounded-r-[10px]">
                    <td className="px-2 py-2.5 sm:px-4">
                      <Link href={`/casino/${r.game}`} className="flex items-center gap-2 font-semibold hover:text-accent sm:gap-3">
                        <GameThumb slug={r.game} className="size-8 shrink-0" />
                        <span className="truncate">{r.gameName}</span>
                      </Link>
                    </td>
                    <td className="text-ink-2"><span className="flex items-center gap-1.5">{r.bot && <CatIcon />}<span className="truncate">{r.player}</span></span></td>
                    <td className="truncate tabular max-sm:hidden">{fmt(r.stake, r.decimals)} <span className="text-ink-3">{r.currency}</span></td>
                    <td className={cn('tabular max-sm:hidden', won ? 'text-ink' : 'text-ink-3')}>{r.multiplier.toFixed(2)}×</td>
                    <td className={cn('truncate pr-2 text-right font-semibold tabular sm:pr-4', won ? 'text-positive' : 'text-ink-3')}>
                      {won ? '+' : ''}{fmt(net, r.decimals)}<span className="block text-[10px] font-medium leading-tight text-ink-3 sm:hidden">{r.currency}</span>
                    </td>
                    <td className="pr-4 text-right text-xs text-ink-3 tabular max-sm:hidden">{ago(r.settledAt, now)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
