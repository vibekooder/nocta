'use client';

import {
  TEMPLE_BUY_PRICE, TEMPLE_FREE_SPINS, TEMPLE_IDOL, TEMPLE_IDOL_PAYS, TEMPLE_LINES, TEMPLE_MAX_WIN, TEMPLE_PAYS, TEMPLE_REELS, TEMPLE_ROWS, TEMPLE_SYMBOLS, type TempleSpin,
} from '@nocta/fair';
import { useMemo } from 'react';
import { api } from '@/lib/api';
import type { Round } from '@/lib/games';
import { Art, type ArtName } from '../game-art';
import { GamePage, useBet } from './kit';
import { newCells, PayTable, SlotBoard, SlotControls, SlotHud, SlotOutcome, useSlot, type SlotFrame } from './slot-kit';

const NAMES = ['Urn', 'Ankh', 'Scarab', 'Pyramid', 'Gem', 'Crown'];
const artOf = (v: number): ArtName => (v === TEMPLE_IDOL ? 'idol' : TEMPLE_SYMBOLS[v]!);
const render = (v: number) => <Art name={artOf(v)} eager className="size-full" />;

function toFrames(r: Round): SlotFrame[] {
  const frames: SlotFrame[] = [];
  const spins = r.outcome!.spins as TempleSpin[];
  const symbol = r.outcome!.symbol as number | null;
  let won = 0;
  let played = 0;
  let total = 0;
  const grows = () => ({ banner: `${NAMES[symbol!]} grows`, ms: 1500 });
  if (r.params.buy) {
    total = TEMPLE_FREE_SPINS;
    frames.push({ cells: newCells(spins[0]!.grid), won: 0, fresh: true, ...grows() });
  }
  for (const s of spins) {
    if (s.free) played++;
    const free = s.free ? `${played} of ${total}` : undefined;
    const cells = newCells(s.grid);
    frames.push({ cells, won, free, fresh: true, ms: 820 });
    const lines = s.wins.reduce((a, w) => a + w.pay, 0) + s.idolPay;
    if (lines) {
      const hits = new Set(s.wins.flatMap((w) => TEMPLE_LINES[w.line]!.slice(0, w.count).map((row, reel) => reel * TEMPLE_ROWS + row)));
      if (s.idolPay) s.grid.forEach((v, i) => { if (v === TEMPLE_IDOL) hits.add(i); });
      frames.push({ cells, hits, won: Math.min(won + lines, r.outcome!.total as number), free, ms: 950 });
    }
    won += s.total;
    if (s.grown.length) {
      const filled = cells.map((c, i) => (s.grown.includes(Math.floor(i / TEMPLE_ROWS)) && c.value !== symbol ? newCells([symbol!])[0]! : c));
      frames.push({ cells: filled, hits: new Set(filled.flatMap((_, i) => (s.grown.includes(Math.floor(i / TEMPLE_ROWS)) ? [i] : []))), won, free, ms: 1300 });
    }
    if (s.awarded) {
      total += s.awarded;
      frames.push({ cells, won, free, banner: s.free ? `+${s.awarded} free spins` : `${s.awarded} free spins`, ms: 1500 });
      if (!s.free) frames.push({ cells, won, ...grows() });
    }
  }
  return frames;
}

export function TempleGame() {
  const bet = useBet('temple', { topMultiple: TEMPLE_MAX_WIN });
  const slot = useSlot(bet, toFrames);
  const idle = useMemo(() => [1, 5, 0, 3, 2, 4, 0, TEMPLE_IDOL, 1, 4, 2, 3, 0, 5, 1].map((value, i) => ({ id: -1 - i, value })), []);
  const go = (buy: boolean) => slot.play((key) => api<Round>('/v1/games/slot/temple/bet', { body: { currency: bet.currency, amount: bet.amount, buy }, idempotencyKey: key }));
  const symbol = slot.round?.outcome?.symbol as number | null | undefined;
  const inBonus = slot.frame?.free !== undefined;
  return (
    <GamePage bet={bet} title="Cat Temple" blurb="Golden cat idols are wild and open the temple. In the free spins one symbol grows over whole reels and pays on every line."
      controls={<SlotControls bet={bet} slot={slot} onSpin={() => go(false)} onBuy={() => go(true)} price={TEMPLE_BUY_PRICE} bonus={`${TEMPLE_FREE_SPINS} free spins`} />}
      note={
        <PayTable title="Pays and rules" heads={['3', '4', '5']} rows={[...TEMPLE_PAYS.map((pays, i) => ({ key: TEMPLE_SYMBOLS[i]!, icon: <Art name={TEMPLE_SYMBOLS[i]!} />, name: NAMES[i]!, pays })), { key: 'idol', icon: <Art name="idol" />, name: 'Idol, anywhere', pays: TEMPLE_IDOL_PAYS }].reverse()}>
          <p>Three or more of a symbol in a row on one of ten lines, starting at the left reel, pay the amount shown.</p>
          <p><b className="text-ink">The idol</b> is wild. Three or more anywhere also pay by themselves and start {TEMPLE_FREE_SPINS} free spins. Three more during free spins add another {TEMPLE_FREE_SPINS}.</p>
          <p><b className="text-ink">Growing symbol:</b> one symbol is drawn for the free spins. When it lands on three or more reels, it fills those reels and pays on all ten lines, even if there is a gap between them.</p>
          <p><b className="text-ink">Maximum win</b> is {TEMPLE_MAX_WIN.toLocaleString('en-US')}× the bet. The return of about 96% is a simulated long-run average.</p>
        </PayTable>
      }>
      <div className="mx-auto w-full max-w-[760px]">
        <SlotHud bet={bet} slot={slot} idle="Ready to spin" />
        <SlotBoard cells={slot.frame?.cells ?? idle} frame={slot.frame} cols={TEMPLE_REELS} rows={TEMPLE_ROWS} render={render} label="Cat Temple reels" />
        {inBonus && symbol != null && <p className="mt-3 flex items-center justify-center gap-2 text-sm font-semibold text-ink-2"><Art name={artOf(symbol)} eager className="size-8" />{NAMES[symbol]} grows in these spins</p>}
        <SlotOutcome bet={bet} slot={slot} />
      </div>
    </GamePage>
  );
}
