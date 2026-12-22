import { floatStream, pickWeighted, type SeedInput } from './rng.js';

/**
 * Ember Wyrm: six reels of four rows and 4,096 ways. A symbol pays when it is on three or more reels
 * in a row from the left, once for every way through them. The dragon may breathe on the middle four
 * reels: a burning reel is wild from top to bottom and carries a multiplier.
 *
 * Three or more eggs start free spins, where a burning reel burns to the end and grows by one each
 * time the dragon breathes on it again. The first free spin always brings a breath.
 *
 * Money is counted in hundredths of the bet.
 */
export const EMBER_REELS = 6;
export const EMBER_ROWS = 4;
export const EMBER_SYMBOLS = ['shard-jade', 'shard-ice', 'shard-violet', 'shard-amber', 'goblet', 'shield', 'sword', 'wyrmcrown'] as const;
/** Cell values: 0 to 7 are EMBER_SYMBOLS, 8 is the dragon-eye wild and 9 is an egg. */
export const EMBER_WILD = 8;
export const EMBER_EGG = 9;
/** Pay for 3, 4, 5 and 6 reels, for each way. */
export const EMBER_PAYS: readonly (readonly [number, number, number, number])[] = [
  [1, 3, 6, 15], [1, 3, 7, 18], [2, 4, 8, 20], [2, 4, 10, 25], [3, 8, 20, 50], [4, 10, 25, 80], [5, 15, 45, 130], [8, 25, 80, 300],
];
export const EMBER_TRIGGER = 3;
export const EMBER_FREE_SPINS = 10;
export const EMBER_RETRIGGER_SPINS = 3;
export const EMBER_MAX_FREE_SPINS = 30;
export const EMBER_MAX_WIN = 10_000;
export const EMBER_BUY_PRICE = 84;

const WEIGHTS = [170, 162, 150, 140, 104, 84, 62, 44];
const EGG = 14;
const WILD = 18;
/** Wilds only land on the four middle reels. */
const TABLES = Array.from({ length: EMBER_REELS }, (_, r) => [...WEIGHTS, r > 0 && r < 5 ? WILD : 0, EGG]);
/** Chance of a breath on one spin, in the base game and in free spins. */
const BREATH = [0.0435, 0.13] as const;
/** Base game: how many reels burn (1, 2, 3) and at what multiplier (1, 2, 3, 5). */
const REEL_COUNT = [75, 21, 4];
const HEAT = [70, 20, 8, 2];
const HEATS = [1, 2, 3, 5];

export interface EmberWin { symbol: number; reels: number; ways: number; pay: number }
export interface EmberSpin {
  free: boolean;
  /** Reel by reel, top to bottom. Burning reels keep what landed under the fire, so eggs still count. */
  grid: number[];
  /** Reels the dragon breathed on in this spin. */
  breath: number[];
  /** Multiplier of each burning reel, 0 where nothing burns. */
  burning: number[];
  wins: EmberWin[];
  eggs: number;
  awarded: number;
  total: number;
}
export interface EmberResult { spins: EmberSpin[]; total: number; maxed: boolean }

export function emberWins(grid: readonly number[], burning: readonly number[]): EmberWin[] {
  const wins: EmberWin[] = [];
  for (let symbol = 0; symbol < EMBER_SYMBOLS.length; symbol++) {
    let ways = 1;
    let reels = 0;
    for (; reels < EMBER_REELS; reels++) {
      let n = 0;
      if (burning[reels]) n = EMBER_ROWS * burning[reels]!;
      else for (let row = 0; row < EMBER_ROWS; row++) { const c = grid[reels * EMBER_ROWS + row]!; if (c === symbol || c === EMBER_WILD) n++; }
      if (n === 0) break;
      ways *= n;
    }
    if (reels >= 3) wins.push({ symbol, reels, ways, pay: EMBER_PAYS[symbol]![reels - 3]! * ways });
  }
  return wins;
}

/** Plays a whole round, free spins included, from a stream of numbers in [0, 1). */
export function emberPlay(next: () => number, buy = false): EmberResult {
  const cap = EMBER_MAX_WIN * 100;
  const spins: EmberSpin[] = [];
  let total = 0;
  let left = buy ? EMBER_FREE_SPINS : 0;
  let played = 0;
  let fire = new Array<number>(EMBER_REELS).fill(0);
  const run = (free: boolean) => {
    const grid = Array.from({ length: EMBER_REELS * EMBER_ROWS }, (_, i) => pickWeighted(next(), TABLES[Math.floor(i / EMBER_ROWS)]!));
    const burning = free ? [...fire] : new Array<number>(EMBER_REELS).fill(0);
    const breath: number[] = [];
    if ((free && played === 1) || next() < BREATH[free ? 1 : 0]) {
      const open = [1, 2, 3, 4];
      for (let n = free ? 1 : 1 + pickWeighted(next(), REEL_COUNT); n > 0; n--) {
        const reel = open.splice(Math.floor(next() * open.length), 1)[0]!;
        breath.push(reel);
        burning[reel] = free ? burning[reel]! + 1 : HEATS[pickWeighted(next(), HEAT)]!;
      }
    }
    if (free) fire = burning;
    const wins = emberWins(grid, burning);
    const eggs = grid.filter((c) => c === EMBER_EGG).length;
    let awarded = eggs >= EMBER_TRIGGER ? (free ? EMBER_RETRIGGER_SPINS : EMBER_FREE_SPINS) : 0;
    if (free) awarded = Math.min(awarded, EMBER_MAX_FREE_SPINS - played - left);
    const won = Math.min(wins.reduce((a, w) => a + w.pay, 0), cap - total);
    total += won;
    left += awarded;
    spins.push({ free, grid, breath, burning, wins, eggs, awarded, total: won });
  };
  if (!buy) run(false);
  while (left > 0 && total < cap) { left--; played++; run(true); }
  return { spins, total, maxed: total >= cap };
}
export const ember = (input: SeedInput, buy = false): EmberResult => emberPlay(floatStream(input), buy);
