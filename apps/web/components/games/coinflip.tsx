'use client';

import { cn } from '@nocta/ui';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { Round } from '@/lib/games';
import { BetError, GamePage, PlaceButton, Segmented, StakeInputs, useBet } from './kit';

export function CoinflipGame() {
  const bet = useBet('coinflip');
  const [side, setSide] = useState<'heads' | 'tails'>('heads');
  const [last, setLast] = useState<Round | null>(null);
  const edge = bet.info?.houseEdge ?? 0.01;
  const landed = last?.outcome?.side as string | undefined;
  const play = () => bet.run((key) => api<Round>('/v1/games/coinflip/bet', { body: { currency: bet.currency, amount: bet.amount, side }, idempotencyKey: key })).then((r) => r && setLast(r));
  return (
    <GamePage bet={bet} title="Coinflip" blurb={`Call heads or tails. A correct call pays ${(2 * (1 - edge)).toFixed(2)}×.`}
      controls={
        <div className="flex flex-col gap-4">
          <StakeInputs bet={bet} disabled={bet.busy} />
          <Segmented label="Your call" value={side} onChange={setSide} options={[{ value: 'heads', label: 'Heads' }, { value: 'tails', label: 'Tails' }]} />
          <BetError error={bet.error} />
          <PlaceButton bet={bet} label="Flip coin" onClick={play} />
        </div>
      }>
      <div className="grid min-h-72 place-items-center" aria-live="polite">
        <div className="text-center">
          <div className={cn('mx-auto grid size-40 place-items-center rounded-full border-4 font-display text-2xl font-semibold capitalize transition-colors',
            !landed ? 'border-strong text-ink-3' : landed === 'heads' ? 'border-accent bg-accent/15 text-accent' : 'border-ink-2 bg-overlay text-ink')}>
            {landed ?? '?'}
          </div>
          <div className="mt-4 text-sm text-ink-2">{!landed ? 'Flip to play' : last?.outcome?.win ? `You called it. ${last.multiplier?.toFixed(2)}×` : 'Wrong call this time'}</div>
        </div>
      </div>
    </GamePage>
  );
}
