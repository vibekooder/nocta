'use client';

import { StatTile } from '@nocta/ui';
import { useEffect, useState } from 'react';
import { RecentBets } from '@/components/games/kit';
import { RequireAuth } from '@/components/require-auth';
import { api } from '@/lib/api';
import { usd } from '@/lib/compete';
import { GAMES } from '@/lib/nav';

interface Stats { rounds: number; wageredUsd: number; netUsd: number; best: { game: string; multiplier: number } | null; games: { game: string; rounds: number }[] }
const name = (slug: string) => GAMES.find((g) => g.slug === slug)?.name ?? slug;
const cents = (n: number) => Math.round(n * 100) / 100;

function Bets() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [game, setGame] = useState('');
  useEffect(() => { api<Stats>('/v1/games/stats').then(setStats).catch(() => undefined); }, []);
  const net = stats ? cents(stats.netUsd) : 0;
  return (
    <>
      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Rounds" value={stats ? stats.rounds.toLocaleString('en-US') : '…'} />
        <StatTile label="Wagered" value={stats ? usd(cents(stats.wageredUsd)) : '…'} hint="US dollar equivalent" />
        <StatTile label="Net result" value={stats ? <span className={net > 0 ? 'text-positive' : undefined}>{net > 0 ? '+' : net < 0 ? '-' : ''}{usd(Math.abs(net))}</span> : '…'} hint="payouts minus bets" />
        <StatTile label="Best multiplier" value={stats ? (stats.best ? `${stats.best.multiplier.toLocaleString('en-US')}×` : 'None yet') : '…'} hint={stats?.best ? name(stats.best.game) : undefined} />
      </div>
      {stats && stats.games.length > 1 && (
        <label className="mt-6 flex max-w-xs flex-col gap-1.5 text-xs font-medium text-ink-2">Show
          <select className="field" value={game} onChange={(e) => setGame(e.target.value)}>
            <option value="">All games</option>
            {stats.games.map((g) => <option key={g.game} value={g.game}>{name(g.game)} ({g.rounds.toLocaleString('en-US')})</option>)}
          </select>
        </label>
      )}
      <RecentBets key={game} game={game || undefined} title={game ? name(game) : 'All bets'} paged />
    </>
  );
}

export default function BetsPage() {
  return (
    <RequireAuth>
      {() => (
        <div className="mx-auto max-w-5xl">
          <h1 className="page-title">Bets</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-2">Every round you have played. You can verify a round once its server seed is revealed, which happens when you change seeds on the Provably fair page.</p>
          <Bets />
        </div>
      )}
    </RequireAuth>
  );
}
