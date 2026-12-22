import { floatStream, pickWeighted, type SeedInput } from './rng.js';

/**
 * Yarn Burst: a 7x7 cluster slot.
 *
 * Five or more balls of one colour touching side by side pay, then leave the board and new ones drop
 * in. Every burst in a row moves the chain one step up the multiplier ladder. Three or more paw
 * prints start seven free spins, where the chain no longer resets between spins.
 *
 * Money is counted in hundredths of the bet.
 */
export const YARN_SIZE = 7;
const CELLS = YARN_SIZE * YARN_SIZE;
export const YARN_COLOURS = ['mint', 'blue', 'yellow', 'pink', 'violet', 'orange'] as const;
/** Cell values: 0 to 5 are YARN_COLOURS, 6 is the wild kitten, 7 is a paw print. */
export const YARN_WILD = 6;
export const YARN_PAW = 7;

/** Smallest cluster in each pay band. */
export const YARN_BANDS = [5, 6, 7, 8, 10, 12, 15] as const;
/** Pay per colour and band, in hundredths of the bet. */
export const YARN_PAYS: readonly (readonly number[])[] = [
  [20, 30, 40, 70, 150, 300, 1000], [20, 35, 50, 80, 170, 400, 1400], [30, 45, 60, 100, 200, 500, 1800],
  [40, 60, 90, 150, 300, 800, 3000], [60, 90, 130, 220, 500, 1200, 5000], [90, 130, 200, 350, 800, 2000, 10000],
];
/** Multiplier for the 1st, 2nd, 3rd... burst of a chain. The last value repeats. */
export const YARN_CHAIN = [1, 2, 3, 4, 5, 7, 10, 15, 20, 30, 50] as const;
export const YARN_TRIGGER = 3;
export const YARN_FREE_SPINS = 7;
export const YARN_RETRIGGER_SPINS = 3;
export const YARN_MAX_FREE_SPINS = 25;
export const YARN_MAX_WIN = 5000;
export const YARN_BUY_PRICE = 70;

const BASE_WEIGHTS = [190, 180, 170, 155, 140, 125, 21, 6];
const FREE_WEIGHTS = [190, 180, 170, 155, 140, 125, 59.8, 6];

export interface YarnCluster { colour: number; cells: number[]; pay: number }
export interface YarnStep {
  /** Column by column, top to bottom: cell = column * 7 + row. */
  grid: number[];
  clusters: YarnCluster[];
  /** Chain multiplier applied to these clusters. */
  multiplier: number;
}
export interface YarnSpin { free: boolean; steps: YarnStep[]; paws: number; total: number; awarded: number }
export interface YarnResult { spins: YarnSpin[]; total: number; maxed: boolean }

export function yarnPay(colour: number, size: number): number {
  let band = -1;
  while (band + 1 < YARN_BANDS.length && size >= YARN_BANDS[band + 1]!) band++;
  return band < 0 ? 0 : YARN_PAYS[colour]![band]!;
}

const NEIGHBOURS = Array.from({ length: CELLS }, (_, i) => {
  const col = Math.floor(i / YARN_SIZE), row = i % YARN_SIZE;
  return [col > 0 ? i - YARN_SIZE : -1, col < YARN_SIZE - 1 ? i + YARN_SIZE : -1, row > 0 ? i - 1 : -1, row < YARN_SIZE - 1 ? i + 1 : -1].filter((n) => n >= 0);
});

/** Groups of five or more touching cells of one colour. A wild counts for every colour it touches. */
export function yarnClusters(grid: readonly number[]): YarnCluster[] {
  const out: YarnCluster[] = [];
  const seen = new Set<number>(); // coloured cells only, so a wild can join several clusters
  for (let start = 0; start < CELLS; start++) {
    const colour = grid[start]!;
    if (colour >= YARN_WILD || seen.has(start)) continue;
    const cells = [start];
    const inside = new Set(cells);
    for (let k = 0; k < cells.length; k++) {
      for (const n of NEIGHBOURS[cells[k]!]!) {
        if (!inside.has(n) && (grid[n] === colour || grid[n] === YARN_WILD)) { inside.add(n); cells.push(n); }
      }
    }
    for (const c of cells) if (grid[c] === colour) seen.add(c);
    if (cells.length >= 5) out.push({ colour, cells: cells.sort((a, b) => a - b), pay: yarnPay(colour, cells.length) });
  }
  return out;
}

export function yarnPlay(next: () => number, buy = false): YarnResult {
  const cap = YARN_MAX_WIN * 100;
  const spins: YarnSpin[] = [];
  let total = 0;
  let chain = 0;
  let left = buy ? YARN_FREE_SPINS : 0;
  let played = 0;
  const run = (free: boolean) => {
    const weights = free ? FREE_WEIGHTS : BASE_WEIGHTS;
    const draw = () => pickWeighted(next(), weights);
    if (!free) chain = 0;
    let grid = Array.from({ length: CELLS }, draw);
    const steps: YarnStep[] = [];
    let won = 0;
    for (;;) {
      const clusters = yarnClusters(grid);
      const multiplier = YARN_CHAIN[Math.min(chain, YARN_CHAIN.length - 1)]!;
      steps.push({ grid, clusters, multiplier });
      if (clusters.length === 0) break;
      won += clusters.reduce((a, c) => a + c.pay, 0) * multiplier;
      chain++;
      const gone = new Set(clusters.flatMap((c) => c.cells));
      const fallen: number[] = [];
      for (let col = 0; col < YARN_SIZE; col++) {
        const kept: number[] = [];
        for (let row = 0; row < YARN_SIZE; row++) if (!gone.has(col * YARN_SIZE + row)) kept.push(grid[col * YARN_SIZE + row]!);
        fallen.push(...Array.from({ length: YARN_SIZE - kept.length }, draw), ...kept);
      }
      grid = fallen;
    }
    const paws = grid.filter((c) => c === YARN_PAW).length;
    let awarded = paws >= YARN_TRIGGER ? (free ? YARN_RETRIGGER_SPINS : YARN_FREE_SPINS) : 0;
    if (free) awarded = Math.min(awarded, YARN_MAX_FREE_SPINS - played - left);
    won = Math.min(won, cap - total);
    total += won;
    left += awarded;
    spins.push({ free, steps, paws, total: won, awarded });
  };
  if (!buy) run(false);
  chain = 0;
  while (left > 0 && total < cap) { left--; played++; run(true); }
  return { spins, total, maxed: total >= cap };
}

export function yarn(input: SeedInput, buy = false): YarnResult {
  return yarnPlay(floatStream(input), buy);
}
