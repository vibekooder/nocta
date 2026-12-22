import { CATWALK_LINES } from './catwalk.js';
import { floatStream, pickWeighted, type SeedInput } from './rng.js';

/**
 * Cat Temple: a five-reel, ten-line slot. The golden idol is wild and also starts ten free spins when
 * three or more land. One symbol is drawn for those spins; when it is on enough reels to pay, it
 * grows to fill them and pays on every line, even with a gap between the reels.
 *
 * Money is counted in hundredths of the total bet.
 */
export const TEMPLE_REELS = 5;
export const TEMPLE_ROWS = 3;
export const TEMPLE_LINES = CATWALK_LINES;
export const TEMPLE_SYMBOLS = ['urn', 'ankh', 'scarab', 'pyramid', 'gem', 'crown'] as const;
/** Cell values: 0 to 5 are TEMPLE_SYMBOLS, 6 is the idol. */
export const TEMPLE_IDOL = 6;
export const TEMPLE_PAYS: readonly (readonly [number, number, number])[] = [[20, 85, 300], [20, 95, 360], [30, 145, 550], [50, 240, 950], [90, 600, 2400], [180, 1500, 9000]];
/** What 3, 4 and 5 idols pay by themselves. */
export const TEMPLE_IDOL_PAYS = [200, 2000, 20000] as const;
export const TEMPLE_FREE_SPINS = 10;
export const TEMPLE_MAX_FREE_SPINS = 40;
export const TEMPLE_MAX_WIN = 5000;
export const TEMPLE_BUY_PRICE = 49;

const WEIGHTS = [230, 220, 180, 130, 80, 45, 28.18];
const GROW_WEIGHTS = [22, 22, 20, 16, 12, 8];

export interface TempleWin { line: number; symbol: number; count: number; pay: number }
export interface TempleSpin {
  free: boolean; grid: number[]; wins: TempleWin[]; idols: number; idolPay: number; awarded: number;
  /** Reels the chosen symbol grew over, and what that paid across all lines. */
  grown: number[]; grownPay: number; total: number;
}

export function templeWins(grid: readonly number[]): TempleWin[] {
  return TEMPLE_LINES.flatMap((rows, line) => {
    const cells = rows.map((row, reel) => grid[reel * TEMPLE_ROWS + row]!);
    const symbol = cells.find((c) => c !== TEMPLE_IDOL) ?? TEMPLE_SYMBOLS.length - 1;
    let count = 0;
    while (count < TEMPLE_REELS && (cells[count] === symbol || cells[count] === TEMPLE_IDOL)) count++;
    return count >= 3 ? [{ line, symbol, count, pay: TEMPLE_PAYS[symbol]![count - 3]! }] : [];
  });
}

export function templePlay(next: () => number, buy = false): { spins: TempleSpin[]; total: number; maxed: boolean; symbol: number | null } {
  const cap = TEMPLE_MAX_WIN * 100;
  const spins: TempleSpin[] = [];
  let total = 0;
  let left = 0;
  let played = 0;
  let symbol: number | null = null;
  const run = (free: boolean) => {
    const grid = Array.from({ length: TEMPLE_REELS * TEMPLE_ROWS }, () => pickWeighted(next(), WEIGHTS));
    const wins = templeWins(grid);
    const idols = grid.filter((c) => c === TEMPLE_IDOL).length;
    const idolPay = idols >= 3 ? TEMPLE_IDOL_PAYS[Math.min(idols, 5) - 3]! : 0;
    const on = free ? Array.from({ length: TEMPLE_REELS }, (_, r) => r).filter((r) => grid.slice(r * TEMPLE_ROWS, (r + 1) * TEMPLE_ROWS).includes(symbol!)) : [];
    const grown = on.length >= 3 ? on : [];
    const grownPay = grown.length ? TEMPLE_PAYS[symbol!]![grown.length - 3]! * TEMPLE_LINES.length : 0;
    let awarded = idols >= 3 ? TEMPLE_FREE_SPINS : 0;
    if (free) awarded = Math.min(awarded, TEMPLE_MAX_FREE_SPINS - played - left);
    const won = Math.min(wins.reduce((a, w) => a + w.pay, 0) + idolPay + grownPay, cap - total);
    total += won;
    left += awarded;
    spins.push({ free, grid, wins, idols, idolPay, awarded, grown, grownPay, total: won });
  };
  if (buy) left = TEMPLE_FREE_SPINS; else run(false);
  if (left > 0) symbol = pickWeighted(next(), GROW_WEIGHTS);
  while (left > 0 && total < cap) { left--; played++; run(true); }
  return { spins, total, maxed: total >= cap, symbol };
}
export const temple = (input: SeedInput, buy = false) => templePlay(floatStream(input), buy);
