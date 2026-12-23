'use client';

import { plinkoTable, type PlinkoRisk } from '@nocta/fair';
import { motion, useReducedMotion } from 'framer-motion';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { Round } from '@/lib/games';
import { BetError, GamePage, Outcome, PlaceButton, Segmented, StakeInputs, useBet, useSettled } from './kit';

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

  const still = useReducedMotion() ?? false;
  const ms = still ? 0 : 500 + rows * 110;
  const done = useSettled(shown?.id, ms);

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
          <StakeInputs auto="full" bet={bet} disabled={bet.busy} />
          <Segmented label="Risk" value={risk} onChange={setRisk} options={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }]} />
          <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">Rows
            <select value={rows} onChange={(e) => setRows(Number(e.target.value))} className="h-12 rounded-input border border-subtle bg-canvas/70 px-3 text-sm font-semibold text-ink">
              {[8, 9, 10, 11, 12, 13, 14, 15, 16].map((r) => <option key={r}>{r}</option>)}
            </select>
          </label>
          <BetError error={bet.error} />
          <PlaceButton bet={bet} label="Drop ball" settled={!shown || done} onClick={play} />
        </div>
      }>
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto w-full max-w-[720px]" role="img" aria-label={shown && done ? `Ball path ${path!.join('')}, bucket ${bucket}` : 'Plinko board'}>
        {Array.from({ length: rows }, (_, r) => Array.from({ length: r + 3 }, (_, i) => (
          <circle key={`${r}-${i}`} cx={W / 2 + (i - (r + 2) / 2) * gap} cy={(r + 1) * rowH} r={rows > 12 ? 3.6 : 4.6} fill="#fff" />
        )))}
        {points.length > 1 && (
          <motion.circle key={shown!.id} r={Math.min(11, gap * 0.27)} fill="var(--color-accent)" stroke="#ffd9ad" strokeWidth={2}
            initial={{ cx: points[0]![0], cy: points[0]![1] }}
            animate={{ cx: points.map((p) => p[0]), cy: points.map((p) => p[1]) }}
            transition={still ? { duration: 0 } : { duration: ms / 1000, times: points.map((_, i) => i / (points.length - 1)), cx: { duration: ms / 1000, ease: 'linear' }, cy: { duration: ms / 1000, ease: 'easeIn' } }} />
        )}
        {table.map((m, k) => {
          const x = W / 2 + (k - rows / 2) * gap;
          const hit = done && bucket === k;
          const heat = Math.abs(k - rows / 2) / (rows / 2);
          return (
            <g key={k} style={{ transform: hit ? 'translateY(6px)' : undefined, transition: 'transform 160ms' }}>
              <rect x={x - gap / 2 + 1.5} y={H - 41} width={gap - 3} height={32} rx={7} fill={`color-mix(in oklab, #ff2f5e ${heat * 100}%, #ffc93d)`} style={{ filter: 'brightness(0.6)' }} />
              <rect x={x - gap / 2 + 1.5} y={H - 44} width={gap - 3} height={31} rx={7} fill={hit ? '#fff' : `color-mix(in oklab, #ff2f5e ${heat * 100}%, #ffc93d)`} />
              <text x={x} y={H - 24.5} textAnchor="middle" fill="#1c0a02" fontWeight={800} fontSize={rows > 13 ? 10 : rows > 10 ? 12 : 14}>{m}</text>
            </g>
          );
        })}
      </svg>
      <div className="mt-4 min-h-9" aria-live="polite">
        {!shown ? <Outcome tone="idle">Pick a risk level and drop the ball</Outcome> : !done ? null : (
          <Outcome runKey={shown.id} tone={BigInt(shown.payout) > BigInt(shown.stake) ? 'win' : 'push'}>
            {BigInt(shown.payout) > BigInt(shown.stake) ? 'You won' : 'Returned'} {shown.multiplier?.toFixed(2)}×{shown.outcome?.capped ? ' (capped at the max win)' : ''}
          </Outcome>
        )}
      </div>
    </GamePage>
  );
}
