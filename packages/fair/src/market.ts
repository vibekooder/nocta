import { floatStream, pickWeighted, type SeedInput } from './rng.js';

/**
 * Midnight Market: a 6x5 tumbling slot.
 *
 * Eight or more of a symbol anywhere pay. Paying symbols leave the board, the rest fall and new ones
 * drop in until nothing pays. Lanterns carry multipliers: in the base game the lanterns on the board
 * are added up and applied to that spin's win. Four or more bells start nine free spins, where every
 * lantern that lands stays lit and multiplies all later wins.
 *
 * Money is counted in hundredths of the bet, so every figure here is an integer.
 */
export const MARKET_COLS = 6;
export const MARKET_ROWS = 5;
const CELLS = MARKET_COLS * MARKET_ROWS;

export const MARKET_SYMBOLS = ['lemon', 'milk', 'can', 'shell', 'sushi', 'fish', 'crab', 'crown'] as const;
/** Cell values: 0 to 7 are MARKET_SYMBOLS, 8 is a bell, and 100 + m is a lantern worth m. */
export const MARKET_BELL = 8;
export const MARKET_LANTERN = 100;

/** Pay for 8-9, 10-11 and 12 or more of a symbol, in hundredths of the bet. */
export const MARKET_PAYS: readonly (readonly [number, number, number])[] = [
  [20, 60, 200], [25, 75, 300], [35, 90, 400], [50, 110, 600], [80, 150, 900], [120, 250, 1200], [200, 700, 2000], [700, 2000, 4500],
];
/** Pay for 4, 5 and 6 or more bells, in hundredths of the bet. */
export const MARKET_BELL_PAYS = [200, 1000, 5000] as const;

export const MARKET_FREE_SPINS = 9;
export const MARKET_RETRIGGER_BELLS = 3;
export const MARKET_RETRIGGER_SPINS = 3;
export const MARKET_MAX_FREE_SPINS = 30;
export const MARKET_MAX_WIN = 5000;
/** Price of going straight to the free spins, as a multiple of the bet. */
export const MARKET_BUY_PRICE = 100;

const SYMBOL_WEIGHTS = [180, 165, 150, 138, 122, 108, 92, 72];
const BASE_WEIGHTS = [...SYMBOL_WEIGHTS, 20, 9.5]; // then bell, lantern
const FREE_WEIGHTS = [...SYMBOL_WEIGHTS, 18, 86.4];
/** Lantern values, and how often each lights up in the base game and in free spins. */
const LANTERN_VALUES = [2, 3, 4, 5, 8, 10, 15, 25, 50, 100, 250];
const BASE_LANTERNS = [400, 250, 130, 90, 60, 40, 16, 9, 3.5, 1.2, 0.3];
const FREE_LANTERNS = [360, 230, 130, 95, 75, 55, 28, 16, 7, 3, 1];

export interface MarketStep {
  /** Column by column, top to bottom: cell = column * 5 + row. */
  grid: number[];
  /** What pays on this board; every cell showing `symbol` is then removed. Empty on the last step. */
  wins: { symbol: number; count: number; pay: number }[];
}
export interface MarketSpin {
  free: boolean;
  steps: MarketStep[];
  bells: number;
  /** Symbol wins before the multiplier, in hundredths of the bet. */
  win: number;
  /** Multiplier applied to `win` (1 when no lantern is lit). */
  multiplier: number;
  /** Everything this spin paid, bells included, in hundredths of the bet. */
  total: number;
  /** Free spins won on this spin. */
  awarded: number;
}
export interface MarketResult {
  spins: MarketSpin[];
  /** Total win in hundredths of the bet. */
  total: number;
  /** True when the round stopped at the 5,000x maximum win. */
  maxed: boolean;
}

export function marketSymbolPay(symbol: number, count: number): number {
  if (count < 8) return 0;
  return MARKET_PAYS[symbol]![count >= 12 ? 2 : count >= 10 ? 1 : 0];
}

function spin(next: () => number, free: boolean, lit: number): MarketSpin & { lit: number } {
  const weights = free ? FREE_WEIGHTS : BASE_WEIGHTS;
  const draw = () => {
    const s = pickWeighted(next(), weights);
    return s === 9 ? MARKET_LANTERN + LANTERN_VALUES[pickWeighted(next(), free ? FREE_LANTERNS : BASE_LANTERNS)]! : s;
  };
  let grid = Array.from({ length: CELLS }, draw);
  const steps: MarketStep[] = [];
  let win = 0;
  for (;;) {
    const counts = new Array<number>(8).fill(0);
    for (const c of grid) if (c < 8) counts[c]!++;
    const wins = counts.flatMap((count, symbol) => (count >= 8 ? [{ symbol, count, pay: marketSymbolPay(symbol, count) }] : []));
    steps.push({ grid, wins });
    if (wins.length === 0) break;
    win += wins.reduce((a, w) => a + w.pay, 0);
    const gone = new Set(wins.map((w) => w.symbol));
    const fallen: number[] = [];
    for (let col = 0; col < MARKET_COLS; col++) {
      const kept = grid.slice(col * MARKET_ROWS, (col + 1) * MARKET_ROWS).filter((c) => !gone.has(c));
      fallen.push(...Array.from({ length: MARKET_ROWS - kept.length }, draw), ...kept);
    }
    grid = fallen;
  }
  const bells = grid.filter((c) => c === MARKET_BELL).length;
  const lanterns = grid.reduce((a, c) => a + (c > MARKET_LANTERN ? c - MARKET_LANTERN : 0), 0);
  lit = free ? lit + lanterns : lanterns;
  const multiplier = Math.max(1, lit);
  const bellPay = bells >= 4 ? MARKET_BELL_PAYS[Math.min(bells, 6) - 4]! : 0;
  const awarded = free ? (bells >= MARKET_RETRIGGER_BELLS ? MARKET_RETRIGGER_SPINS : 0) : bells >= 4 ? MARKET_FREE_SPINS : 0;
  return { free, steps, bells, win, multiplier, total: win * multiplier + bellPay, awarded, lit };
}

/** Plays a whole round, free spins included, from a stream of numbers in [0, 1). */
export function marketPlay(next: () => number, buy = false): MarketResult {
  const cap = MARKET_MAX_WIN * 100;
  const spins: MarketSpin[] = [];
  let total = 0;
  let lit = 0;
  let left = buy ? MARKET_FREE_SPINS : 0;
  let played = 0;
  const run = (free: boolean) => {
    const { lit: nowLit, ...s } = spin(next, free, lit);
    if (free) { lit = nowLit; s.awarded = Math.min(s.awarded, MARKET_MAX_FREE_SPINS - played - left); }
    s.total = Math.min(s.total, cap - total);
    total += s.total;
    left += s.awarded;
    spins.push(s);
  };
  if (!buy) run(false);
  while (left > 0 && total < cap) { left--; played++; run(true); }
  return { spins, total, maxed: total >= cap };
}

export function market(input: SeedInput, buy = false): MarketResult {
  return marketPlay(floatStream(input), buy);
}
