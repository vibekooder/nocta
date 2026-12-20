'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import type { Round } from '@/lib/games';
import { BetError, GamePage, PlaceButton, Segmented, StakeInputs, useBet } from './kit';
import { Hand, type CardView } from './playing-card';

export function BaccaratGame() {
  const bet = useBet('baccarat');
  const [side, setSide] = useState<'player' | 'banker' | 'tie'>('banker');
  const [last, setLast] = useState<Round | null>(null);
  const o = last?.outcome as { player: CardView[]; banker: CardView[]; playerTotal: number; bankerTotal: number; winner: string } | undefined;
  const play = () => bet.run((key) => api<Round>('/v1/games/baccarat/bet', { body: { currency: bet.currency, amount: bet.amount, side }, idempotencyKey: key })).then((r) => r && setLast(r));
  return (
    <GamePage bet={bet} title="Baccarat" blurb="Punto banco with standard drawing rules. Player pays 2×, banker 1.95×, tie 9×. Player and banker bets push on a tie."
      controls={
        <div className="flex flex-col gap-4">
          <StakeInputs bet={bet} disabled={bet.busy} />
          <Segmented label="Bet on" value={side} onChange={setSide} options={[{ value: 'player', label: 'Player 2×' }, { value: 'banker', label: 'Banker 1.95×' }, { value: 'tie', label: 'Tie 9×' }]} />
          <BetError error={bet.error} />
          <PlaceButton bet={bet} label="Deal" onClick={play} />
        </div>
      }>
      <div className="flex min-h-72 flex-col justify-center gap-6" aria-live="polite">
        {!o ? <p className="text-center text-sm text-ink-2">Choose a side and deal.</p> : (
          <>
            <div className="grid gap-6 sm:grid-cols-2">
              <Hand label="Player" cards={o.player} total={o.playerTotal} />
              <Hand label="Banker" cards={o.banker} total={o.bankerTotal} />
            </div>
            <p className="text-center text-sm">
              <span className="capitalize">{o.winner}</span> {o.winner === 'tie' ? '' : 'wins'} ·{' '}
              <span className={BigInt(last!.payout) > BigInt(last!.stake) ? 'text-positive' : BigInt(last!.payout) === BigInt(last!.stake) ? 'text-ink-2' : 'text-negative'}>
                {BigInt(last!.payout) > BigInt(last!.stake) ? `you won ${last!.multiplier?.toFixed(2)}×` : BigInt(last!.payout) === BigInt(last!.stake) ? 'your stake is returned' : 'you lost this hand'}
              </span>
            </p>
          </>
        )}
      </div>
    </GamePage>
  );
}
