'use client';

import { KENO_MAX_PICKS, KENO_NUMBERS, kenoTable, type KenoRisk } from '@nocta/fair';
import { Button, cn } from '@nocta/ui';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { Round } from '@/lib/games';
import { BetError, GamePage, Outcome, PlaceButton, Segmented, StakeInputs, useBet, useSettled } from './kit';

const STEP_MS = 130;

export function KenoGame() {
  const bet = useBet('keno');
  const [picks, setPicks] = useState<number[]>([]);
  const [risk, setRisk] = useState<KenoRisk>('medium');
  const [last, setLast] = useState<Round | null>(null);
  const [shown, setShown] = useState(0);
  const drawn = (last?.outcome?.drawn as number[] | undefined) ?? [];
  const done = useSettled(last?.id, 10 * STEP_MS + 150);
  const table = picks.length ? kenoTable(picks.length, risk, bet.info?.houseEdge ?? 0.01) : null;
  const out = new Set(done ? drawn : drawn.slice(0, shown));
  const hits = picks.filter((n) => out.has(n)).length;

  useEffect(() => {
    if (!last) return;
    setShown(0);
    const t = setInterval(() => setShown((s) => s + 1), STEP_MS);
    const stop = setTimeout(() => clearInterval(t), 11 * STEP_MS);
    return () => { clearInterval(t); clearTimeout(stop); };
  }, [last]);

  const locked = bet.busy || (!!last && !done);
  const change = (next: number[]) => { setPicks(next); setLast(null); };
  const toggle = (n: number) => change(picks.includes(n) ? picks.filter((x) => x !== n) : picks.length < KENO_MAX_PICKS ? [...picks, n] : picks);
  // Only a convenience for choosing numbers; the draw itself comes from the server's seed.
  const random = () => { const pool = Array.from({ length: KENO_NUMBERS }, (_, i) => i + 1); change(Array.from({ length: KENO_MAX_PICKS }, () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0]!)); };
  const play = () => bet.run((key) => api<Round>('/v1/games/keno/bet', { body: { currency: bet.currency, amount: bet.amount, picks, risk }, idempotencyKey: key })).then((r) => r && setLast(r));

  return (
    <GamePage bet={bet} title="Keno" blurb="Pick 1 to 10 numbers from 40. Ten are drawn, and the more of yours come up, the more you win."
      controls={
        <div className="flex flex-col gap-4">
          <StakeInputs auto="full" bet={bet} disabled={locked} />
          <Segmented label="Risk" value={risk} disabled={locked} onChange={(r) => { setRisk(r); setLast(null); }} options={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }]} />
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="secondary" disabled={locked} onClick={random}>Pick 10 for me</Button>
            <Button type="button" variant="secondary" disabled={locked || picks.length === 0} onClick={() => change([])}>Clear</Button>
          </div>
          <BetError error={bet.error} />
          {/* On a phone the button sits right under the board. */}
          <div className="max-lg:order-first"><PlaceButton bet={bet} label={picks.length ? 'Draw' : 'Pick a number first'} disabled={!picks.length || locked} settled={!locked} onClick={play} /></div>
        </div>
      }>
      <div className="mx-auto grid w-full max-w-[640px] grid-cols-8 gap-1.5 md:gap-2">
        {Array.from({ length: KENO_NUMBERS }, (_, i) => i + 1).map((n) => {
          const mine = picks.includes(n), up = out.has(n);
          return (
            <button key={n} type="button" aria-pressed={mine} disabled={locked} onClick={() => toggle(n)} aria-label={`${n}${mine ? ', picked' : ''}${up ? ', drawn' : ''}`}
              className={cn('grid aspect-square place-items-center rounded-input font-display text-[clamp(12px,2vw,18px)] font-extrabold tabular transition-[background-color,transform,color] duration-150',
                mine && up ? 'animate-win bg-positive text-[#00281a] shadow-[0_0_26px_-4px_var(--color-positive)]' : mine ? 'bg-accent text-accent-ink' : up ? 'bg-negative/30 text-white' : 'key-secondary text-ink-2 enabled:hover:-translate-y-0.5 enabled:hover:text-ink')}>
              {n}
            </button>
          );
        })}
      </div>
      <div className="mt-5 flex min-h-10 items-center justify-center" aria-live="polite">
        {!last ? <Outcome tone="idle">{picks.length ? `${picks.length} of ${KENO_MAX_PICKS} numbers picked` : 'Pick your numbers'}</Outcome> : done && (
          <Outcome runKey={last.id} tone={BigInt(last.payout) > BigInt(last.stake) ? 'win' : BigInt(last.payout) > 0n ? 'push' : 'lose'}>
            {hits} {hits === 1 ? 'hit' : 'hits'}{BigInt(last.payout) > 0n ? `, pays ${last.multiplier?.toFixed(2)}×` : ', no win'}
          </Outcome>
        )}
      </div>
      {table && (
        <div className="mx-auto mt-3 flex w-full max-w-[640px] gap-1 overflow-x-auto pb-1">
          {table.map((m, h) => (
            <div key={h} className={cn('min-w-13 flex-1 rounded-[9px] px-1 py-2 text-center', done && h === hits ? 'bg-ink text-canvas' : m > 0 ? 'bg-overlay' : 'bg-black/25 text-ink-3')}>
              <div className="text-[11px] font-bold tabular md:text-xs">{m}×</div><div className="text-[11px] opacity-70">{h} {h === 1 ? 'hit' : 'hits'}</div>
            </div>
          ))}
        </div>
      )}
    </GamePage>
  );
}
