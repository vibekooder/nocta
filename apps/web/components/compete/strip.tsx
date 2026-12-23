'use client';

import type { RaceView } from '@nocta/contracts';
import { cn } from '@nocta/ui';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { Art, type ArtName } from '@/components/game-art';
import { pool, usd, useCompete } from '@/lib/compete';
import { Countdown } from './countdown';

const RACERS: [ArtName, string, string][] = [['racer0', '1%', '30%'], ['racer3', '31%', '52%'], ['racer1', '61%', '10%']];

function Door({ title, amount, endsAt, line, tint, art }: { title: string; amount: number; endsAt: string; line: string; tint: string; art: ArtName }) {
  return (
    <Link href="/races" className={cn('group relative isolate flex min-h-[150px] flex-col justify-center overflow-hidden rounded-card bg-gradient-to-br p-4 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.3)] md:p-5', tint)}>
      <Art name={art} className="absolute -bottom-5 -right-5 -z-10 size-24 opacity-90 md:-top-3 md:bottom-auto md:opacity-100 drop-shadow-[0_14px_14px_rgb(0_0_0/0.35)] transition-transform duration-500 ease-[var(--ease-out-soft)] group-hover:-rotate-6 group-hover:scale-110 md:size-32" />
      <span className="text-[13px] font-bold">{title}</span>
      <span className="font-display text-[26px] font-black leading-none tracking-[-0.05em] [text-shadow:0_2px_0_rgb(0_0_0/0.25)] md:text-[30px]">{usd(amount)}</span>
      <Countdown to={endsAt} small className="mt-2.5" />
      <span className="mt-2 text-xs max-md:pr-14 font-medium text-white/85">{line}</span>
    </Link>
  );
}
const lead = (r: RaceView) => (r.leaders[0] ? `${r.leaders[0].player} leads with ${usd(r.leaders[0].wageredUsd)}` : 'The podium is empty');

/** Races and the raffle on the home page. Takes no room when none is running. */
export function CompeteStrip() {
  const { view, mine, failed } = useCompete();
  if (!view) return failed ? null : <div className="h-[408px] animate-pulse rounded-card bg-raised lg:h-[206px]" aria-hidden />;
  const daily = view.races.find((r) => r.kind === 'daily'); const weekly = view.races.find((r) => r.kind === 'weekly');
  const open = view.challenges.filter((c) => c.status === 'open');
  if (!daily && !weekly && !view.raffle) return null;
  return (
    <section aria-label="Races and raffle">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-extrabold tracking-[-0.03em] md:text-xl">Races & raffle</h2>
        <Link href="/races" className="inline-flex h-11 items-center gap-1.5 text-sm font-semibold text-ink-2 hover:text-ink">{open.length ? `${open.length} open ${open.length === 1 ? 'challenge' : 'challenges'}` : 'See all'}<ArrowRight size={16} /></Link>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-[1.35fr_1fr_1fr]">
        {daily && (
          <Link href="/races" className="group relative isolate col-span-2 flex min-h-[190px] flex-col justify-center overflow-hidden rounded-card bg-gradient-to-br from-[#ff9d2e] to-[#d92c12] p-5 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.3)] lg:col-span-1 lg:min-h-[150px]">
            <span className="absolute inset-y-0 right-0 -z-10 w-[62%] [mask-image:linear-gradient(90deg,transparent,#000_35%)]" aria-hidden>
              <span className="absolute inset-0 bg-[repeating-linear-gradient(180deg,rgb(255_255_255/0.16)_0_2px,transparent_2px_33.4%)]" />
              {RACERS.map(([name, top, right], i) => <span key={name} className="absolute animate-hop motion-reduce:animate-none" style={{ top, right, animationDelay: `${i * -0.21}s` }}><Art name={name} className="size-[62px] lg:size-[54px]" /></span>)}
            </span>
            <span className="text-[13px] font-bold">Daily race</span>
            <span className="font-display text-[38px] font-black leading-none tracking-[-0.05em] [text-shadow:0_3px_0_rgb(0_0_0/0.25)]">{usd(pool(daily.prizesUsd))}</span>
            <Countdown to={daily.endsAt} small className="mt-3" />
            <span className="mt-2.5 text-xs font-semibold text-white/90">{mine?.races.find((m) => m.id === daily.id)?.place ? `You are number ${mine.races.find((m) => m.id === daily.id)!.place}` : lead(daily)}</span>
          </Link>
        )}
        {weekly && <Door title="Weekly race" amount={pool(weekly.prizesUsd)} endsAt={weekly.endsAt} line={lead(weekly)} tint="from-[#8b5cff] to-[#3512a8]" art="crown" />}
        {view.raffle && <Door title="Weekly raffle" amount={pool(view.raffle.prizesUsd)} endsAt={view.raffle.endsAt} line={mine?.raffle ? `You have ${mine.raffle.tickets.toLocaleString('en-US')} ${mine.raffle.tickets === 1 ? 'ticket' : 'tickets'}` : `${view.raffle.totalTickets.toLocaleString('en-US')} tickets so far`} tint="from-[#2f7bff] to-[#1a2fc0]" art="gift" />}
      </div>
    </section>
  );
}
