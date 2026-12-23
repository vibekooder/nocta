'use client';

import { Input, cn } from '@nocta/ui';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { Round } from '@/lib/games';
import { Art } from '../game-art';
import { BetError, GamePage, Outcome, PlaceButton, StakeInputs, useBet, useCountTo } from './kit';

export function LimboGame() {
  const bet = useBet('limbo');
  const [target, setTarget] = useState('2');
  const [last, setLast] = useState<Round | null>(null);
  const edge = bet.info?.houseEdge ?? 0.01;
  const t = Number(target);
  const valid = /^\d+(\.\d{1,2})?$/.test(target) && t >= 1.01 && t <= 1_000_000;
  const result = last?.outcome?.result as number | undefined;
  const { shown, done } = useCountTo(result, last?.id, { from: 1, ms: 700 });
  const win = Boolean(last?.outcome?.win);
  const play = () => bet.run((key) => api<Round>('/v1/games/limbo/bet', { body: { currency: bet.currency, amount: bet.amount, target: t }, idempotencyKey: key })).then((r) => r && setLast(r));

  return (
    <GamePage bet={bet} title="Limbo" blurb="Choose a target multiplier. If the result lands at or above it, you win your stake times the target."
      controls={
        <div className="flex flex-col gap-4">
          <StakeInputs auto="full" bet={bet} disabled={bet.busy} />
          <Input label="Target multiplier" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value.trim())}
            error={valid ? undefined : 'Enter 1.01 to 1,000,000 with at most 2 decimals'} className="font-mono" />
          <div className="rounded-input bg-canvas/50 p-3 text-sm font-semibold"><div className="text-xs text-ink-3">Win chance</div><div className="font-mono">{valid ? ((100 * (1 - edge)) / t).toFixed(4) : '–'}%</div></div>
          <BetError error={bet.error} />
          <PlaceButton bet={bet} disabled={!valid} settled={!last || done} onClick={play} />
        </div>
      }>
      <Art name="rocket" eager className={cn('absolute left-1/2 top-1/2 -z-10 size-80 -translate-x-1/2 -translate-y-1/2 opacity-30 transition-transform duration-700 md:size-[460px]', last && !done && '-translate-y-[62%] translate-x-[-38%] opacity-60')} />
      <div className="text-center" aria-live="polite">
        <div className={cn('font-display text-[clamp(52px,9vw,120px)] font-black leading-none tracking-[-0.06em] tabular', !done ? 'text-ink' : win ? 'text-positive' : 'text-negative')}>
          {(shown ?? 1).toFixed(2)}×
        </div>
        <div className="mt-6"><Outcome runKey={done ? last?.id : undefined} tone={!done ? 'idle' : win ? 'win' : 'lose'}>
          {result === undefined ? `Target ${valid ? t.toFixed(2) : '–'}×` : !done ? 'Launching' : win ? `Landed above ${Number(last!.params.target).toFixed(2)}×, you win` : `Needed ${Number(last!.params.target).toFixed(2)}×`}
        </Outcome></div>
      </div>
    </GamePage>
  );
}
