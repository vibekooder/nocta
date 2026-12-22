import { floatStream, pickWeighted, type SeedInput } from './rng.js';

/**
 * Triple Paw: a classic three-reel, five-line slot. A reel can land as one tall stack of a single
 * symbol. When all nine cells match, the whole win is multiplied by 2, 3, 5 or 10.
 *
 * Money is counted in hundredths of the total bet.
 */
export const TRIPLE_REELS = 3;
export const TRIPLE_ROWS = 3;
export const TRIPLE_SYMBOLS = ['lemon', 'milk', 'bell', 'seven', 'gem', 'crown'] as const;
/** Cell values: 0 to 5 are TRIPLE_SYMBOLS, 6 is the wild paw. */
export const TRIPLE_WILD = 6;
export const TRIPLE_LINES: readonly (readonly number[])[] = [[1, 1, 1], [0, 0, 0], [2, 2, 2], [0, 1, 2], [2, 1, 0]];
/** Pay for three in a line; the last is three wilds. */
export const TRIPLE_PAYS = [130, 190, 390, 800, 1600, 4000, 8000] as const;
export const TRIPLE_BOOSTS = [2, 3, 5, 10] as const;
export const TRIPLE_MAX_WIN = 2500;

const WEIGHTS = [300, 250, 180, 110, 70, 35, 28];
const STACK_CHANCE = 0.225;
const BOOST_WEIGHTS = [50, 30, 15, 5];

export interface TripleWin { line: number; symbol: number; pay: number }
export interface TripleSpin { grid: number[]; wins: TripleWin[]; boost: number; total: number }

export function tripleWins(grid: readonly number[]): TripleWin[] {
  return TRIPLE_LINES.flatMap((rows, line) => {
    const cells = rows.map((row, reel) => grid[reel * TRIPLE_ROWS + row]!);
    const symbol = cells.find((c) => c !== TRIPLE_WILD) ?? TRIPLE_WILD;
    return cells.every((c) => c === symbol || c === TRIPLE_WILD) ? [{ line, symbol, pay: TRIPLE_PAYS[symbol]! }] : [];
  });
}

export function triplePlay(next: () => number): { spins: TripleSpin[]; total: number; maxed: boolean } {
  const grid: number[] = [];
  for (let reel = 0; reel < TRIPLE_REELS; reel++) {
    // Four numbers per reel, whether or not it is a stack, so the stream stays easy to follow.
    const stacked = next() < STACK_CHANCE;
    const cells = Array.from({ length: TRIPLE_ROWS }, () => pickWeighted(next(), WEIGHTS));
    grid.push(...(stacked ? cells.map(() => cells[0]!) : cells));
  }
  const wins = tripleWins(grid);
  const symbols = new Set(grid.filter((c) => c !== TRIPLE_WILD));
  const boost = symbols.size <= 1 ? TRIPLE_BOOSTS[pickWeighted(next(), BOOST_WEIGHTS)]! : 1;
  const total = Math.min(wins.reduce((a, w) => a + w.pay, 0) * boost, TRIPLE_MAX_WIN * 100);
  return { spins: [{ grid, wins, boost, total }], total, maxed: total >= TRIPLE_MAX_WIN * 100 };
}
export const triple = (input: SeedInput) => triplePlay(floatStream(input));
