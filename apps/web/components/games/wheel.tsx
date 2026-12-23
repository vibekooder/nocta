'use client';

import { WHEEL_SEGMENTS, wheelTable, type WheelRisk } from '@nocta/fair';
import { cn } from '@nocta/ui';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { Round } from '@/lib/games';
import { Art } from '../game-art';
import { BetError, GamePage, Outcome, PlaceButton, Segmented, StakeInputs, useBet, useSettled } from './kit';

const SPIN_MS = 3000;
const polar = (deg: number, r: number) => { const a = ((deg - 90) * Math.PI) / 180; return `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`; };

export function WheelGame() {
  const bet = useBet('wheel');
  const [segments, setSegments] = useState<number>(20);
  const [risk, setRisk] = useState<WheelRisk>('medium');
  const [last, setLast] = useState<Round | null>(null);
  const [angle, setAngle] = useState(0);
  const done = useSettled(last?.id, SPIN_MS + 100);
  const locked = bet.busy || (!!last && !done);
  const table = wheelTable(segments, risk, bet.info?.houseEdge ?? 0.01);
  const top = Math.max(...table);
  const values = [...new Set(table)].sort((a, b) => a - b);
  const colour = (m: number) => (m === 0 ? '#2a2f63' : m === top ? '#ff8a1f' : '#2fe3a2');
  const step = 360 / segments;
  const segment = last?.outcome?.segment as number | undefined;

  useEffect(() => {
    if (segment === undefined) return;
    const want = (360 - (segment + 0.5) * step) % 360; // the middle of the segment comes to rest at the top
    setAngle((a) => a + 1440 + ((want - (a % 360) + 360) % 360));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [last?.id]);

  const play = () => bet.run((key) => api<Round>('/v1/games/wheel/bet', { body: { currency: bet.currency, amount: bet.amount, segments, risk }, idempotencyKey: key })).then((r) => r && setLast(r));

  return (
    <GamePage bet={bet} title="Wheel" blurb="Choose the risk and how many segments the wheel has, then spin. The segment under the pointer sets your multiplier."
      controls={
        <div className="flex flex-col gap-4">
          <StakeInputs auto="full" bet={bet} disabled={locked} />
          <Segmented label="Risk" value={risk} disabled={locked} onChange={(r) => { setRisk(r); setLast(null); }} options={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }]} />
          <Segmented label="Segments" value={String(segments)} disabled={locked} onChange={(v) => { setSegments(Number(v)); setLast(null); }} options={WHEEL_SEGMENTS.map((s) => ({ value: String(s), label: String(s) }))} />
          <BetError error={bet.error} />
          {/* On a phone the button sits right under the board. */}
          <div className="max-lg:order-first"><PlaceButton bet={bet} label="Spin" settled={!locked} disabled={locked} onClick={play} /></div>
        </div>
      }>
      <div className="relative mx-auto aspect-square w-full max-w-[400px]">
        <svg viewBox="-110 -110 220 220" className="size-full drop-shadow-[0_24px_30px_rgb(0_0_0/0.5)]" role="img" aria-label={done ? `Wheel stopped on ${table[segment!]}×` : 'Wheel'}>
          <circle r="106" fill="#12153a" /><circle r="102" fill="none" stroke="#ffc233" strokeWidth="4" />
          <g style={{ transform: `rotate(${angle}deg)`, transition: `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.75, 0.12, 1)` }}>
            {table.map((m, i) => <path key={i} d={`M ${polar(i * step, 60)} L ${polar(i * step, 98)} A 98 98 0 0 1 ${polar((i + 1) * step, 98)} L ${polar((i + 1) * step, 60)} A 60 60 0 0 0 ${polar(i * step, 60)} Z`} fill={colour(m)} stroke="#12153a" strokeWidth="1.4" />)}
          </g>
          <circle r="58" fill="#0b0d24" />
          <path d="M -9 -109 L 9 -109 L 0 -88 Z" fill="#fff" stroke="#12153a" strokeWidth="2" strokeLinejoin="round" />
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden>
          {last && done ? <span className={cn('animate-win font-display text-5xl font-black tracking-[-0.05em] tabular', BigInt(last.payout) > BigInt(last.stake) ? 'text-positive' : 'text-ink-3')}>{table[segment!]}×</span> : <Art name="cat" eager className="size-[38%]" />}
        </div>
      </div>
      <div className="mt-5 flex min-h-10 items-center justify-center gap-2" aria-live="polite">
        {last && done ? <Outcome runKey={last.id} tone={BigInt(last.payout) > 0n ? 'win' : 'lose'}>{BigInt(last.payout) > 0n ? `You won ${last.multiplier?.toFixed(2)}×` : 'No win this time'}</Outcome>
          : values.map((m) => <span key={m} className="flex items-center gap-1.5 whitespace-nowrap rounded-full bg-black/35 px-2.5 py-1.5 text-xs font-semibold tabular sm:gap-2 sm:px-3 sm:text-sm"><span className="size-3 rounded-full" style={{ background: colour(m) }} />{m}×<span className="text-ink-3">{table.filter((x) => x === m).length} of {segments}</span></span>)}
      </div>
    </GamePage>
  );
}
