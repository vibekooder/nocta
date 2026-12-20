'use client';

import { RED_NUMBERS } from '@nocta/fair';
import { Button, cn } from '@nocta/ui';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { Round } from '@/lib/games';
import { fmt } from '@/lib/wallet';
import { BetError, GamePage, PlaceButton, StakeInputs, useBet } from './kit';

type Spot = { type: 'straight' | 'red' | 'black' | 'odd' | 'even' | 'low' | 'high' | 'dozen' | 'column'; value?: number };
const keyOf = (s: Spot) => `${s.type}${s.value ?? ''}`;
const red = new Set<number>(RED_NUMBERS);
const OUTSIDE: { spot: Spot; label: string }[] = [
  { spot: { type: 'low' }, label: '1 to 18' }, { spot: { type: 'even' }, label: 'Even' }, { spot: { type: 'red' }, label: 'Red' },
  { spot: { type: 'black' }, label: 'Black' }, { spot: { type: 'odd' }, label: 'Odd' }, { spot: { type: 'high' }, label: '19 to 36' },
];

export function RouletteGame() {
  const bet = useBet('roulette');
  const [chips, setChips] = useState<Map<string, { spot: Spot; amount: bigint }>>(new Map());
  const [last, setLast] = useState<Round | null>(null);
  const decimals = bet.limit?.decimals ?? 6;
  const total = [...chips.values()].reduce((s, c) => s + c.amount, 0n);
  const pocket = last?.outcome?.pocket as number | undefined;

  const add = (spot: Spot) => {
    if (bet.stake === null || bet.stakeError) return;
    const next = new Map(chips);
    const k = keyOf(spot);
    const cur = next.get(k);
    if (!cur && next.size >= 20) return;
    next.set(k, { spot, amount: (cur?.amount ?? 0n) + bet.stake });
    setChips(next);
  };
  const chipOn = (s: Spot) => chips.get(keyOf(s));
  const spin = () => bet.run((key) => api<Round>('/v1/games/roulette/bet', {
    body: { currency: bet.currency, bets: [...chips.values()].map((c) => ({ type: c.spot.type, value: c.spot.value, amount: fmt(c.amount, decimals).replace(/,/g, '') })) },
    idempotencyKey: key,
  })).then((r) => r && setLast(r));

  const Cell = ({ spot, children, className }: { spot: Spot; children: React.ReactNode; className?: string }) => {
    const chip = chipOn(spot);
    const hit = pocket !== undefined && last && (last.params.bets as { type: string; value?: number }[]).some((b, i) => keyOf(b as Spot) === keyOf(spot) && (last.outcome?.payouts as number[])[i]! > 0);
    return (
      <button type="button" onClick={() => add(spot)} disabled={bet.busy || !bet.me}
        className={cn('relative grid min-h-10 place-items-center rounded-[4px] border border-subtle text-xs font-medium transition-colors hover:border-accent disabled:cursor-not-allowed', hit && 'ring-2 ring-positive', className)}>
        {children}
        {chip && <span className="absolute -right-1 -top-1 z-10 rounded-full bg-accent px-1.5 py-0.5 font-mono text-[10px] text-accent-ink shadow">{fmt(chip.amount, decimals)}</span>}
      </button>
    );
  };

  return (
    <GamePage bet={bet} title="Roulette" blurb="Single-zero European wheel. Set your chip value, place chips on the table, then spin. Straight up pays 36×, dozens and columns 3×, even-money bets 2×."
      controls={
        <div className="flex flex-col gap-4">
          <StakeInputs bet={bet} disabled={bet.busy} />
          <div className="flex items-center justify-between text-sm">
            <span className="text-ink-2">On the table <span className="font-mono text-ink">{fmt(total, decimals)}</span> in {chips.size} {chips.size === 1 ? 'spot' : 'spots'}</span>
            <Button size="sm" variant="ghost" disabled={!chips.size || bet.busy} onClick={() => setChips(new Map())}>Clear</Button>
          </div>
          <BetError error={bet.error} />
          <PlaceButton bet={bet} label="Spin" disabled={chips.size === 0} onClick={spin} />
        </div>
      }>
      <div className="mb-5 flex items-center gap-4" aria-live="polite">
        <div className={cn('grid size-16 place-items-center rounded-full border-2 font-mono text-2xl',
          pocket === undefined ? 'border-strong text-ink-3' : pocket === 0 ? 'border-positive bg-positive/20' : red.has(pocket) ? 'border-[#c2323f] bg-[#c2323f]/30' : 'border-ink-2 bg-canvas')}>
          {pocket ?? '–'}
        </div>
        <div className="text-sm text-ink-2">
          {!last ? 'Place chips, then spin.' : BigInt(last.payout) > 0n ? <span className="text-positive">Returned {fmt(last.payout, decimals)} {bet.limit?.displayCode}</span> : 'No winning chips this spin.'}
        </div>
      </div>
      <div className="overflow-x-auto pb-2">
        <div className="grid min-w-[620px] grid-cols-[40px_repeat(12,minmax(0,1fr))_44px] gap-1">
          <Cell spot={{ type: 'straight', value: 0 }} className="row-span-3 bg-positive/20">0</Cell>
          {[3, 2, 1].map((rowStart) => (
            <div key={rowStart} className="contents">
              {Array.from({ length: 12 }, (_, i) => rowStart + i * 3).map((n) => (
                <Cell key={n} spot={{ type: 'straight', value: n }} className={red.has(n) ? 'bg-[#c2323f]/35' : 'bg-canvas'}>{n}</Cell>
              ))}
              <Cell spot={{ type: 'column', value: rowStart }} className="bg-overlay">2:1</Cell>
            </div>
          ))}
          <div />
          {[1, 2, 3].map((d) => <Cell key={d} spot={{ type: 'dozen', value: d }} className="col-span-4 bg-overlay">{d === 1 ? '1st 12' : d === 2 ? '2nd 12' : '3rd 12'}</Cell>)}
          <div />
          <div />
          {OUTSIDE.map((o) => <Cell key={o.label} spot={o.spot} className={cn('col-span-2', o.spot.type === 'red' ? 'bg-[#c2323f]/35' : 'bg-overlay')}>{o.label}</Cell>)}
          <div />
        </div>
      </div>
    </GamePage>
  );
}
