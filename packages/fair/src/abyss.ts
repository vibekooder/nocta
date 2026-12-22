import { floatStream, pickWeighted, type SeedInput } from './rng.js';

/**
 * Abyss Eight: a 7x7 cluster slot. Five or more touching symbols pay and leave, and new ones sink in.
 * A cell that has paid glows; every further win on it doubles its multiplier, up to 128. A cluster is
 * multiplied by the sum of the multipliers under it. When the board has gone quiet, a tentacle may
 * sweep one kind of symbol away and set it moving again.
 *
 * Four or more pearls start free spins, where the glowing cells stay to the end.
 *
 * Money is counted in hundredths of the bet.
 */
export const ABYSS_SIZE = 7;
const CELLS = ABYSS_SIZE * ABYSS_SIZE;
export const ABYSS_SYMBOLS = ['starfish', 'conch', 'coral', 'jelly', 'puffer', 'seahorse', 'divehelm'] as const;
/** Cell values: 0 to 6 are ABYSS_SYMBOLS, 7 is a pearl. */
export const ABYSS_PEARL = 7;
/** Smallest cluster of each pay step. */
export const ABYSS_CLUSTERS = [5, 7, 9, 12, 15] as const;
export const ABYSS_PAYS: readonly (readonly number[])[] = [
  [30, 50, 100, 280, 1400], [35, 65, 125, 350, 2000], [40, 80, 170, 500, 2800], [55, 110, 220, 700, 4000], [80, 170, 350, 1200, 6000], [120, 240, 550, 2000, 9000], [180, 420, 1100, 4000, 15_000],
];
export const ABYSS_TOP_SPOT = 128;
export const ABYSS_TRIGGER = 4;
export const ABYSS_FREE_SPINS = 10;
export const ABYSS_RETRIGGER_SPINS = 3;
export const ABYSS_MAX_FREE_SPINS = 30;
export const ABYSS_MAX_WIN = 10_000;
export const ABYSS_BUY_PRICE = 89;

const WEIGHTS = [
  [230, 205, 180, 140, 105, 80, 60, 13.79],
  [262, 220, 178, 131, 94, 66, 46, 12],
] as const;
const SWEEP = [0.13, 0.41] as const;

export interface AbyssWin { symbol: number; cells: number[]; multiplier: number; pay: number }
export interface AbyssStep {
  /** Column by column, top to bottom: cell = column * 7 + row. */
  grid: number[];
  /** State of each cell before this step's wins: 0 dark, 1 glowing, 2 and up a multiplier. */
  spots: number[];
  wins: AbyssWin[];
  /** Symbol a tentacle sweeps away after this board, or null. */
  swept: number | null;
}
export interface AbyssSpin { free: boolean; steps: AbyssStep[]; pearls: number; awarded: number; total: number }
export interface AbyssResult { spins: AbyssSpin[]; total: number; maxed: boolean }

export function abyssPay(symbol: number, size: number): number {
  let step = -1;
  while (step + 1 < ABYSS_CLUSTERS.length && size >= ABYSS_CLUSTERS[step + 1]!) step++;
  return step < 0 ? 0 : ABYSS_PAYS[symbol]![step]!;
}

export function abyssWins(grid: readonly number[], spots: readonly number[]): AbyssWin[] {
  const seen = new Uint8Array(CELLS);
  const wins: AbyssWin[] = [];
  for (let start = 0; start < CELLS; start++) {
    if (seen[start] || grid[start] === ABYSS_PEARL) continue;
    const symbol = grid[start]!;
    const cells = [start];
    seen[start] = 1;
    for (let k = 0; k < cells.length; k++) {
      const c = cells[k]!;
      const row = c % ABYSS_SIZE;
      for (const n of [c - ABYSS_SIZE, c + ABYSS_SIZE, row > 0 ? c - 1 : -1, row < ABYSS_SIZE - 1 ? c + 1 : -1]) {
        if (n >= 0 && n < CELLS && !seen[n] && grid[n] === symbol) { seen[n] = 1; cells.push(n); }
      }
    }
    if (cells.length < ABYSS_CLUSTERS[0]) continue;
    const multiplier = Math.max(1, cells.reduce((a, c) => a + (spots[c]! > 1 ? spots[c]! : 0), 0));
    wins.push({ symbol, cells, multiplier, pay: abyssPay(symbol, cells.length) * multiplier });
  }
  return wins;
}

/** Plays a whole round, free spins included, from a stream of numbers in [0, 1). */
export function abyssPlay(next: () => number, buy = false): AbyssResult {
  const cap = ABYSS_MAX_WIN * 100;
  const spins: AbyssSpin[] = [];
  let total = 0;
  let left = buy ? ABYSS_FREE_SPINS : 0;
  let played = 0;
  let kept = new Array<number>(CELLS).fill(0);
  const run = (free: boolean) => {
    const draw = () => pickWeighted(next(), WEIGHTS[free ? 1 : 0]);
    let grid = Array.from({ length: CELLS }, draw);
    let spots = free ? kept : new Array<number>(CELLS).fill(0);
    const steps: AbyssStep[] = [];
    let win = 0;
    let sweeps = free ? 2 : 1;
    for (;;) {
      const wins = abyssWins(grid, spots);
      const step: AbyssStep = { grid, spots, wins, swept: null };
      steps.push(step);
      const gone = new Set(wins.flatMap((w) => w.cells));
      if (wins.length) {
        win += wins.reduce((a, w) => a + w.pay, 0);
        spots = spots.map((s, i) => (gone.has(i) ? Math.min(ABYSS_TOP_SPOT, s === 0 ? 1 : s * 2) : s));
      } else {
        if (sweeps === 0 || next() >= SWEEP[free ? 1 : 0]) break;
        sweeps--;
        const present = [...new Set(grid)].filter((s) => s !== ABYSS_PEARL).sort((a, b) => a - b);
        step.swept = present[Math.floor(next() * present.length)]!;
        grid.forEach((s, i) => { if (s === step.swept) gone.add(i); });
      }
      const fallen: number[] = [];
      for (let col = 0; col < ABYSS_SIZE; col++) {
        const stay = grid.slice(col * ABYSS_SIZE, (col + 1) * ABYSS_SIZE).filter((_, r) => !gone.has(col * ABYSS_SIZE + r));
        fallen.push(...Array.from({ length: ABYSS_SIZE - stay.length }, draw), ...stay);
      }
      grid = fallen;
      if (total + win >= cap) { steps.push({ grid, spots, wins: [], swept: null }); break; }
    }
    if (free) kept = spots;
    const pearls = grid.filter((c) => c === ABYSS_PEARL).length;
    let awarded = pearls >= ABYSS_TRIGGER ? (free ? ABYSS_RETRIGGER_SPINS : ABYSS_FREE_SPINS) : 0;
    if (free) awarded = Math.min(awarded, ABYSS_MAX_FREE_SPINS - played - left);
    const won = Math.min(win, cap - total);
    total += won;
    left += awarded;
    spins.push({ free, steps, pearls, awarded, total: won });
  };
  if (!buy) run(false);
  while (left > 0 && total < cap) { left--; played++; run(true); }
  return { spins, total, maxed: total >= cap };
}
export const abyss = (input: SeedInput, buy = false): AbyssResult => abyssPlay(floatStream(input), buy);
