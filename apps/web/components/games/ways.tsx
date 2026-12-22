'use client';

import {
  WAYS_BUY_PRICE, WAYS_FREE_SPINS, WAYS_MAX_WIN, WAYS_MOON, WAYS_PAYS, WAYS_REELS, WAYS_RETRIGGER_SPINS, WAYS_ROWS, WAYS_SYMBOLS, WAYS_TRIGGER, WAYS_WILD, type WaysSpin,
} from '@nocta/fair';
import { useMemo } from 'react';
import { api } from '@/lib/api';
import type { Round } from '@/lib/games';
import { Art } from '../game-art';
import { GamePage, useBet } from './kit';
import { newCells, PayTable, SlotBoard, SlotControls, SlotHud, SlotOutcome, useSlot, type SlotFrame } from './slot-kit';

const NAMES = ['Key', 'Star', 'Mouse', 'Milk', 'Lantern', 'Bell', 'Gem', 'Crown'];
const isWild = (v: number) => v >= WAYS_WILD && v < WAYS_MOON;

function render(v: number) {
  if (v === WAYS_MOON) return <Art name="moon" eager className="size-full" />;
  if (!isWild(v)) return <Art name={WAYS_SYMBOLS[v]!} eager className="size-full" />;
  return <span className="relative size-full"><Art name="cat" eager className="size-full" />{v > WAYS_WILD && <b className="absolute bottom-0 right-0 rounded-full bg-accent px-[0.45em] py-[0.1em] font-display text-[clamp(10px,1.8vw,18px)] font-black text-accent-ink">{v - WAYS_WILD + 1}×</b>}</span>;
}

function toFrames(r: Round): SlotFrame[] {
  const frames: SlotFrame[] = [];
  const spins = r.outcome!.spins as WaysSpin[];
  let won = 0;
  let played = 0;
  let total = r.params.buy ? WAYS_FREE_SPINS : 0;
  for (const s of spins) {
    if (s.free) played++;
    const free = s.free ? `${played} of ${total}` : undefined;
    const cells = newCells(s.grid);
    frames.push({ cells, won, free, fresh: true, ms: 850 });
    won += s.total;
    if (s.wins.length) {
      const hits = new Set(s.grid.flatMap((v, i) => (s.wins.some((w) => Math.floor(i / WAYS_ROWS) < w.reels && (v === w.symbol || isWild(v))) ? [i] : [])));
      frames.push({ cells, hits, won, free, ms: 900 });
    }
    if (s.awarded) {
      total += s.awarded;
      frames.push({ cells, hits: new Set(s.grid.flatMap((v, i) => (v === WAYS_MOON ? [i] : []))), won, free, ms: 900 }, { cells, won, free, banner: s.free ? `+${s.awarded} free spins` : `${s.awarded} free spins`, ms: 1500 });
    }
  }
  return frames;
}

export function WaysGame() {
  const bet = useBet('ways', { topMultiple: WAYS_MAX_WIN });
  const slot = useSlot(bet, toFrames);
  const idle = useMemo(() => [0, 7, 4, 2, 5, WAYS_WILD, 1, 6, WAYS_MOON, 3, 7, 0, 2, 4, WAYS_WILD, 5, 6, 1, 3, 7].map((value, i) => ({ id: -1 - i, value })), []);
  const go = (buy: boolean) => slot.play((key) => api<Round>('/v1/games/slot/ways/bet', { body: { currency: bet.currency, amount: bet.amount, buy }, idempotencyKey: key }));
  return (
    <GamePage bet={bet} title="Rooftop Ways" blurb="No lines here: matching symbols on neighbouring reels pay in every combination, 1,024 in all. Three moons open free spins where wild cats count two or three times."
      controls={<SlotControls bet={bet} slot={slot} onSpin={() => go(false)} onBuy={() => go(true)} price={WAYS_BUY_PRICE} bonus={`${WAYS_FREE_SPINS} free spins`} />}
      note={
        <PayTable title="Pays and rules" heads={['3', '4', '5']} rows={WAYS_PAYS.map((pays, i) => ({ key: WAYS_SYMBOLS[i]!, icon: <Art name={WAYS_SYMBOLS[i]!} />, name: NAMES[i]!, pays })).reverse()}>
          <p>A symbol on three or more reels in a row from the left pays the amount shown for each way through it. Two bells on one reel and three on the next make six ways.</p>
          <p><b className="text-ink">The cat</b> is wild and lands on the three middle reels.</p>
          <p><b className="text-ink">Free spins:</b> {WAYS_TRIGGER} or more moons give {WAYS_FREE_SPINS}. There each cat counts as 2 or 3 symbols, and three more moons add {WAYS_RETRIGGER_SPINS} spins.</p>
          <p><b className="text-ink">Maximum win</b> is {WAYS_MAX_WIN.toLocaleString('en-US')}× the bet. The return of about 96% is a simulated long-run average.</p>
        </PayTable>
      }>
      <div className="mx-auto w-full max-w-[700px]">
        <SlotHud bet={bet} slot={slot} idle="Ready to spin" />
        <SlotBoard cells={slot.frame?.cells ?? idle} frame={slot.frame} cols={WAYS_REELS} rows={WAYS_ROWS} render={render} label="Rooftop Ways reels" />
        <SlotOutcome bet={bet} slot={slot} />
      </div>
    </GamePage>
  );
}
