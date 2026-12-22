import { CATWALK_LINES } from './catwalk.js';
import { floatStream, pickWeighted, type SeedInput } from './rng.js';

/**
 * Golden Haul: a five-reel, ten-line slot with a hold-and-respin bonus. Coins carry prizes. Five or
 * more on one board stay in place and start three respins; every new coin sets the respins back to
 * three. At the end all coins pay, and a full board adds the grand haul.
 *
 * Money is counted in hundredths of the total bet.
 */
export const HAUL_REELS = 5;
export const HAUL_ROWS = 3;
const CELLS = HAUL_REELS * HAUL_ROWS;
export const HAUL_LINES = CATWALK_LINES;
export const HAUL_SYMBOLS = ['shell', 'fish', 'crab', 'sushi', 'anchor', 'chest'] as const;
/** Cell values: 0 to 5 are HAUL_SYMBOLS, 6 is the wild cat, 7 is a coin. */
export const HAUL_WILD = 6;
export const HAUL_COIN = 7;
/** Pay for 3, 4 and 5 in a line. */
export const HAUL_PAYS: readonly (readonly [number, number, number])[] = [[60, 150, 550], [70, 220, 850], [100, 320, 1200], [160, 550, 2200], [300, 1300, 5000], [600, 2800, 12500]];
export const HAUL_COINS = [50, 100, 200, 300, 500, 1000, 2500, 10000] as const;
export const HAUL_TRIGGER = 5;
export const HAUL_RESPINS = 3;
export const HAUL_GRAND = 100_000;
export const HAUL_MAX_WIN = 2500;
export const HAUL_BUY_PRICE = 22;

const WEIGHTS = [200, 180, 155, 120, 80, 50, 24, 88];
const COIN_WEIGHTS = [300, 260, 170, 110, 70, 30, 8, 1.2];
const RESPIN_COIN = 0.058;

export interface HaulWin { line: number; symbol: number; count: number; pay: number }
/** `coins` holds each cell's prize, 0 without a coin. In the bonus, `left` is how many respins remain. */
export interface HaulSpin { grid: number[]; coins: number[]; wins: HaulWin[]; bonus: boolean; left: number; grand: boolean; total: number }

export function haulWins(grid: readonly number[]): HaulWin[] {
  return HAUL_LINES.flatMap((rows, line) => {
    const cells = rows.map((row, reel) => grid[reel * HAUL_ROWS + row]!);
    const symbol = cells.find((c) => c !== HAUL_WILD) ?? HAUL_SYMBOLS.length - 1;
    if (symbol === HAUL_COIN) return [];
    let count = 0;
    while (count < HAUL_REELS && (cells[count] === symbol || cells[count] === HAUL_WILD)) count++;
    return count >= 3 ? [{ line, symbol, count, pay: HAUL_PAYS[symbol]![count - 3]! }] : [];
  });
}

export function haulPlay(next: () => number, buy = false): { spins: HaulSpin[]; total: number; maxed: boolean } {
  const cap = HAUL_MAX_WIN * 100;
  const prize = () => HAUL_COINS[pickWeighted(next(), COIN_WEIGHTS)]!;
  const spins: HaulSpin[] = [];
  let grid: number[];
  if (buy) {
    // A bought bonus starts with exactly five coins on an otherwise empty board (cell value -1).
    const left = Array.from({ length: CELLS }, (_, i) => i);
    grid = new Array<number>(CELLS).fill(-1);
    for (let i = 0; i < HAUL_TRIGGER; i++) grid[left.splice(Math.floor(next() * left.length), 1)[0]!] = HAUL_COIN;
  } else grid = Array.from({ length: CELLS }, () => pickWeighted(next(), WEIGHTS));
  let coins: number[] = grid.map((c) => (c === HAUL_COIN ? prize() : 0));
  const wins = buy ? [] : haulWins(grid);
  let total = Math.min(wins.reduce((a, w) => a + w.pay, 0), cap);
  let count = coins.filter(Boolean).length;
  let left = count >= HAUL_TRIGGER ? HAUL_RESPINS : 0;
  spins.push({ grid, coins, wins, bonus: buy, left, grand: false, total });
  while (left > 0) {
    left--;
    coins = coins.map((v) => v || (next() < RESPIN_COIN ? prize() : 0));
    const now = coins.filter(Boolean).length;
    if (now > count) { count = now; left = HAUL_RESPINS; }
    const grand = count === CELLS;
    if (grand) left = 0;
    const won = left > 0 ? 0 : Math.min(coins.reduce<number>((a, b) => a + b, 0) + (grand ? HAUL_GRAND : 0), cap - total);
    total += won;
    spins.push({ grid: coins.map((v) => (v ? HAUL_COIN : -1)), coins, wins: [], bonus: true, left, grand, total: won });
  }
  return { spins, total, maxed: total >= cap };
}
export const haul = (input: SeedInput, buy = false) => haulPlay(floatStream(input), buy);
