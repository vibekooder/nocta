'use client';

import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { Round } from '@/lib/games';
import { Art } from '../game-art';
import { BetError, GamePage, Outcome, PlaceButton, Segmented, StakeInputs, useBet, useSettled } from './kit';

export function CoinflipGame() {
  const bet = useBet('coinflip');
  const [side, setSide] = useState<'heads' | 'tails'>('heads');
  const [last, setLast] = useState<Round | null>(null);
  const edge = bet.info?.houseEdge ?? 0.01;
  const turn = useRef(0);
  const done = useSettled(last?.id, 1500);
  const landed = last?.outcome?.side as string | undefined;
  const play = () => bet.run((key) => api<Round>('/v1/games/coinflip/bet', { body: { currency: bet.currency, amount: bet.amount, side }, idempotencyKey: key })).then((r) => {
    if (!r) return;
    // Always turn forward: several full spins, ending on the side the server returned.
    const want = r.outcome?.side === 'tails' ? 180 : 0;
    turn.current += 1440 + ((want - (turn.current % 360) + 360) % 360);
    setLast(r);
  });
  return (
    <GamePage bet={bet} title="Coinflip" blurb={`Call heads or tails. A correct call pays ${(2 * (1 - edge)).toFixed(2)}×.`}
      controls={
        <div className="flex flex-col gap-4">
          <StakeInputs auto="full" bet={bet} disabled={bet.busy} />
          <Segmented label="Your call" value={side} onChange={setSide} options={[{ value: 'heads', label: 'Heads' }, { value: 'tails', label: 'Tails' }]} />
          <BetError error={bet.error} />
          <PlaceButton bet={bet} label="Flip coin" settled={!last || done} onClick={play} />
        </div>
      }>
      <div className="grid place-items-center gap-6 [perspective:1100px]" aria-live="polite">
        <div className="relative size-56 transition-transform duration-[1500ms] ease-[cubic-bezier(0.2,0.7,0.2,1)] [transform-style:preserve-3d] md:size-80" style={{ transform: `rotateY(${turn.current}deg)` }}>
          <Art name="heads" eager className="absolute inset-0 size-full scale-125 [backface-visibility:hidden]" />
          <Art name="tails" eager className="absolute inset-0 size-full scale-125 [backface-visibility:hidden] [transform:rotateY(180deg)]" />
        </div>
        <Outcome runKey={done ? last?.id : undefined} tone={!done ? 'idle' : last?.outcome?.win ? 'win' : 'lose'}>
          {!landed ? 'The cat is heads, the paw is tails' : !done ? 'Flipping' : last?.outcome?.win ? `${landed === 'heads' ? 'Heads' : 'Tails'}, you won ${last.multiplier?.toFixed(2)}×` : `${landed === 'heads' ? 'Heads' : 'Tails'}, wrong call this time`}
        </Outcome>
      </div>
    </GamePage>
  );
}
