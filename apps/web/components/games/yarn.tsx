'use client';

import {
  YARN_BANDS, YARN_BUY_PRICE, YARN_CHAIN, YARN_COLOURS, YARN_FREE_SPINS, YARN_MAX_WIN, YARN_PAW, YARN_PAYS, YARN_SIZE, YARN_WILD, type YarnSpin,
} from '@nocta/fair';
import { useMemo } from 'react';
import { api } from '@/lib/api';
import type { Round } from '@/lib/games';
import { Art, type ArtName } from '../game-art';
import { GamePage, useBet } from './kit';
import { newCells, PayTable, SlotBoard, SlotControls, SlotHud, SlotOutcome, tumble, useSlot, type SlotFrame } from './slot-kit';

const IDLE = Array.from({ length: YARN_SIZE ** 2 }, (_, i) => (i === 24 ? YARN_WILD : i === 8 || i === 40 ? YARN_PAW : (i * 5 + Math.floor(i / 7) * 2) % 6));

function toFrames(r: Round): SlotFrame[] {
  const frames: SlotFrame[] = [];
  let won = 0;
  let played = 0;
  let total = r.params.buy ? YARN_FREE_SPINS : 0;
  if (r.params.buy) frames.push({ cells: newCells(IDLE), won: 0, banner: `${YARN_FREE_SPINS} free spins`, ms: 1300 });
  for (const spin of r.outcome!.spins as YarnSpin[]) {
    if (spin.free) played++;
    const free = spin.free ? `${played} of ${total}` : undefined;
    const end = won + spin.total;
    let cells = newCells(spin.steps[0]!.grid);
    spin.steps.forEach((step, i) => {
      const { multiplier } = step;
      frames.push({ cells, won, multiplier, free, fresh: i === 0, ms: i === 0 ? 760 : 420 });
      if (step.clusters.length === 0) return;
      const hits = new Set(step.clusters.flatMap((c) => c.cells));
      won = Math.min(end, won + multiplier * step.clusters.reduce((a, c) => a + c.pay, 0));
      frames.push({ cells, hits, won, multiplier, free, ms: 600 });
      cells = tumble(cells, hits, spin.steps[i + 1]!.grid, YARN_SIZE);
    });
    const { grid, multiplier } = spin.steps.at(-1)!;
    if (spin.awarded) {
      frames.push({ cells, hits: new Set(grid.flatMap((c, k) => (c === YARN_PAW ? [k] : []))), won, multiplier, free, ms: 900 });
      total += spin.awarded;
      frames.push({ cells, won, multiplier, free, banner: spin.free ? `+${spin.awarded} free spins` : `${spin.awarded} free spins`, ms: 1300 });
    }
    frames.push({ cells, won, multiplier, free, ms: 250 });
  }
  return frames;
}

const render = (value: number) => <Art name={(value === YARN_WILD ? 'cat' : value === YARN_PAW ? 'paw' : `yarn${value}`) as ArtName} eager className="size-full" />;

export function YarnGame() {
  const bet = useBet('yarn', { topMultiple: YARN_MAX_WIN });
  const slot = useSlot(bet, toFrames);
  const idle = useMemo(() => IDLE.map((value, i) => ({ id: -1 - i, value })), []);
  const go = (buy: boolean) => slot.play((key) => api<Round>('/v1/games/yarn/bet', { body: { currency: bet.currency, amount: bet.amount, buy }, idempotencyKey: key }));

  return (
    <GamePage bet={bet} title="Yarn Burst" blurb="Five or more balls of one colour touching side by side burst and pay. Every burst in a row raises the multiplier."
      controls={<SlotControls bet={bet} slot={slot} onSpin={() => go(false)} onBuy={() => go(true)} price={YARN_BUY_PRICE} bonus={`${YARN_FREE_SPINS} free spins`} />}
      note={
        <PayTable title="Pays and rules" heads={YARN_BANDS.map((b, i) => (YARN_BANDS[i + 1] === undefined ? `${b}+` : YARN_BANDS[i + 1]! - 1 > b ? `${b} to ${YARN_BANDS[i + 1]! - 1}` : `${b}`))}
          rows={YARN_PAYS.map((pays, i) => ({ key: YARN_COLOURS[i]!, icon: <Art name={`yarn${i}` as ArtName} />, name: YARN_COLOURS[i]![0]!.toUpperCase() + YARN_COLOURS[i]!.slice(1), pays })).reverse()}>
          <p><b className="text-ink">Chain:</b> bursts in a row pay {YARN_CHAIN.map((m) => `${m}×`).join(', ')}. The chain starts over with each new spin.</p>
          <p><b className="text-ink">The kitten</b> is wild and counts as every colour it touches.</p>
          <p><b className="text-ink">Paw prints:</b> three or more start {YARN_FREE_SPINS} free spins, where the chain carries on from spin to spin. Three more add 3 spins, up to 25 in all.</p>
          <p><b className="text-ink">Maximum win</b> is {YARN_MAX_WIN.toLocaleString('en-US')}× the bet. Pays are multiples of the bet. The return of about 96% is a simulated long-run average, and about the same with bought free spins.</p>
        </PayTable>
      }>
      <div className="mx-auto w-full max-w-[540px]">
        <SlotHud bet={bet} slot={slot} idle="Ready to spin" multiplierLabel="Chain" />
        <SlotBoard cells={slot.frame?.cells ?? idle} frame={slot.frame} cols={YARN_SIZE} rows={YARN_SIZE} render={render} label="Yarn Burst board" />
        <SlotOutcome bet={bet} slot={slot} />
      </div>
    </GamePage>
  );
}
