import { floatStream, pickWeighted, type SeedInput } from './rng.js';

/**
 * Cat Walk: a five-reel, ten-line slot with a walking wild.
 *
 * Three or more matching symbols from the left reel pay on a line. When the cat lands, it is wild,
 * and it walks one reel to the left on each free respin until it leaves the board. Every respin in
 * the walk adds one to the win multiplier.
 *
 * Money is counted in hundredths of the total bet.
 */
export const CATWALK_REELS = 5;
export const CATWALK_ROWS = 3;
export const CATWALK_SYMBOLS = ['chip', 'dice', 'heads', 'gift', 'rocket', 'gem', 'crown'] as const;
/** Cell values: 0 to 6 are CATWALK_SYMBOLS, 7 is the wild cat. */
export const CATWALK_WILD = 7;
/** Row on each reel, left to right, for the ten lines. */
export const CATWALK_LINES: readonly (readonly number[])[] = [
  [1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2],
  [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 0, 0, 0, 1], [1, 2, 2, 2, 1], [1, 0, 1, 2, 1],
];
/** Pay for 3, 4 and 5 in a line, in hundredths of the total bet. */
export const CATWALK_PAYS: readonly (readonly [number, number, number])[] = [
  [10, 30, 100], [15, 35, 120], [15, 45, 150], [20, 70, 250], [35, 130, 500], [60, 300, 1200], [100, 500, 5000],
];
export const CATWALK_MAX_RESPINS = 25;
export const CATWALK_MAX_WIN = 2500;

const WEIGHTS = [210, 195, 170, 140, 110, 80, 50];
/** Weight of the cat on each reel; it never lands on the first. */
const CAT_WEIGHTS = [0, 10.33, 12.33, 14.33, 18.33];

export interface CatwalkWin { line: number; symbol: number; count: number; pay: number }
export interface CatwalkSpin {
  /** Column by column, top to bottom: cell = reel * 3 + row. */
  grid: number[];
  wins: CatwalkWin[];
  multiplier: number;
  total: number;
}
export interface CatwalkResult { spins: CatwalkSpin[]; total: number; maxed: boolean }

export function catwalkWins(grid: readonly number[]): CatwalkWin[] {
  const wins: CatwalkWin[] = [];
  CATWALK_LINES.forEach((rows, line) => {
    // The first reel can hold a cat that walked there, so the line's symbol is its first non-wild one.
    const cells = rows.map((row, reel) => grid[reel * CATWALK_ROWS + row]!);
    const symbol = cells.find((c) => c !== CATWALK_WILD) ?? CATWALK_SYMBOLS.length - 1;
    let count = 0;
    while (count < CATWALK_REELS && (cells[count] === symbol || cells[count] === CATWALK_WILD)) count++;
    if (count >= 3) wins.push({ line, symbol, count, pay: CATWALK_PAYS[symbol]![count - 3]! });
  });
  return wins;
}

export function catwalkPlay(next: () => number): CatwalkResult {
  const cap = CATWALK_MAX_WIN * 100;
  const spins: CatwalkSpin[] = [];
  let total = 0;
  let cats: number[] = []; // cells holding a cat that is walking in
  do {
    const grid: number[] = [];
    for (let reel = 0; reel < CATWALK_REELS; reel++) {
      const weights = [...WEIGHTS, CAT_WEIGHTS[reel]!];
      // Every cell uses one number, walked-in cats included, so the stream stays easy to follow.
      for (let row = 0; row < CATWALK_ROWS; row++) grid.push(pickWeighted(next(), weights));
    }
    for (const c of cats) grid[c] = CATWALK_WILD;
    const wins = catwalkWins(grid);
    const multiplier = spins.length + 1;
    const won = Math.min(wins.reduce((a, w) => a + w.pay, 0) * multiplier, cap - total);
    total += won;
    spins.push({ grid, wins, multiplier, total: won });
    cats = grid.flatMap((c, i) => (c === CATWALK_WILD && i >= CATWALK_ROWS ? [i - CATWALK_ROWS] : []));
  } while (cats.length > 0 && spins.length <= CATWALK_MAX_RESPINS && total < cap);
  return { spins, total, maxed: total >= cap };
}

export function catwalk(input: SeedInput): CatwalkResult {
  return catwalkPlay(floatStream(input));
}
