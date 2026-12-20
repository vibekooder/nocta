'use client';

import { Input, cn } from '@nocta/ui';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { Round } from '@/lib/games';
import { BetError, GamePage, PlaceButton, StakeInputs, useBet } from './kit';

export function LimboGame() {
  const bet = useBet('limbo');
  const [target, setTarget] = useState('2');
  const [last, setLast] = useState<Round | null>(null);
  const edge = bet.info?.houseEdge ?? 0.01;
  const t = Number(target);
  const valid = /^\d+(\.\d{1,2})?$/.test(target) && t >= 1.01 && t <= 1_000_000;
  const result = last?.outcome?.result as number | undefined;
  const play = () => bet.run((key) => api<Round>('/v1/games/limbo/bet', { body: { currency: bet.currency, amount: bet.amount, target: t }, idempotencyKey: key })).then((r) => r && setLast(r));

  return (
    <GamePage bet={bet} title="Limbo" blurb="Choose a target multiplier. If the result lands at or above it, you win your stake times the target."
      controls={
        <div className="flex flex-col gap-4">
          <StakeInputs bet={bet} disabled={bet.busy} />
          <Input label="Target multiplier" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value.trim())}
            error={valid ? undefined : 'Enter 1.01 to 1,000,000 with at most 2 decimals'} className="font-mono" />
          <div className="text-sm"><div className="text-xs text-ink-3">Win chance</div><div className="font-mono">{valid ? ((100 * (1 - edge)) / t).toFixed(4) : '–'}%</div></div>
          <BetError error={bet.error} />
          <PlaceButton bet={bet} disabled={!valid} onClick={play} />
        </div>
      }>
      <div className="grid min-h-72 place-items-center text-center" aria-live="polite">
        <div>
          <div className={cn('font-mono text-7xl tabular', result === undefined ? 'text-ink-3' : last?.outcome?.win ? 'text-positive' : 'text-negative')}>
            {result === undefined ? '1.00×' : `${result.toFixed(2)}×`}
          </div>
          <div className="mt-3 text-sm text-ink-2">{result === undefined ? `Target ${valid ? t.toFixed(2) : '–'}×` : last?.outcome?.win ? `Landed above ${Number(last.params.target).toFixed(2)}×` : `Needed ${Number(last!.params.target).toFixed(2)}×`}</div>
        </div>
      </div>
    </GamePage>
  );
}
