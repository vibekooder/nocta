/** House edge expressed as a fraction, for example 0.01 for 1%. */
export type HouseEdge = number;

export function assertEdge(edge: HouseEdge): void {
  if (!(edge >= 0 && edge < 0.2)) throw new RangeError('house edge must be in [0, 0.2)');
}

/** Rounds a multiplier down to 2 decimals so rounding always favours neither side upward. */
export function floor2(x: number): number {
  return Math.floor(x * 100 + 1e-9) / 100;
}
