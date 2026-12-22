'use client';

import { TRIPLE_BOOSTS, TRIPLE_LINES, TRIPLE_MAX_WIN, TRIPLE_PAYS, TRIPLE_REELS, TRIPLE_ROWS, TRIPLE_SYMBOLS, TRIPLE_WILD, type TripleSpin } from '@nocta/fair';
import { useMemo } from 'react';
import { api } from '@/lib/api';
import type { Round } from '@/lib/games';
import { Art, type ArtName } from '../game-art';
import { GamePage, useBet } from './kit';
import { newCells, PayTable, SlotBoard, SlotControls, SlotHud, SlotOutcome, useSlot, type SlotFrame } from './slot-kit';

const NAMES = ['Lemon', 'Milk', 'Bell', 'Seven', 'Gem', 'Crown', 'Paw (wild)'];
const artOf = (v: number): ArtName => (v === TRIPLE_WILD ? 'paw' : TRIPLE_SYMBOLS[v]!);
const render = (v: number) => <Art name={artOf(v)} eager className="size-full" />;

function toFrames(r: Round): SlotFrame[] {
  const spin = (r.outcome!.spins as TripleSpin[])[0]!;
  const cells = newCells(spin.grid);
  const frames: SlotFrame[] = [{ cells, won: 0, fresh: true, ms: 800 }];
  if (!spin.wins.length) return frames;
  const hits = new Set(spin.wins.flatMap((w) => TRIPLE_LINES[w.line]!.map((row, reel) => reel * TRIPLE_ROWS + row)));
  const plain = spin.wins.reduce((a, w) => a + w.pay, 0);
  if (spin.boost > 1) frames.push({ cells, hits, won: plain, ms: 1000 }, { cells, won: plain, banner: `Full board! ${spin.boost}×`, multiplier: spin.boost, ms: 1700 });
  frames.push({ cells, hits, won: spin.total, multiplier: spin.boost, ms: 400 });
  return frames;
}

export function TripleGame() {
  const bet = useBet('triple', { topMultiple: TRIPLE_MAX_WIN });
  const slot = useSlot(bet, toFrames);
  const idle = useMemo(() => [2, 5, 0, 3, TRIPLE_WILD, 3, 1, 4, 2].map((value, i) => ({ id: -1 - i, value })), []);
  const go = () => slot.play((key) => api<Round>('/v1/games/slot/triple/bet', { body: { currency: bet.currency, amount: bet.amount }, idempotencyKey: key }));
  return (
    <GamePage bet={bet} title="Triple Paw" blurb="Three reels and five lines, the classic way. Tall stacks can fill the whole board, and a full board multiplies the win up to 10×."
      controls={<SlotControls bet={bet} slot={slot} onSpin={go} />}
      note={
        <PayTable title="Pays and rules" heads={['3 in a line']} rows={TRIPLE_PAYS.map((p, i) => ({ key: String(i), icon: <Art name={artOf(i)} />, name: NAMES[i]!, pays: [p] })).reverse()}>
          <p>Three matching symbols on a row or a diagonal pay the amount shown, as a multiple of the bet. The bet covers all five lines.</p>
          <p><b className="text-ink">The paw</b> is wild and stands in for every symbol.</p>
          <p><b className="text-ink">Stacks:</b> a reel can land as one tall stack of a single symbol.</p>
          <p><b className="text-ink">Full board:</b> when all nine symbols match, the win is multiplied by {TRIPLE_BOOSTS.slice(0, -1).join(', ')} or {TRIPLE_BOOSTS.at(-1)}.</p>
          <p><b className="text-ink">Maximum win</b> is {TRIPLE_MAX_WIN.toLocaleString('en-US')}× the bet. The return of about 96% is a simulated long-run average.</p>
        </PayTable>
      }>
      <div className="mx-auto w-full max-w-[440px]">
        <SlotHud bet={bet} slot={slot} idle="Ready to spin" multiplierLabel="Boost" />
        <SlotBoard cells={slot.frame?.cells ?? idle} frame={slot.frame} cols={TRIPLE_REELS} rows={TRIPLE_ROWS} render={render} label="Triple Paw reels" />
        <SlotOutcome bet={bet} slot={slot} />
      </div>
    </GamePage>
  );
}
