'use client';

import type { RaceView } from '@nocta/contracts';
import { Badge, buttonClasses } from '@nocta/ui';
import Link from 'next/link';
import { useSession } from '@/components/session-provider';
import { formatDate } from '@/lib/form';
import { usd, useCompete } from '@/lib/compete';
import { fmt } from '@/lib/wallet';
import { ChallengeCard } from './challenge-card';
import { RaceCard } from './race-card';
import { LastDraw, RafflePanel } from './raffle-panel';

const H2 = 'section-title';

function LastRace({ race }: { race: RaceView }) {
  return (
    <section className="rounded-card bg-raised p-5" aria-label={`Last ${race.kind} race`}>
      <h3 className="card-title">{race.kind === 'daily' ? 'Last daily race' : 'Last weekly race'}</h3>
      <p className="mt-1 text-sm text-ink-2">Ended {formatDate(race.endsAt)}</p>
      {race.leaders.length === 0 ? <p className="mt-3 text-sm text-ink-3">Nobody played, so no prizes were paid.</p> : (
        <ol className="mt-3 text-sm">
          {race.leaders.map((l) => (
            <li key={l.place} className="grid h-9 grid-cols-[28px_1fr_auto_64px] items-center gap-2 rounded-lg px-2 odd:bg-white/[0.03]">
              <span className="text-ink-3 tabular">{l.place}</span><span className="font-semibold">{l.player}</span><span className="text-ink-2 tabular">{usd(l.wageredUsd)}</span><span className="text-right font-bold text-accent-strong tabular">{usd(l.prizeUsd)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function RacesView() {
  const { me, loading } = useSession();
  const { view, mine, failed } = useCompete();
  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="page-title">Races & raffle</h1>
        <Badge tone="sandbox">Sandbox funds only</Badge>
      </div>
      <p className="mt-2 max-w-2xl text-sm text-ink-2">Every settled bet counts in every game. Places go by the total wagered, in US dollar equivalents, and prizes land in your tUSDT balance by themselves.</p>
      {mine?.onBreak && <p className="mt-4 rounded-card bg-raised px-5 py-4 text-sm">You are taking a break, so you cannot add to these totals. Prizes from bets you placed earlier are still paid.</p>}
      {!me && !loading && <p className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-card bg-raised px-5 py-4 text-sm text-ink-2">Sign in to see your own place and tickets.<Link href="/login?next=/races" className={buttonClasses({ size: 'sm' })}>Sign in</Link></p>}

      {!view ? (failed ? <p className="mt-6 text-sm text-negative" role="alert">Could not load the races. Trying again shortly.</p>
        : <div className="mt-6 grid gap-4 md:grid-cols-2" aria-label="Loading"><div className="h-[620px] animate-pulse rounded-card bg-raised" /><div className="h-[620px] animate-pulse rounded-card bg-raised max-md:hidden" /></div>) : (
        <>
          {view.races.length > 0 && <div className="mt-6 grid gap-4 md:grid-cols-2">{view.races.map((r) => <RaceCard key={r.id} race={r} mine={mine?.races.find((m) => m.id === r.id)} />)}</div>}

          {view.challenges.length > 0 && (
            <section className="mt-9">
              <h2 className={H2}>Challenges this week</h2>
              <p className="mt-1 text-sm text-ink-2">The first player to hit the multiplier wins the prize. New ones open on Monday.</p>
              <div className="mt-4 grid gap-3 md:grid-cols-2">{view.challenges.map((c) => <ChallengeCard key={c.id} challenge={c} />)}</div>
            </section>
          )}

          {view.raffle && <div className="mt-9"><RafflePanel raffle={view.raffle} mine={mine?.raffle ?? null} /></div>}

          {mine && mine.prizes.length > 0 && (
            <section className="mt-9 rounded-card bg-raised p-5">
              <h2 className="card-title">Your prizes</h2>
              <ul className="mt-2 divide-y divide-subtle text-sm">
                {mine.prizes.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-4 py-2.5"><span>{p.note}<span className="block text-xs text-ink-3">{formatDate(p.createdAt)}</span></span><b className="tabular">{fmt(p.amount, p.decimals)} {p.displayCode}</b></li>
                ))}
              </ul>
            </section>
          )}

          {(view.lastRaces.length > 0 || view.lastRaffle) && (
            <section className="mt-9">
              <h2 className={H2}>Latest results</h2>
              <div className="mt-4 grid items-start gap-4 md:grid-cols-2">
                {view.lastRaces.map((r) => <LastRace key={r.id} race={r} />)}
                {view.lastRaffle && <LastDraw draw={view.lastRaffle} />}
              </div>
            </section>
          )}

          <details className="mt-9 rounded-card bg-raised px-5 text-sm text-ink-2">
            <summary className="flex min-h-14 cursor-pointer items-center font-bold text-ink">Rules</summary>
            <ul className="flex list-disc flex-col gap-2 pb-5 pl-5">
              <li>The daily race runs from 00:00 to 24:00 UTC. The weekly race, the challenges and the raffle run from Monday 00:00 UTC to the next Monday.</li>
              <li>A bet counts in the period in which it settles. Wagers in other currencies are converted at the fixed sandbox rates.</li>
              <li>If two players wagered the same total, the one who started earlier takes the higher place.</li>
              <li>A challenge goes to the earliest settled round that started after the challenge opened and meets both the multiplier and the bet size.</li>
              <li>One player can win more than one raffle prize, but each ticket wins at most once.</li>
              <li>House cats never take part. Closed and suspended accounts are left out.</li>
              <li>Your limits and breaks always come first: a race never lets you bet past them. <Link href="/responsible-gambling" className="font-semibold text-ink underline underline-offset-2">Set your limits</Link></li>
            </ul>
          </details>
        </>
      )}
    </div>
  );
}
