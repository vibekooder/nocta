import { floatStream, pickWeighted, type SeedInput } from './rng.js';

/**
 * Stormclaw: a 6x5 tumbling slot. Eight or more of a symbol anywhere pay, paying symbols leave and
 * new ones fall in. Orbs carry multipliers and stay on the board while it tumbles. After a winning
 * tumble the storm cat may strike: one to three symbols turn into orbs. When nothing pays any more,
 * the orbs are added up and multiply the spin's win.
 *
 * Four or more storm eyes start free spins. There every winning spin adds its orbs to a charge that
 * never drops, and the whole charge multiplies the win.
 *
 * Money is counted in hundredths of the bet.
 */
export const STORM_COLS = 6;
export const STORM_ROWS = 5;
const CELLS = STORM_COLS * STORM_ROWS;
export const STORM_SYMBOLS = ['rune-leaf', 'rune-tide', 'rune-dusk', 'rune-ember', 'horn', 'drum', 'hammer', 'helm'] as const;
/** Cell values: 0 to 7 are STORM_SYMBOLS, 8 is a storm eye, and 100 + m is an orb worth m. */
export const STORM_EYE = 8;
export const STORM_ORB = 100;
/** Pay for 8-9, 10-11 and 12 or more of a symbol. */
export const STORM_PAYS: readonly (readonly [number, number, number])[] = [
  [20, 60, 180], [25, 75, 280], [35, 90, 380], [45, 110, 520], [70, 140, 800], [110, 250, 1100], [180, 600, 1800], [700, 1800, 5000],
];
/** Pay for 4, 5 and 6 or more storm eyes. */
export const STORM_EYE_PAYS = [200, 500, 5000] as const;
export const STORM_FREE_SPINS = 12;
export const STORM_RETRIGGER_EYES = 3;
export const STORM_RETRIGGER_SPINS = 4;
export const STORM_MAX_FREE_SPINS = 40;
export const STORM_MAX_WIN = 10_000;
export const STORM_BUY_PRICE = 89;

const SYMBOL_WEIGHTS = [180, 166, 152, 138, 120, 104, 88, 66];
const BASE_WEIGHTS = [...SYMBOL_WEIGHTS, 20, 3.4]; // then storm eye, orb
const FREE_WEIGHTS = [...SYMBOL_WEIGHTS, 17, 78];
const ORB_VALUES = [2, 3, 5, 8, 10, 15, 25, 50, 100, 250, 500];
const BASE_ORBS = [420, 250, 150, 70, 45, 22, 10, 4, 1.4, 0.3, 0.08];
const FREE_ORBS = [340, 260, 180, 105, 72, 38, 18, 8, 2.6, 0.7, 0.2];
/** Chance that a winning tumble is followed by a strike. */
const STRIKE = [0.04, 0.18] as const;

export interface StormStep {
  /** Column by column, top to bottom: cell = column * 5 + row. Struck cells already show their orb. */
  grid: number[];
  /** Cells the cat struck on this board, with the symbol that was there before. */
  struck: { cell: number; was: number }[];
  wins: { symbol: number; count: number; pay: number }[];
}
export interface StormSpin {
  free: boolean;
  steps: StormStep[];
  eyes: number;
  /** Symbol wins before the multiplier. */
  win: number;
  /** Sum of the orbs on the last board. */
  orbs: number;
  /** What `win` was multiplied by; in free spins this is the whole charge. */
  multiplier: number;
  awarded: number;
  total: number;
}
export interface StormResult { spins: StormSpin[]; total: number; maxed: boolean }

export function stormSymbolPay(symbol: number, count: number): number {
  return count < 8 ? 0 : STORM_PAYS[symbol]![count >= 12 ? 2 : count >= 10 ? 1 : 0];
}

function spin(next: () => number, free: boolean, charge: number): StormSpin {
  const weights = free ? FREE_WEIGHTS : BASE_WEIGHTS;
  const orb = () => STORM_ORB + ORB_VALUES[pickWeighted(next(), free ? FREE_ORBS : BASE_ORBS)]!;
  const draw = () => { const s = pickWeighted(next(), weights); return s === 9 ? orb() : s; };
  let grid = Array.from({ length: CELLS }, draw);
  let struck: StormStep['struck'] = [];
  const steps: StormStep[] = [];
  let win = 0;
  for (;;) {
    const counts = new Array<number>(8).fill(0);
    for (const c of grid) if (c < 8) counts[c]!++;
    const wins = counts.flatMap((count, symbol) => (count >= 8 ? [{ symbol, count, pay: stormSymbolPay(symbol, count) }] : []));
    steps.push({ grid, struck, wins });
    if (wins.length === 0) break;
    win += wins.reduce((a, w) => a + w.pay, 0);
    const gone = new Set(wins.map((w) => w.symbol));
    const fallen: number[] = [];
    for (let col = 0; col < STORM_COLS; col++) {
      const kept = grid.slice(col * STORM_ROWS, (col + 1) * STORM_ROWS).filter((c) => !gone.has(c));
      fallen.push(...Array.from({ length: STORM_ROWS - kept.length }, draw), ...kept);
    }
    struck = [];
    if (next() < STRIKE[free ? 1 : 0]) {
      const targets = fallen.flatMap((c, i) => (c < STORM_EYE ? [i] : []));
      for (let n = 1 + Math.floor(next() * 3); n > 0 && targets.length; n--) {
        const cell = targets.splice(Math.floor(next() * targets.length), 1)[0]!;
        struck.push({ cell, was: fallen[cell]! });
        fallen[cell] = orb();
      }
    }
    grid = fallen;
  }
  const eyes = grid.filter((c) => c === STORM_EYE).length;
  const orbs = grid.reduce((a, c) => a + (c > STORM_ORB ? c - STORM_ORB : 0), 0);
  const multiplier = win > 0 ? Math.max(1, (free ? charge : 0) + orbs) : 1;
  const eyePay = eyes >= 4 ? STORM_EYE_PAYS[Math.min(eyes, 6) - 4]! : 0;
  const awarded = free ? (eyes >= STORM_RETRIGGER_EYES ? STORM_RETRIGGER_SPINS : 0) : eyes >= 4 ? STORM_FREE_SPINS : 0;
  return { free, steps, eyes, win, orbs, multiplier, awarded, total: win * multiplier + eyePay };
}

/** Plays a whole round, free spins included, from a stream of numbers in [0, 1). */
export function stormPlay(next: () => number, buy = false): StormResult {
  const cap = STORM_MAX_WIN * 100;
  const spins: StormSpin[] = [];
  let total = 0;
  let charge = 0;
  let left = buy ? STORM_FREE_SPINS : 0;
  let played = 0;
  const run = (free: boolean) => {
    const s = spin(next, free, charge);
    if (free) {
      if (s.win > 0) charge += s.orbs;
      s.awarded = Math.min(s.awarded, STORM_MAX_FREE_SPINS - played - left);
    }
    s.total = Math.min(s.total, cap - total);
    total += s.total;
    left += s.awarded;
    spins.push(s);
  };
  if (!buy) run(false);
  while (left > 0 && total < cap) { left--; played++; run(true); }
  return { spins, total, maxed: total >= cap };
}
export const storm = (input: SeedInput, buy = false): StormResult => stormPlay(floatStream(input), buy);
