'use client';

import type { CompeteMe, RaffleDraw, RaffleView } from '@nocta/contracts';
import { hashServerSeed, raffleTickets } from '@nocta/fair';
import { Button } from '@nocta/ui';
import { useState } from 'react';
import { Art } from '@/components/game-art';
import { formatDate } from '@/lib/form';
import { pool, usd } from '@/lib/compete';
import { Countdown } from './countdown';

export function RafflePanel({ raffle, mine }: { raffle: RaffleView; mine: CompeteMe['raffle'] | null }) {
  const chance = mine && raffle.totalTickets ? Math.min(100, (mine.tickets / raffle.totalTickets) * 100) : 0;
  return (
    <section className="overflow-hidden rounded-card bg-raised" aria-label="Weekly raffle">
      <div className="relative isolate grid gap-6 overflow-hidden bg-gradient-to-br from-[#2f7bff] to-[#1a2fc0] p-5 text-white md:grid-cols-[1fr_minmax(0,340px)] md:items-center md:p-7">
        <span className="sunburst absolute left-[38%] top-1/2 -z-10 size-[900px] -translate-x-1/2 -translate-y-1/2 text-white/10" aria-hidden />
        <div>
          <Art name="gift" className="absolute -top-4 right-0 -z-10 size-36 md:left-[34%] md:right-auto md:top-2 md:size-52" />
          <h2 className="font-display text-sm font-extrabold tracking-tight">Weekly raffle</h2>
          <p className="font-display text-[40px] font-black leading-none tracking-[-0.05em] [text-shadow:0_3px_0_rgb(0_0_0/0.25)]">{usd(pool(raffle.prizesUsd))}</p>
          <Countdown to={raffle.endsAt} className="mt-3" />
          <p className="mt-4 max-w-xs text-sm text-white/90">One ticket for every {usd(raffle.ticketUsd)} you wager this week. {raffle.prizesUsd.length} tickets win.</p>
        </div>
        <div className="relative rounded-2xl bg-[#fff4e8] p-5 text-[#1c1033] shadow-[0_18px_30px_-14px_rgb(0_0_0/0.6)] md:-rotate-2">
          <span className="absolute -left-3 top-1/2 size-6 -translate-y-1/2 rounded-full bg-[#245ae0]" aria-hidden /><span className="absolute -right-3 top-1/2 size-6 -translate-y-1/2 rounded-full bg-[#1f44d0]" aria-hidden />
          <div className="border-2 border-dashed border-[#1c1033]/20 px-4 py-3 text-center">
            <span className="block font-display text-5xl font-black tracking-[-0.06em] tabular" data-testid="my-tickets">{mine ? mine.tickets.toLocaleString('en-US') : raffle.totalTickets.toLocaleString('en-US')}</span>
            <span className="block text-sm font-bold">{mine ? (mine.tickets === 1 ? 'ticket is yours' : 'tickets are yours') : 'tickets in the draw'}</span>
            {mine && <span className="mt-1.5 block text-xs font-medium text-[#1c1033]/75">{mine.tickets > 0 ? `${chance < 0.01 ? 'Under 0.01' : chance.toFixed(2)}% of ${raffle.totalTickets.toLocaleString('en-US')} tickets` : `Your first comes at ${usd(raffle.ticketUsd)} wagered`}</span>}
          </div>
        </div>
      </div>
      <div className="p-5">
        <ol className="flex flex-wrap gap-2">
          {raffle.prizesUsd.map((p, i) => <li key={i} className="rounded-lg bg-overlay px-3 py-1.5 text-sm"><span className="mr-2 text-ink-3 tabular">{i + 1}</span><b className="tabular">{usd(p)}</b></li>)}
        </ol>
        <p className="mt-4 text-xs leading-relaxed text-ink-2">The draw comes from a server seed we committed to when this raffle opened. Its SHA-256 hash: <span className="break-all font-mono text-ink-3">{raffle.serverSeedHash}</span></p>
      </div>
    </section>
  );
}

/** Last week's winners, with a check that runs in the player's own browser. */
export function LastDraw({ draw }: { draw: RaffleDraw }) {
  const [check, setCheck] = useState<boolean | null>(null);
  const verify = () => {
    const tickets = raffleTickets(draw.serverSeed, draw.id, draw.totalTickets, draw.prizeCount);
    setCheck(hashServerSeed(draw.serverSeed) === draw.serverSeedHash && draw.winners.length === tickets.length && draw.winners.every((w, i) => w.ticket === tickets[i]));
  };
  return (
    <section className="rounded-card bg-raised p-5" aria-label="Last raffle draw">
      <h3 className="card-title">Last draw</h3>
      <p className="mt-1 text-sm text-ink-2">{formatDate(draw.endsAt)}, {draw.totalTickets.toLocaleString('en-US')} tickets</p>
      {draw.winners.length > 0 && (
        <ol className="mt-3 text-sm">
          {draw.winners.map((w) => (
            <li key={w.place} className="grid h-9 grid-cols-[28px_1fr_auto_64px] items-center gap-2 rounded-lg px-2 odd:bg-white/[0.03]">
              <span className="text-ink-3 tabular">{w.place}</span><span className="font-semibold">{w.player}</span><span className="text-ink-2 tabular">Ticket {w.ticket.toLocaleString('en-US')}</span><span className="text-right font-bold text-accent-strong tabular">{usd(w.prizeUsd)}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button size="sm" variant="secondary" onClick={verify}>Check this draw</Button>
        {check !== null && <span role="status" className={`text-sm font-semibold ${check ? 'text-positive' : 'text-negative'}`}>{check ? 'The seed matches its hash and gives these tickets.' : 'The result does not match the seed.'}</span>}
      </div>
      <details className="mt-3 text-xs text-ink-2">
        <summary className="cursor-pointer py-1 text-ink-3 hover:text-ink">Seed and raffle id</summary>
        <dl className="mt-2 grid gap-2 [&_dd]:break-all [&_dd]:font-mono [&_dt]:text-ink-3">
          <div><dt>Server seed</dt><dd>{draw.serverSeed}</dd></div><div><dt>SHA-256 hash</dt><dd>{draw.serverSeedHash}</dd></div><div><dt>Raffle id</dt><dd>{draw.id}</dd></div>
        </dl>
      </details>
    </section>
  );
}
