import { assertEdge, floor2, type HouseEdge } from './edge.js';
import { float, floats, type SeedInput } from './rng.js';

function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

// ---------- Keno ----------
export const KENO_NUMBERS = 40;
export const KENO_DRAWN = 10;
export const KENO_MAX_PICKS = 10;
export const KENO_MAX_MULTIPLIER = 1000;
export type KenoRisk = 'low' | 'medium' | 'high';

/** Ten different numbers from 1 to 40, in the order they are drawn. */
export function kenoDraw(input: SeedInput): number[] {
  const left = Array.from({ length: KENO_NUMBERS }, (_, i) => i + 1);
  return floats(input, KENO_DRAWN).map((f) => left.splice(Math.floor(f * left.length), 1)[0]!);
}

/** Chance of exactly `hits` hits with `picks` numbers chosen. */
export function kenoChance(picks: number, hits: number): number {
  return (choose(picks, hits) * choose(KENO_NUMBERS - picks, KENO_DRAWN - hits)) / choose(KENO_NUMBERS, KENO_DRAWN);
}

/** Fewest hits that pay, as a share of the picks, and how steeply pay rises as a result gets rarer. */
const KENO_SHAPE: Record<KenoRisk, { from: number; steep: number }> = {
  low: { from: 0.2, steep: 0.6 }, medium: { from: 0.35, steep: 0.75 }, high: { from: 0.5, steep: 0.9 },
};

/**
 * Multiplier for 0..picks hits: it grows with how unlikely that many hits or more are, up to 1,000x,
 * and is scaled so the expected return equals 1 - edge (before 2-decimal flooring).
 */
export function kenoTable(picks: number, risk: KenoRisk, edge: HouseEdge): number[] {
  assertEdge(edge);
  if (!Number.isInteger(picks) || picks < 1 || picks > KENO_MAX_PICKS) throw new RangeError('pick 1 to 10 numbers');
  const { from, steep } = KENO_SHAPE[risk];
  const first = Math.max(1, Math.ceil(picks * from));
  const chance = Array.from({ length: picks + 1 }, (_, h) => kenoChance(picks, h));
  const shape = chance.map((_, h) => (h < first ? 0 : chance.slice(h).reduce((a, b) => a + b, 0) ** -steep));
  // Raise the scale until the capped table returns 1 - edge.
  let scale = 0;
  for (let i = 0; i < 40; i++) {
    let capped = 0;
    let open = 0;
    shape.forEach((m, h) => { if (m * scale > KENO_MAX_MULTIPLIER) capped += KENO_MAX_MULTIPLIER * chance[h]!; else open += m * chance[h]!; });
    scale = (1 - edge - capped) / open;
  }
  return shape.map((m) => floor2(Math.min(KENO_MAX_MULTIPLIER, m * scale)));
}

export function keno(input: SeedInput, picks: number[], risk: KenoRisk, edge: HouseEdge) {
  if (new Set(picks).size !== picks.length || picks.some((n) => !Number.isInteger(n) || n < 1 || n > KENO_NUMBERS)) throw new RangeError('pick different numbers from 1 to 40');
  const table = kenoTable(picks.length, risk, edge);
  const drawn = kenoDraw(input);
  const hits = picks.filter((n) => drawn.includes(n)).length;
  return { drawn, hits, multiplier: table[hits]! };
}

// ---------- Wheel ----------
export const WHEEL_SEGMENTS = [10, 20, 30, 50] as const;
export type WheelRisk = 'low' | 'medium' | 'high';

/** Multipliers clockwise from the pointer. One segment takes whatever return the others leave over. */
export function wheelTable(segments: number, risk: WheelRisk, edge: HouseEdge): number[] {
  assertEdge(edge);
  if (!(WHEEL_SEGMENTS as readonly number[]).includes(segments)) throw new RangeError('segments must be 10, 20, 30 or 50');
  const small = { low: 1.1, medium: 1.5, high: 0 }[risk];
  const table = Array.from({ length: segments }, (_, i) => ((risk === 'low' ? i % 5 === 4 : i % 2 === 1) ? 0 : small));
  table[0] = 0;
  table[0] = floor2((1 - edge) * segments - table.reduce((a, b) => a + b, 0));
  return table;
}

export function wheel(input: SeedInput, segments: number, risk: WheelRisk, edge: HouseEdge) {
  const table = wheelTable(segments, risk, edge);
  const segment = Math.floor(float(input) * segments);
  return { segment, multiplier: table[segment]! };
}
