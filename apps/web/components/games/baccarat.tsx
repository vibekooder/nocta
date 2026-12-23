'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import type { Round } from '@/lib/games';
import { Art } from '../game-art';
import { BetError, GamePage, Outcome, PlaceButton, Segmented, StakeInputs, useBet, useSettled } from './kit';
import { Hand, type CardView } from './playing-card';

export function BaccaratGame() {
  const bet = useBet('baccarat');
  const [side, setSide] = useState<'player' | 'banker' | 'tie'>('banker');
  const [last, setLast] = useState<Round | null>(null);
  const done = useSettled(last?.id, 1400);
  const o = last?.outcome as { player: CardView[]; banker: CardView[]; playerTotal: number; bankerTotal: number; winner: string } | undefined;
  const play = () => bet.run((key) => api<Round>('/v1/games/baccarat/bet', { body: { currency: bet.currency, amount: bet.amount, side }, idempotencyKey: key })).then((r) => r && setLast(r));
  return (
    <GamePage bet={bet} title="Baccarat" blurb="Punto banco with standard drawing rules. Player pays 2×, banker 1.95×, tie 9×. Player and banker bets push on a tie."
      controls={
        <div className="flex flex-col gap-4">
          <StakeInputs auto="full" bet={bet} disabled={bet.busy} />
          <Segmented label="Bet on" value={side} onChange={setSide} options={[{ value: 'player', label: 'Player 2×' }, { value: 'banker', label: 'Banker 1.95×' }, { value: 'tie', label: 'Tie 9×' }]} />
          <BetError error={bet.error} />
          <PlaceButton bet={bet} label="Deal" settled={!last || done} onClick={play} />
        </div>
      }>
      <div className="flex flex-col items-center justify-center gap-8" aria-live="polite">
        {!o ? (
          <>
            <Art name="baccarat" eager className="size-60 md:size-80" />
            <Outcome tone="idle">Choose a side and deal</Outcome>
          </>
        ) : (
          <>
            <div className="grid w-full grid-cols-2 gap-3 md:gap-8">
              <Hand key={`p${last!.id}`} label="Player" cards={o.player} total={o.playerTotal} />
              <Hand key={`b${last!.id}`} label="Banker" cards={o.banker} total={o.bankerTotal} />
            </div>
            <Outcome runKey={last!.id} tone={BigInt(last!.payout) > BigInt(last!.stake) ? 'win' : BigInt(last!.payout) === BigInt(last!.stake) ? 'push' : 'lose'}>
              {o.winner === 'tie' ? 'Tie' : o.winner === 'player' ? 'Player wins' : 'Banker wins'}, {BigInt(last!.payout) > BigInt(last!.stake) ? `you won ${last!.multiplier?.toFixed(2)}×` : BigInt(last!.payout) === BigInt(last!.stake) ? 'your stake is returned' : 'you lost this hand'}
            </Outcome>
          </>
        )}
      </div>
    </GamePage>
  );
}
