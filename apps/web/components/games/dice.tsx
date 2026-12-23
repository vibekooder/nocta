'use client';

import { diceMultiplier } from '@nocta/fair';
import { cn } from '@nocta/ui';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { Round } from '@/lib/games';
import { Art } from '../game-art';
import { BetError, GamePage, Outcome, PlaceButton, Segmented, StakeInputs, useBet, useCountTo } from './kit';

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

  const { shown, done } = useCountTo(roll, last?.id, { from: 50, ms: 550 });

  const play = () => bet.run((key) => api<Round>('/v1/games/dice/bet', { body: { currency: bet.currency, amount: bet.amount, target, direction }, idempotencyKey: key })).then((r) => r && setLast(r));

  return (
    <GamePage bet={bet} title="Dice" blurb="Pick a target from 2 to 98 and roll over or under it. The roll is a number from 0.00 to 100.00."
      controls={
        <div className="flex flex-col gap-4">
          <StakeInputs auto="full" bet={bet} disabled={bet.busy} />
          <Segmented label="Roll" value={direction} onChange={setDirection} options={[{ value: 'under', label: 'Under' }, { value: 'over', label: 'Over' }]} />
          <div className="grid grid-cols-2 gap-3 rounded-input bg-canvas/50 p-3 text-sm font-semibold">
            <div><div className="text-xs text-ink-3">Win chance</div><div className="font-mono">{chance.toFixed(2)}%</div></div>
            <div><div className="text-xs text-ink-3">Payout</div><div className="font-mono">{mult.toFixed(2)}×</div></div>
          </div>
          <BetError error={bet.error} />
          <PlaceButton bet={bet} label="Roll dice" settled={!last || done} onClick={play} />
        </div>
      }>
      <Art name="dice" eager className="absolute left-1/2 top-0 -z-10 size-72 -translate-x-1/2 opacity-25 md:size-[380px]" />
      <div className="flex flex-col gap-10 md:gap-16">
        <div className="text-center" aria-live="polite">
          <div className={cn('font-display text-6xl font-black tracking-[-0.05em] tabular md:text-8xl', !done ? 'text-ink' : win ? 'text-positive' : 'text-negative')}>
            {shown === undefined ? target.toFixed(2) : shown.toFixed(2)}
          </div>
          <div className="mt-4"><Outcome runKey={done ? last?.id : undefined} tone={!done ? 'idle' : win ? 'win' : 'lose'}>{roll === undefined ? `Roll ${direction} ${target.toFixed(2)} to win` : !done ? 'Rolling' : win ? `You won ${last!.multiplier?.toFixed(2)}×` : 'No win this time'}</Outcome></div>
        </div>
        <div className="mx-auto w-full max-w-2xl">
          <div className="rounded-full bg-overlay p-3 shadow-[inset_0_1px_0_rgb(255_255_255/0.08),0_20px_40px_-20px_#000]">
            <div className="relative h-4 rounded-full bg-canvas">
              <div className="absolute inset-1 rounded-full" style={{ background: direction === 'over'
                ? `linear-gradient(90deg, var(--color-negative) ${target}%, var(--color-positive) ${target}%)`
                : `linear-gradient(90deg, var(--color-positive) ${target}%, var(--color-negative) ${target}%)` }} />
              {shown !== undefined && (
                <div className="absolute -top-14 -translate-x-1/2" style={{ left: `${shown}%` }} aria-hidden>
                  <div className={cn('rounded-[10px] px-2.5 py-1.5 text-sm font-bold tabular', done ? win ? 'bg-positive text-[#00281a]' : 'bg-negative text-white' : 'bg-white text-canvas')}>{shown.toFixed(2)}</div>
                  <div className={cn('mx-auto h-9 w-1 rounded-b', done ? win ? 'bg-positive' : 'bg-negative' : 'bg-white')} />
                </div>
              )}
              <input type="range" min={2} max={98} step={0.5} value={target} onChange={(e) => setTarget(Number(e.target.value))} disabled={bet.busy}
                aria-label="Target" className="slider-key absolute inset-y-0 left-[calc(2%-17px)] w-[calc(96%+34px)]" />
            </div>
          </div>
          <div className="mt-3 flex justify-between px-3 text-xs font-semibold tabular text-ink-3"><span>0</span><span>25</span><span>50</span><span>75</span><span>100</span></div>
          <p className="mt-2 text-center text-sm text-ink-2">Target <b className="font-semibold text-ink tabular">{target.toFixed(2)}</b></p>
        </div>
      </div>
    </GamePage>
  );
}
