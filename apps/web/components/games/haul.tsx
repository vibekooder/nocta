'use client';

import { HAUL_BUY_PRICE, HAUL_COIN, HAUL_GRAND, HAUL_LINES, HAUL_MAX_WIN, HAUL_PAYS, HAUL_REELS, HAUL_RESPINS, HAUL_ROWS, HAUL_SYMBOLS, HAUL_TRIGGER, HAUL_WILD, type HaulSpin } from '@nocta/fair';
import { useMemo } from 'react';
import { api } from '@/lib/api';
import type { Round } from '@/lib/games';
import { Art, type ArtName } from '../game-art';
import { GamePage, useBet } from './kit';
import { newCells, PayTable, SlotBoard, SlotControls, SlotHud, SlotOutcome, useSlot, type SlotCell, type SlotFrame } from './slot-kit';

const NAMES = ['Shell', 'Fish', 'Crab', 'Sushi', 'Anchor', 'Chest'];
const EMPTY = -1;
/** Coins carry their prize in the cell value, so a coin worth 500 is 1500. */
const COIN = 1000;
const values = (s: HaulSpin) => s.grid.map((v, i) => (v === HAUL_COIN ? COIN + s.coins[i]! : v));

function render(v: number) {
  if (v === EMPTY) return <span className="size-[86%] rounded-[18%] bg-white/5" />;
  if (v < COIN) return <Art name={(v === HAUL_WILD ? 'cat' : HAUL_SYMBOLS[v]!) as ArtName} eager className="size-full" />;
  const prize = (v - COIN) / 100;
  return (
    <span className="relative grid size-full place-items-center">
      <Art name="coin" eager className="size-full" />
      <b className="absolute font-display text-[clamp(11px,2.1vw,22px)] font-black tracking-[-0.05em] text-[#4a1c00] [text-shadow:0_1px_0_#ffe7a0]">{prize}×</b>
    </span>
  );
}

function toFrames(r: Round): SlotFrame[] {
  const spins = r.outcome!.spins as HaulSpin[];
  const frames: SlotFrame[] = [];
  let won = 0;
  let cells: SlotCell[] = [];
  spins.forEach((s, i) => {
    const next = newCells(values(s));
    if (i === 0) {
      cells = next;
      frames.push({ cells, won: 0, fresh: true, ms: 850 });
      won = s.total;
      if (s.wins.length) frames.push({ cells, won, hits: new Set(s.wins.flatMap((w) => HAUL_LINES[w.line]!.slice(0, w.count).map((row, reel) => reel * HAUL_ROWS + row))), ms: 950 });
      if (s.left > 0) {
        const coins = new Set(s.coins.flatMap((v, c) => (v ? [c] : [])));
        frames.push({ cells, won, hits: coins, ms: 900 }, { cells, won, banner: 'Golden haul!', free: String(s.left), ms: 1300 });
        // The coins stay; everything else leaves the board.
        cells = cells.map((c) => (c.value >= COIN || c.value === EMPTY ? c : newCells([EMPTY])[0]!));
        frames.push({ cells, won, free: String(s.left), ms: 450 });
      }
      return;
    }
    const last = i === spins.length - 1;
    cells = next.map((c, k) => (cells[k]!.value === c.value ? cells[k]! : c));
    frames.push({ cells, won, free: String(s.left), ms: last ? 900 : 620 });
    if (!last) return;
    won += s.total;
    if (s.grand) frames.push({ cells, won, banner: `Grand haul! ${HAUL_GRAND / 100}×`, ms: 2200 });
    frames.push({ cells, won, hits: new Set(s.coins.flatMap((v, c) => (v ? [c] : []))), ms: 400 });
  });
  return frames;
}

export function HaulGame() {
  const bet = useBet('haul', { topMultiple: HAUL_MAX_WIN });
  const slot = useSlot(bet, toFrames);
  const idle = useMemo(() => [0, COIN + 500, 2, 4, 1, HAUL_WILD, 5, COIN + 2500, 3, 1, 0, 4, 2, COIN + 100, 5].map((value, i) => ({ id: -1 - i, value })), []);
  const go = (buy: boolean) => slot.play((key) => api<Round>('/v1/games/slot/haul/bet', { body: { currency: bet.currency, amount: bet.amount, buy }, idempotencyKey: key }));
  return (
    <GamePage bet={bet} title="Golden Haul" blurb={`Ten lines and a net full of coins. Five coins lock in place and start respins, and every new coin sets them back to ${HAUL_RESPINS}.`}
      controls={<SlotControls bet={bet} slot={slot} onSpin={() => go(false)} onBuy={() => go(true)} price={HAUL_BUY_PRICE} bonus="The coin respins" buyLabel="Buy the haul" />}
      note={
        <PayTable title="Pays and rules" heads={['3', '4', '5']} rows={HAUL_PAYS.map((pays, i) => ({ key: HAUL_SYMBOLS[i]!, icon: <Art name={HAUL_SYMBOLS[i]!} />, name: NAMES[i]!, pays })).reverse()}>
          <p>Three or more of a symbol in a row on one of ten lines, starting at the left reel, pay the amount shown. The cat is wild for every symbol except coins.</p>
          <p><b className="text-ink">Coins</b> carry a prize from 0.5× to 100× the bet. {HAUL_TRIGGER} or more start the haul: they stay, and the empty places respin.</p>
          <p><b className="text-ink">Respins</b> start at {HAUL_RESPINS} and go back to {HAUL_RESPINS} whenever a new coin lands. When they run out, all coins pay.</p>
          <p><b className="text-ink">Grand haul:</b> filling all 15 places adds {(HAUL_GRAND / 100).toLocaleString('en-US')}×.</p>
          <p><b className="text-ink">Maximum win</b> is {HAUL_MAX_WIN.toLocaleString('en-US')}× the bet. The return of about 96% is a simulated long-run average.</p>
        </PayTable>
      }>
      <div className="mx-auto w-full max-w-[760px]">
        <SlotHud bet={bet} slot={slot} idle="Ready to spin" counterLabel="Respins left" />
        <SlotBoard cells={slot.frame?.cells ?? idle} frame={slot.frame} cols={HAUL_REELS} rows={HAUL_ROWS} render={render} label="Golden Haul reels" />
        <SlotOutcome bet={bet} slot={slot} />
      </div>
    </GamePage>
  );
}
