'use client';

import { CATWALK_LINES, CATWALK_MAX_WIN, CATWALK_PAYS, CATWALK_REELS, CATWALK_ROWS, CATWALK_SYMBOLS, CATWALK_WILD, type CatwalkSpin } from '@nocta/fair';
import { useMemo } from 'react';
import { api } from '@/lib/api';
import type { Round } from '@/lib/games';
import { Art, type ArtName } from '../game-art';
import { GamePage, useBet } from './kit';
import { newCells, PayTable, SlotBoard, SlotControls, SlotHud, SlotOutcome, useSlot, type SlotCell, type SlotFrame } from './slot-kit';

const IDLE = [6, 1, 5, 0, 5, 2, 3, CATWALK_WILD, 4, 2, 6, 1, 5, 0, 3];
const NAMES = ['Chip', 'Dice', 'Cat coin', 'Gift', 'Rocket', 'Gem', 'Crown'];
const LINE_COLOURS = ['#ff8a1f', '#2fe3a2', '#5cc0ff', '#ff5fa8', '#ffd23f', '#b48bff', '#ff4d6d', '#8ef06b', '#ffffff', '#38e0e0'];

/** A walking cat keeps its id, so the board slides it one reel to the left. */
function walk(prev: SlotCell[], grid: number[]): SlotCell[] {
  const cells = newCells(grid);
  prev.forEach((c, i) => { if (c.value === CATWALK_WILD && i >= CATWALK_ROWS) cells[i - CATWALK_ROWS] = c; });
  return cells;
}

interface Frame extends SlotFrame { lines?: number[] }

function toFrames(r: Round): Frame[] {
  const frames: Frame[] = [];
  let won = 0;
  let cells: SlotCell[] = [];
  const spins = r.outcome!.spins as CatwalkSpin[];
  spins.forEach((spin, i) => {
    cells = i === 0 ? newCells(spin.grid) : walk(cells, spin.grid);
    const free = i > 0 ? `${i}` : undefined;
    frames.push({ cells, won, multiplier: spin.multiplier, free, fresh: true, ms: 820 });
    won += spin.total;
    if (spin.wins.length) {
      const hits = new Set(spin.wins.flatMap((w) => CATWALK_LINES[w.line]!.slice(0, w.count).map((row, reel) => reel * CATWALK_ROWS + row)));
      frames.push({ cells, hits, lines: spin.wins.map((w) => w.line), won, multiplier: spin.multiplier, free, ms: 950 });
    }
  });
  return frames;
}

const render = (value: number) => <Art name={(value === CATWALK_WILD ? 'cat' : CATWALK_SYMBOLS[value]!) as ArtName} eager className="size-full" />;

export function CatwalkGame() {
  const bet = useBet('catwalk', { topMultiple: CATWALK_MAX_WIN });
  const slot = useSlot(bet, toFrames);
  const idle = useMemo(() => IDLE.map((value, i) => ({ id: -1 - i, value })), []);
  const lines = (slot.frame as Frame | undefined)?.lines ?? [];
  const go = () => slot.play((key) => api<Round>('/v1/games/catwalk/bet', { body: { currency: bet.currency, amount: bet.amount }, idempotencyKey: key }));

  return (
    <GamePage bet={bet} title="Cat Walk" blurb="Ten lines pay from the left. When the wild cat lands, it walks one reel left on every free respin, and each step adds one to the multiplier."
      controls={<SlotControls bet={bet} slot={slot} onSpin={go} />}
      note={
        <PayTable title="Pays and rules" heads={['3', '4', '5']} rows={CATWALK_PAYS.map((pays, i) => ({ key: CATWALK_SYMBOLS[i]!, icon: <Art name={CATWALK_SYMBOLS[i] as ArtName} />, name: NAMES[i]!, pays })).reverse()}>
          <p>Three or more of a symbol in a row on a line, starting at the left reel, pay the amount shown. All ten lines are always in play and the bet covers them all.</p>
          <p><b className="text-ink">The cat</b> is wild and lands on reels 2 to 5. While it is on the board you get free respins, and it walks until it steps off the left edge. New cats can join the walk.</p>
          <p><b className="text-ink">Multiplier:</b> the first respin pays 2×, the next 3×, and so on until the walk ends.</p>
          <p><b className="text-ink">Maximum win</b> is {CATWALK_MAX_WIN.toLocaleString('en-US')}× the bet. The return of about 96% is a simulated long-run average.</p>
          <svg viewBox="0 0 270 62" className="w-full max-w-sm" role="img" aria-label="The ten pay lines">
            {CATWALK_LINES.map((rows, l) => <g key={l} transform={`translate(${(l % 5) * 55} ${Math.floor(l / 5) * 33})`}>{Array.from({ length: 15 }, (_, i) => <rect key={i} x={Math.floor(i / 3) * 9} y={(i % 3) * 9} width={8} height={8} rx={2} fill={rows[Math.floor(i / 3)] === i % 3 ? LINE_COLOURS[l] : 'rgb(255 255 255 / 0.1)'} />)}</g>)}
          </svg>
        </PayTable>
      }>
      <div className="mx-auto w-full max-w-[760px]">
        <SlotHud bet={bet} slot={slot} idle="Ready to spin" multiplierLabel="Walk" counterLabel="Respin" />
        <SlotBoard cells={slot.frame?.cells ?? idle} frame={slot.frame} cols={CATWALK_REELS} rows={CATWALK_ROWS} render={render} label="Cat Walk reels"
          overlay={
            <svg viewBox="0 0 500 300" className="pointer-events-none absolute inset-0 size-full" aria-hidden>
              {lines.map((l) => <polyline key={l} points={CATWALK_LINES[l]!.map((row, reel) => `${reel * 100 + 50},${row * 100 + 50}`).join(' ')} fill="none" stroke={LINE_COLOURS[l]} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" opacity={0.8} />)}
            </svg>
          } />
        <SlotOutcome bet={bet} slot={slot} />
      </div>
    </GamePage>
  );
}
