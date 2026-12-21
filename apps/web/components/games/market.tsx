'use client';

import {
  MARKET_BELL, MARKET_BELL_PAYS, MARKET_BUY_PRICE, MARKET_COLS, MARKET_FREE_SPINS, MARKET_LANTERN, MARKET_MAX_WIN, MARKET_PAYS, MARKET_ROWS, MARKET_SYMBOLS, type MarketSpin,
} from '@nocta/fair';
import { useMemo } from 'react';
import { api } from '@/lib/api';
import type { Round } from '@/lib/games';
import { Art, type ArtName } from '../game-art';
import { GamePage, useBet } from './kit';
import { newCells, PayTable, SlotBoard, SlotControls, SlotHud, SlotOutcome, tumble, useSlot, type SlotFrame } from './slot-kit';

const NAMES = ['Lemon', 'Milk', 'Sardines', 'Shell', 'Sushi', 'Fish', 'Crab', 'Crown'];
const IDLE = [5, 0, 7, 3, 2, 1, 4, 6, 0, 5, 3, 7, MARKET_BELL, 1, 4, 6, 2, 5, MARKET_LANTERN + 25, 0, 1, 4, 3, 7, 2, 0, 6, 5, 1, 3];

function toFrames(r: Round): SlotFrame[] {
  const spins = r.outcome!.spins as MarketSpin[];
  const frames: SlotFrame[] = [];
  let won = 0;
  let lit = 1;
  let played = 0;
  let total = r.params.buy ? MARKET_FREE_SPINS : 0;
  if (r.params.buy) frames.push({ cells: newCells(IDLE), won: 0, banner: `${MARKET_FREE_SPINS} free spins`, ms: 1300 });
  for (const spin of spins) {
    if (spin.free) played++;
    const free = spin.free ? `${played} of ${total}` : undefined;
    let cells = newCells(spin.steps[0]!.grid);
    let shown = won;
    spin.steps.forEach((step, i) => {
      frames.push({ cells, won: shown, multiplier: lit, free, fresh: i === 0, ms: i === 0 ? 720 : 420 });
      if (step.wins.length === 0) return;
      const symbols = new Set(step.wins.map((w) => w.symbol));
      const hits = new Set(step.grid.flatMap((c, k) => (symbols.has(c) ? [k] : [])));
      shown += step.wins.reduce((a, w) => a + w.pay, 0);
      frames.push({ cells, hits, won: shown, multiplier: lit, free, ms: 620 });
      cells = tumble(cells, hits, spin.steps[i + 1]!.grid, MARKET_ROWS);
    });
    const end = spin.steps.at(-1)!.grid;
    const lanterns = new Set(end.flatMap((c, k) => (c > MARKET_LANTERN ? [k] : [])));
    won += spin.total;
    // Base-game lanterns only matter when something paid; in free spins every lantern stays lit.
    if (lanterns.size && (spin.free || spin.win > 0)) frames.push({ cells, hits: lanterns, won, multiplier: spin.multiplier, free, ms: 900 });
    else if (won !== shown) frames.push({ cells, won, multiplier: spin.multiplier, free, ms: 500 });
    lit = spin.free ? spin.multiplier : 1;
    if (spin.awarded) {
      const bells = new Set(end.flatMap((c, k) => (c === MARKET_BELL ? [k] : [])));
      frames.push({ cells, hits: bells, won, multiplier: lit, free, ms: 900 });
      total += spin.awarded;
      frames.push({ cells, won, multiplier: lit, free, banner: spin.free ? `+${spin.awarded} free spins` : `${spin.awarded} free spins`, ms: 1300 });
    }
    frames.push({ cells, won, multiplier: spin.free ? lit : spin.win > 0 ? spin.multiplier : 1, free, ms: 250 });
  }
  return frames;
}

const render = (value: number) => {
  if (value > MARKET_LANTERN) {
    return <><Art name="lantern" eager className="size-full" /><span className="absolute inset-x-0 top-[47%] -translate-y-1/2 text-center font-display text-[clamp(10px,2.1vw,22px)] font-black tracking-[-0.05em] text-white [text-shadow:0_0_4px_#5a0d00,0_2px_0_#5a0d00]">{value - MARKET_LANTERN}×</span></>;
  }
  return <Art name={(value === MARKET_BELL ? 'bell' : MARKET_SYMBOLS[value]!) as ArtName} eager className="size-full" />;
};

export function MarketGame() {
  const bet = useBet('market', { topMultiple: MARKET_MAX_WIN });
  const slot = useSlot(bet, toFrames);
  const idle = useMemo(() => IDLE.map((value, i) => ({ id: -1 - i, value })), []);
  const go = (buy: boolean) => slot.play((key) => api<Round>('/v1/games/market/bet', { body: { currency: bet.currency, amount: bet.amount, buy }, idempotencyKey: key }));

  return (
    <GamePage bet={bet} title="Midnight Market" blurb="Eight or more of a symbol anywhere on the board pay. Paying symbols vanish and new ones tumble in. Lanterns multiply the win."
      controls={<SlotControls bet={bet} slot={slot} onSpin={() => go(false)} onBuy={() => go(true)} price={MARKET_BUY_PRICE} bonus={`${MARKET_FREE_SPINS} free spins`} />}
      note={
        <PayTable title="Pays and rules" heads={['8 to 9', '10 to 11', '12 or more']} rows={MARKET_PAYS.map((pays, i) => ({ key: MARKET_SYMBOLS[i]!, icon: <Art name={MARKET_SYMBOLS[i] as ArtName} />, name: NAMES[i]!, pays })).reverse()}>
          <p><b className="text-ink">Lanterns</b> show 2× to 250×. After the last tumble, every lantern on the board is added up and multiplies the spin’s win.</p>
          <p><b className="text-ink">Bells:</b> 4, 5 or 6 anywhere pay {MARKET_BELL_PAYS.map((p) => `${p / 100}×`).join(', ')} and start {MARKET_FREE_SPINS} free spins. In free spins, lanterns stay lit: each one that lands adds to a multiplier that covers every later win. Three bells add 3 spins, up to 30 in all.</p>
          <p><b className="text-ink">Maximum win</b> is {MARKET_MAX_WIN.toLocaleString('en-US')}× the bet. The round ends when it is reached.</p>
          <p>Pays are multiples of the bet. The return of about 96% was measured over millions of simulated rounds and is a long-run average, not a forecast for one session. It is about the same with bought free spins.</p>
        </PayTable>
      }>
      <div className="mx-auto w-full max-w-[680px]">
        <SlotHud bet={bet} slot={slot} idle="Ready to spin" multiplierLabel="Lanterns" />
        <SlotBoard cells={slot.frame?.cells ?? idle} frame={slot.frame} cols={MARKET_COLS} rows={MARKET_ROWS} render={render} label="Midnight Market board" />
        <SlotOutcome bet={bet} slot={slot} />
      </div>
    </GamePage>
  );
}
