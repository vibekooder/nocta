'use client';

import { RED_NUMBERS } from '@nocta/fair';
import { Button, cn } from '@nocta/ui';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { Round } from '@/lib/games';
import { fmt } from '@/lib/wallet';
import { BetError, GamePage, Outcome, PlaceButton, StakeInputs, useBet, useSettled } from './kit';

type Spot = { type: 'straight' | 'red' | 'black' | 'odd' | 'even' | 'low' | 'high' | 'dozen' | 'column'; value?: number };
const keyOf = (s: Spot) => `${s.type}${s.value ?? ''}`;
const red = new Set<number>(RED_NUMBERS);
const OUTSIDE: { spot: Spot; label: string }[] = [
  { spot: { type: 'low' }, label: '1 to 18' }, { spot: { type: 'even' }, label: 'Even' }, { spot: { type: 'red' }, label: 'Red' },
  { spot: { type: 'black' }, label: 'Black' }, { spot: { type: 'odd' }, label: 'Odd' }, { spot: { type: 'high' }, label: '19 to 36' },
];

const ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const SPIN_MS = 3200;
const STEP = 360 / ORDER.length;
const polar = (deg: number, r: number) => { const a = ((deg - 90) * Math.PI) / 180; return `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`; };

/** European wheel seen from above. The pocket the server returned always comes to rest under the ball at the top. */
function Wheel({ pocket, spinKey }: { pocket?: number; spinKey?: string }) {
  const [angle, setAngle] = useState(0);
  useEffect(() => {
    if (pocket === undefined || !spinKey) return;
    const want = (360 - ORDER.indexOf(pocket) * STEP) % 360;
    setAngle((a) => a + 1440 + ((want - (a % 360) + 360) % 360));
  }, [pocket, spinKey]);
  const spin = { transitionDuration: `${SPIN_MS}ms`, transitionTimingFunction: 'cubic-bezier(0.15, 0.75, 0.15, 1)' };
  return (
    <svg viewBox="-110 -110 220 220" className="size-56 drop-shadow-[0_24px_30px_rgb(0_0_0/0.5)] md:size-72" role="img" aria-label="Roulette wheel">
      <defs>
        <linearGradient id="rw-rim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffab4a" /><stop offset="1" stopColor="#e85d00" /></linearGradient>
        <linearGradient id="rw-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffe08a" /><stop offset="1" stopColor="#d18a10" /></linearGradient>
      </defs>
      <circle r="108" fill="url(#rw-rim)" /><circle r="95" fill="#1a0d3f" />
      <g className="transition-transform" style={{ ...spin, transform: `rotate(${angle}deg)` }}>
        {ORDER.map((n, i) => (
          <g key={n} transform={`rotate(${i * STEP})`}>
            <path d={`M${polar(-STEP / 2, 92)} A92 92 0 0 1 ${polar(STEP / 2, 92)} L${polar(STEP / 2, 52)} A52 52 0 0 0 ${polar(-STEP / 2, 52)}Z`} fill={n === 0 ? '#12b981' : red.has(n) ? '#e0243f' : '#1c2050'} stroke="url(#rw-gold)" strokeWidth="0.7" />
            <text y="-80" textAnchor="middle" fill="#fff" fontSize="8.5" fontWeight="800">{n}</text>
          </g>
        ))}
        <circle r="74" fill="none" stroke="url(#rw-gold)" strokeWidth="1.2" />
        <circle r="51" fill="#37197f" /><circle r="51" fill="none" stroke="url(#rw-gold)" strokeWidth="2" />
        {[0, 90, 180, 270].map((d) => <g key={d} transform={`rotate(${d})`}><rect x="-2.5" y="-34" width="5" height="34" rx="2.5" fill="url(#rw-gold)" /><circle cy="-34" r="5.5" fill="url(#rw-gold)" /></g>)}
        <circle r="13" fill="url(#rw-gold)" />
      </g>
      <g className="transition-transform" style={{ ...spin, transform: `rotate(${-(Math.round(angle / 360) * 360)}deg)` }}><circle cy="-62" r="6" fill="#fff" /></g>
    </svg>
  );
}

export function RouletteGame() {
  const bet = useBet('roulette');
  const [chips, setChips] = useState<Map<string, { spot: Spot; amount: bigint }>>(new Map());
  const [last, setLast] = useState<Round | null>(null);
  const decimals = bet.limit?.decimals ?? 6;
  const total = [...chips.values()].reduce((s, c) => s + c.amount, 0n);
  const pocket = last?.outcome?.pocket as number | undefined;

  const done = useSettled(last?.id, SPIN_MS);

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
    const hit = done && last && (last.params.bets as { type: string; value?: number }[]).some((b, i) => keyOf(b as Spot) === keyOf(spot) && (last.outcome?.payouts as number[])[i]! > 0);
    return (
      <button type="button" onClick={() => add(spot)} disabled={bet.busy || !bet.me}
        className={cn('relative grid min-h-11 place-items-center rounded-[8px] text-[13px] font-bold text-white transition-[filter] hover:brightness-125 disabled:cursor-not-allowed', hit && 'ring-[3px] ring-positive', className)}>
        {children}
        {chip && <span className="absolute -right-1 -top-1 z-10 rounded-full border-2 border-dashed border-white bg-accent px-1.5 py-0.5 text-[10px] font-bold tabular text-accent-ink shadow-lg">{fmt(chip.amount, decimals)}</span>}
      </button>
    );
  };

  return (
    <GamePage bet={bet} title="Roulette" blurb="Single-zero European wheel. Set your chip value, place chips on the table, then spin. Straight up pays 36×, dozens and columns 3×, even-money bets 2×."
      controls={
        <div className="flex flex-col gap-4">
          <StakeInputs auto="flat" bet={bet} disabled={bet.busy} />
          <div className="flex items-center justify-between text-sm">
            <span className="text-ink-2">On the table <span className="font-mono text-ink">{fmt(total, decimals)}</span> in {chips.size} {chips.size === 1 ? 'spot' : 'spots'}</span>
            <Button size="sm" variant="ghost" disabled={!chips.size || bet.busy} onClick={() => setChips(new Map())}>Clear</Button>
          </div>
          <BetError error={bet.error} />
          <PlaceButton bet={bet} label="Spin" flat settled={!last || done} disabled={chips.size === 0} onClick={spin} />
        </div>
      }>
      <div className="mb-6 flex flex-col items-center gap-4" aria-live="polite">
        <Wheel pocket={pocket} spinKey={last?.id} />
        <Outcome runKey={done ? last?.id : undefined} tone={!done ? 'idle' : BigInt(last!.payout) > BigInt(last!.stake) ? 'win' : BigInt(last!.payout) > 0n ? 'push' : 'lose'}>
          {!last ? 'Place chips, then spin' : !done ? 'No more bets' : `${pocket} ${pocket === 0 ? 'green' : red.has(pocket!) ? 'red' : 'black'}, ${BigInt(last.payout) > 0n ? `returned ${fmt(last.payout, decimals)} ${bet.limit?.displayCode}` : 'no winning chips this spin'}`}
        </Outcome>
      </div>
      <div className="overflow-x-auto pb-2">
        <div className="grid min-w-[620px] grid-cols-[40px_repeat(12,minmax(0,1fr))_44px] gap-1">
          <Cell spot={{ type: 'straight', value: 0 }} className="row-span-3 bg-[#0f9f70]">0</Cell>
          {[3, 2, 1].map((rowStart) => (
            <div key={rowStart} className="contents">
              {Array.from({ length: 12 }, (_, i) => rowStart + i * 3).map((n) => (
                <Cell key={n} spot={{ type: 'straight', value: n }} className={red.has(n) ? 'bg-[#e0243f]' : 'bg-[#262b5c]'}>{n}</Cell>
              ))}
              <Cell spot={{ type: 'column', value: rowStart }} className="bg-overlay">2:1</Cell>
            </div>
          ))}
          <div />
          {[1, 2, 3].map((d) => <Cell key={d} spot={{ type: 'dozen', value: d }} className="col-span-4 bg-overlay">{d === 1 ? '1st 12' : d === 2 ? '2nd 12' : '3rd 12'}</Cell>)}
          <div />
          <div />
          {OUTSIDE.map((o) => <Cell key={o.label} spot={o.spot} className={cn('col-span-2', o.spot.type === 'red' ? 'bg-[#e0243f]' : 'bg-overlay')}>{o.label}</Cell>)}
          <div />
        </div>
      </div>
    </GamePage>
  );
}
