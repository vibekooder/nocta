import { assertEdge, floor2, type HouseEdge } from './edge.js';
import { float, floats, type SeedInput } from './rng.js';

// ---------- Dice ----------
export interface DiceBet { target: number; direction: 'over' | 'under' }
export interface DiceResult { roll: number; win: boolean; multiplier: number; winChance: number }

/** Roll in 0.00..100.00 (10001 equally likely values). */
export function diceRoll(input: SeedInput): number {
  return Math.floor(float(input) * 10001) / 100;
}

export function diceWinChance(bet: DiceBet): number {
  const chance = bet.direction === 'over' ? 100 - bet.target : bet.target;
  if (!(chance >= 0.01 && chance <= 98)) throw new RangeError('win chance must be between 0.01% and 98%');
  return chance;
}

export function diceMultiplier(bet: DiceBet, edge: HouseEdge): number {
  assertEdge(edge);
  // Over: wins when roll > target (target excluded). Under: roll < target.
  const winning = bet.direction === 'over'
    ? Math.round((100 - bet.target) * 100)
    : Math.round(bet.target * 100);
  return floor2(((1 - edge) * 10001) / winning);
}

export function dice(input: SeedInput, bet: DiceBet, edge: HouseEdge): DiceResult {
  const winChance = diceWinChance(bet);
  const roll = diceRoll(input);
  const win = bet.direction === 'over' ? roll > bet.target : roll < bet.target;
  return { roll, win, multiplier: win ? diceMultiplier(bet, edge) : 0, winChance };
}

// ---------- Limbo ----------
export const LIMBO_MAX_MULTIPLIER = 1_000_000;

/** P(result >= m) = (1 - edge) / m for m >= 1. */
export function limboResult(input: SeedInput, edge: HouseEdge): number {
  assertEdge(edge);
  const f = float(input);
  const raw = (1 - edge) / (1 - f);
  return Math.min(LIMBO_MAX_MULTIPLIER, Math.max(1, floor2(raw)));
}

export function limbo(input: SeedInput, target: number, edge: HouseEdge) {
  if (!(target >= 1.01 && target <= LIMBO_MAX_MULTIPLIER)) throw new RangeError('target must be 1.01 to 1,000,000');
  const result = limboResult(input, edge);
  const win = result >= target;
  return { result, win, multiplier: win ? target : 0 };
}

// ---------- Coinflip ----------
export type CoinSide = 'heads' | 'tails';
export function coinflip(input: SeedInput, pick: CoinSide, edge: HouseEdge) {
  assertEdge(edge);
  const side: CoinSide = float(input) < 0.5 ? 'heads' : 'tails';
  const win = side === pick;
  return { side, win, multiplier: win ? floor2(2 * (1 - edge)) : 0 };
}

// ---------- Roulette (single zero) ----------
export function roulettePocket(input: SeedInput): number {
  return Math.floor(float(input) * 37);
}

// ---------- Mines ----------
export const MINES_TILES = 25;

/** Fisher-Yates order of the 25 tiles; the first `mines` entries are mines. */
export function minesLayout(input: SeedInput, mines: number): number[] {
  if (!Number.isInteger(mines) || mines < 1 || mines > 24) throw new RangeError('mines must be 1 to 24');
  const remaining = Array.from({ length: MINES_TILES }, (_, i) => i);
  const fs = floats(input, mines);
  const picked: number[] = [];
  for (let i = 0; i < mines; i++) {
    const j = Math.floor(fs[i]! * remaining.length);
    picked.push(remaining.splice(j, 1)[0]!);
  }
  return picked.sort((a, b) => a - b);
}

function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

/** Payout after revealing `safe` gems with `mines` mines on the board. */
export function minesMultiplier(mines: number, safe: number, edge: HouseEdge): number {
  assertEdge(edge);
  if (safe < 0 || safe > MINES_TILES - mines) throw new RangeError('invalid number of revealed tiles');
  if (safe === 0) return 1;
  return floor2(((1 - edge) * choose(MINES_TILES, safe)) / choose(MINES_TILES - mines, safe));
}

// ---------- Plinko ----------
export type PlinkoRisk = 'low' | 'medium' | 'high';
export const PLINKO_ROWS = [8, 9, 10, 11, 12, 13, 14, 15, 16] as const;
const RISK_CURVE: Record<PlinkoRisk, number> = { low: 0.35, medium: 0.75, high: 1.25 };

/** Ball path: one float per row, 'R' when f >= 0.5. Bucket = number of rights. */
export function plinkoPath(input: SeedInput, rows: number): { path: ('L' | 'R')[]; bucket: number } {
  if (!(PLINKO_ROWS as readonly number[]).includes(rows)) throw new RangeError('rows must be 8 to 16');
  const path = floats(input, rows).map((f) => (f < 0.5 ? 'L' : 'R') as 'L' | 'R');
  return { path, bucket: path.filter((p) => p === 'R').length };
}

/**
 * Payout table: multipliers rise exponentially from the centre by risk level,
 * then are scaled so the expected return equals 1 - edge (before 2-decimal flooring).
 */
export function plinkoTable(rows: number, risk: PlinkoRisk, edge: HouseEdge): number[] {
  assertEdge(edge);
  const centre = rows / 2;
  const shape = Array.from({ length: rows + 1 }, (_, k) => Math.exp(RISK_CURVE[risk] * Math.abs(k - centre)));
  const probs = Array.from({ length: rows + 1 }, (_, k) => choose(rows, k) / 2 ** rows);
  const ev = shape.reduce((s, m, k) => s + m * probs[k]!, 0);
  return shape.map((m) => floor2((m * (1 - edge)) / ev));
}

export function plinko(input: SeedInput, rows: number, risk: PlinkoRisk, edge: HouseEdge) {
  const { path, bucket } = plinkoPath(input, rows);
  return { path, bucket, multiplier: plinkoTable(rows, risk, edge)[bucket]! };
}

// ---------- Cards (blackjack, baccarat) ----------
export const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'] as const;
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
export interface Card { index: number; rank: (typeof RANKS)[number]; suit: (typeof SUITS)[number] }

export function cardFromIndex(index: number): Card {
  return { index, rank: RANKS[index % 13]!, suit: SUITS[Math.floor(index / 13)]! };
}

/** Infinite-deck model: each draw is floor(f * 52), independent of earlier draws. */
export function drawCards(input: SeedInput, count: number): Card[] {
  return floats(input, count).map((f) => cardFromIndex(Math.floor(f * 52)));
}
