import { floatStream, pickWeighted, type SeedInput } from './rng.js';

/**
 * Rooftop Ways: five reels of four rows and 1,024 ways. A symbol pays when it is on three or more
 * reels in a row from the left, once for every way through them. Three or more moons start free
 * spins, where every wild cat counts as two or three.
 *
 * Money is counted in hundredths of the total bet.
 */
export const WAYS_REELS = 5;
export const WAYS_ROWS = 4;
export const WAYS_SYMBOLS = ['key', 'star', 'mouse', 'milk', 'lantern', 'bell', 'gem', 'crown'] as const;
/** Cell values: 0 to 7 are WAYS_SYMBOLS, 8 to 10 are wild cats worth 1, 2 and 3 ways, 11 is a moon. */
export const WAYS_WILD = 8;
export const WAYS_MOON = 11;
/** Pay for 3, 4 and 5 reels, for each way. */
export const WAYS_PAYS: readonly (readonly [number, number, number])[] = [[4, 10, 30], [4, 10, 35], [5, 15, 45], [6, 20, 60], [10, 35, 110], [15, 55, 180], [25, 100, 350], [40, 180, 800]];
export const WAYS_TRIGGER = 3;
export const WAYS_FREE_SPINS = 8;
export const WAYS_RETRIGGER_SPINS = 4;
export const WAYS_MAX_FREE_SPINS = 30;
export const WAYS_MAX_WIN = 5000;
export const WAYS_BUY_PRICE = 67;

const WEIGHTS = [170, 165, 150, 135, 105, 85, 60, 40];
const MOON = 17.95;
const WILD = 26;
/** Wilds only land on the three middle reels. */
const reelWeights = (reel: number, free: boolean) => {
  const wild = reel >= 1 && reel <= 3 ? WILD : 0;
  return free ? [...WEIGHTS, 0, wild * 2.8, wild * 1.6, MOON] : [...WEIGHTS, wild, 0, 0, MOON];
};
const TABLES = [false, true].map((free) => Array.from({ length: WAYS_REELS }, (_, r) => reelWeights(r, free)));

export interface WaysWin { symbol: number; reels: number; ways: number; pay: number }
export interface WaysSpin { free: boolean; grid: number[]; wins: WaysWin[]; moons: number; awarded: number; total: number }

export function waysWins(grid: readonly number[]): WaysWin[] {
  const wins: WaysWin[] = [];
  for (let symbol = 0; symbol < WAYS_SYMBOLS.length; symbol++) {
    let ways = 1;
    let reels = 0;
    for (; reels < WAYS_REELS; reels++) {
      let n = 0;
      for (let row = 0; row < WAYS_ROWS; row++) {
        const c = grid[reels * WAYS_ROWS + row]!;
        n += c === symbol ? 1 : c >= WAYS_WILD && c < WAYS_MOON ? c - WAYS_WILD + 1 : 0;
      }
      if (n === 0) break;
      ways *= n;
    }
    if (reels >= 3) wins.push({ symbol, reels, ways, pay: WAYS_PAYS[symbol]![reels - 3]! * ways });
  }
  return wins;
}

export function waysPlay(next: () => number, buy = false): { spins: WaysSpin[]; total: number; maxed: boolean } {
  const cap = WAYS_MAX_WIN * 100;
  const spins: WaysSpin[] = [];
  let total = 0;
  let left = buy ? WAYS_FREE_SPINS : 0;
  let played = 0;
  const run = (free: boolean) => {
    const table = TABLES[free ? 1 : 0]!;
    const grid = Array.from({ length: WAYS_REELS * WAYS_ROWS }, (_, i) => pickWeighted(next(), table[Math.floor(i / WAYS_ROWS)]!));
    const wins = waysWins(grid);
    const moons = grid.filter((c) => c === WAYS_MOON).length;
    let awarded = moons >= WAYS_TRIGGER ? (free ? WAYS_RETRIGGER_SPINS : WAYS_FREE_SPINS) : 0;
    if (free) awarded = Math.min(awarded, WAYS_MAX_FREE_SPINS - played - left);
    const won = Math.min(wins.reduce((a, w) => a + w.pay, 0), cap - total);
    total += won;
    left += awarded;
    spins.push({ free, grid, wins, moons, awarded, total: won });
  };
  if (!buy) run(false);
  while (left > 0 && total < cap) { left--; played++; run(true); }
  return { spins, total, maxed: total >= cap };
}
export const ways = (input: SeedInput, buy = false) => waysPlay(floatStream(input), buy);
