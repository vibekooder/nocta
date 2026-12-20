'use client';

import { diceMultiplier } from '@nocta/fair';
import { cn } from '@nocta/ui';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { Round } from '@/lib/games';
import { BetError, GamePage, PlaceButton, Segmented, StakeInputs, useBet } from './kit';

export function DiceGame() {
  const bet = useBet('dice');
  const [target, setTarget] = useState(50);
  const [direction, setDirection] = useState<'over' | 'under'>('over');
  const [last, setLast] = useState<Round | null>(null);
  const edge = bet.info?.houseEdge ?? 0.01;
  const chance = direction === 'over' ? 100 - target : target;
  const mult = diceMultiplier({ target, direction }, edge);
  const roll = last?.outcome?.roll as number | undefined;
  const win = last?.outcome?.win as boolean | undefined;

  const play = () => bet.run((key) => api<Round>('/v1/games/dice/bet', { body: { currency: bet.currency, amount: bet.amount, target, direction }, idempotencyKey: key })).then((r) => r && setLast(r));

  return (
    <GamePage bet={bet} title="Dice" blurb="Pick a target from 2 to 98 and roll over or under it. The roll is a number from 0.00 to 100.00."
      controls={
        <div className="flex flex-col gap-4">
          <StakeInputs bet={bet} disabled={bet.busy} />
          <Segmented label="Roll" value={direction} onChange={setDirection} options={[{ value: 'under', label: 'Under' }, { value: 'over', label: 'Over' }]} />
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div><div className="text-xs text-ink-3">Win chance</div><div className="font-mono">{chance.toFixed(2)}%</div></div>
            <div><div className="text-xs text-ink-3">Payout</div><div className="font-mono">{mult.toFixed(2)}×</div></div>
          </div>
          <BetError error={bet.error} />
          <PlaceButton bet={bet} label="Roll dice" onClick={play} />
        </div>
      }>
      <div className="flex min-h-72 flex-col justify-center gap-10">
        <div className="text-center" aria-live="polite">
          <div className={cn('font-mono text-6xl tabular transition-colors', roll === undefined ? 'text-ink-3' : win ? 'text-positive' : 'text-negative')}>
            {roll === undefined ? '–' : roll.toFixed(2)}
          </div>
          <div className="mt-2 text-sm text-ink-2">{roll === undefined ? 'Roll to play' : win ? `You won ${last!.multiplier?.toFixed(2)}×` : 'No win this time'}</div>
        </div>
        <div>
          <div className="relative h-3 rounded-full" style={{ background: direction === 'over'
            ? `linear-gradient(90deg, var(--color-negative) ${target}%, var(--color-positive) ${target}%)`
            : `linear-gradient(90deg, var(--color-positive) ${target}%, var(--color-negative) ${target}%)` }}>
            {roll !== undefined && <div className="absolute -top-2 h-7 w-1 -translate-x-1/2 rounded bg-ink transition-[left] duration-300" style={{ left: `${roll}%` }} aria-hidden />}
          </div>
          <input type="range" min={2} max={98} step={0.5} value={target} onChange={(e) => setTarget(Number(e.target.value))} disabled={bet.busy}
            aria-label="Target" className="mt-4 w-full accent-[var(--color-accent)]" />
          <div className="mt-1 flex justify-between font-mono text-xs text-ink-3"><span>0</span><span className="text-ink">Target {target.toFixed(2)}</span><span>100</span></div>
        </div>
      </div>
    </GamePage>
  );
}
