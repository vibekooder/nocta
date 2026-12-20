'use client';

import { plinkoTable, type PlinkoRisk } from '@nocta/fair';
import { cn } from '@nocta/ui';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { Round } from '@/lib/games';
import { BetError, GamePage, PlaceButton, Segmented, StakeInputs, useBet } from './kit';

const W = 600;
const H = 420;

export function PlinkoGame() {
  const bet = useBet('plinko');
  const [rows, setRows] = useState(12);
  const [risk, setRisk] = useState<PlinkoRisk>('medium');
  const [last, setLast] = useState<Round | null>(null);
  const edge = bet.info?.houseEdge ?? 0.01;
  const table = plinkoTable(rows, risk, edge);
  const shown = last && Number(last.params.rows) === rows && last.params.risk === risk ? last : null;
  const path = (shown?.outcome?.path as ('L' | 'R')[] | undefined) ?? null;
  const bucket = shown?.outcome?.bucket as number | undefined;

  const gap = W / (rows + 2);
  const rowH = (H - 60) / (rows + 1);
  const points: [number, number][] = [];
  if (path) {
    let rights = 0;
    points.push([W / 2, 0]);
    path.forEach((d, r) => {
      if (d === 'R') rights++;
      points.push([W / 2 + (rights - (r + 1) / 2) * gap, (r + 1.5) * rowH]);
    });
    points.push([points.at(-1)![0], H - 44]);
  }

  const play = () => bet.run((key) => api<Round>('/v1/games/plinko/bet', { body: { currency: bet.currency, amount: bet.amount, rows, risk }, idempotencyKey: key })).then((r) => r && setLast(r));

  return (
    <GamePage bet={bet} title="Plinko" blurb="Drop a ball through the pins. Each row sends it left or right; the bucket it lands in sets your multiplier."
      controls={
        <div className="flex flex-col gap-4">
          <StakeInputs bet={bet} disabled={bet.busy} />
          <Segmented label="Risk" value={risk} onChange={setRisk} options={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }]} />
          <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">Rows
            <select value={rows} onChange={(e) => setRows(Number(e.target.value))} className="h-10 rounded-input border border-subtle bg-overlay px-3 text-sm text-ink">
              {[8, 9, 10, 11, 12, 13, 14, 15, 16].map((r) => <option key={r}>{r}</option>)}
            </select>
          </label>
          <BetError error={bet.error} />
          <PlaceButton bet={bet} label="Drop ball" onClick={play} />
          {shown && <p className="text-center text-sm text-ink-2" aria-live="polite">Landed in {table[bucket!]}× · {BigInt(shown.payout) > 0n ? 'returned' : 'lost'} {shown.multiplier?.toFixed(2)}×{shown.outcome?.capped ? ' (capped at the max win)' : ''}</p>}
        </div>
      }>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={path ? `Ball path ${path.join('')}, bucket ${bucket}` : 'Plinko board'}>
        {Array.from({ length: rows }, (_, r) => Array.from({ length: r + 3 }, (_, i) => (
          <circle key={`${r}-${i}`} cx={W / 2 + (i - (r + 2) / 2) * gap} cy={(r + 1) * rowH} r={3} className="fill-ink-3" />
        )))}
        {points.length > 1 && <polyline points={points.map((p) => p.join(',')).join(' ')} fill="none" className="stroke-accent" strokeWidth={2} strokeLinejoin="round" />}
        {table.map((m, k) => {
          const x = W / 2 + (k - rows / 2) * gap;
          return (
            <g key={k}>
              <rect x={x - gap / 2 + 2} y={H - 44} width={gap - 4} height={32} rx={4}
                className={cn(bucket === k ? 'fill-accent' : m >= 1 ? 'fill-positive/25' : 'fill-overlay')} />
              <text x={x} y={H - 23} textAnchor="middle" className={cn('font-mono', bucket === k ? 'fill-accent-ink' : 'fill-ink')} fontSize={rows > 12 ? 9 : 11}>{m}</text>
            </g>
          );
        })}
      </svg>
    </GamePage>
  );
}
