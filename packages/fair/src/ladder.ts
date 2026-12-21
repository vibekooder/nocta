import { assertEdge, floor2, type HouseEdge } from './edge.js';
import { cardFromIndex, type Card } from './games.js';
import { floats, type SeedInput } from './rng.js';

/**
 * Hilo, Towers and Street Cat: climb one step at a time, cash out whenever you like, lose the stake
 * on a wrong step. Each is a pure function of the seed input and the player's actions, so a settled
 * round can be replayed by anyone once the server seed is revealed.
 */
export const LADDER_GAMES = ['hilo', 'towers', 'street'] as const;
export type LadderGame = (typeof LADDER_GAMES)[number];
export type LadderLevel = 'easy' | 'medium' | 'hard' | 'expert';
export const LADDER_LEVELS = ['easy', 'medium', 'hard', 'expert'] as const;

export interface LadderState {
  /** 'top' means the last step was reached, so the round pays out by itself. */
  status: 'active' | 'lost' | 'top';
  /** Correct steps so far. Cashing out needs at least one. */
  steps: number;
  /** What cashing out returns now, per unit staked. 0 once lost. */
  multiplier: number;
  /** Multiplier after each action that is available now. */
  next: Record<string, number>;
  /** What the player may see at this point. Never holds anything about a step not taken yet. */
  view: Record<string, unknown>;
}

// ---------- Hilo ----------
export const HILO_MAX_CARDS = 52;
/** Ace is 1, king is 13. */
export const hiloRank = (card: Card) => (card.index % 13) + 1;

/** Chance of each guess. On an ace or a king one side would always win, so that side is strict and "same" is offered. */
export function hiloChances(rank: number): Record<string, number> {
  if (rank === 1) return { higher: 12 / 13, same: 1 / 13 };
  if (rank === 13) return { lower: 12 / 13, same: 1 / 13 };
  return { higher: (14 - rank) / 13, lower: rank / 13 }; // both include a card of the same rank
}

function hilo(input: SeedInput, actions: readonly string[], edge: HouseEdge): LadderState {
  if (actions.length >= HILO_MAX_CARDS) throw new RangeError('no cards left');
  const cards = floats(input, actions.length + 1).map((f) => cardFromIndex(Math.floor(f * 52)));
  let fair = 1;
  let steps = 0;
  let lost = false;
  actions.forEach((action, i) => {
    if (lost) throw new RangeError('the round is over');
    if (action === 'skip') return;
    const from = hiloRank(cards[i]!), to = hiloRank(cards[i + 1]!);
    const p = hiloChances(from)[action];
    if (p === undefined) throw new RangeError('that guess is not offered on this card');
    const right = action === 'same' ? to === from : from === 1 || from === 13 ? to !== from : action === 'higher' ? to >= from : to <= from;
    if (right) { fair /= p; steps++; } else lost = true;
  });
  const pay = (x: number) => floor2((1 - edge) * x);
  const top = !lost && actions.length === HILO_MAX_CARDS - 1;
  const next: Record<string, number> = {};
  if (!lost && !top) for (const [k, p] of Object.entries(hiloChances(hiloRank(cards.at(-1)!)))) next[k] = pay(fair / p);
  return { status: lost ? 'lost' : top ? 'top' : 'active', steps, multiplier: lost ? 0 : steps ? pay(fair) : 1, next, view: { cards } };
}

// ---------- Towers ----------
export const TOWERS_ROWS = 8;
export const TOWERS_LEVELS: Record<LadderLevel, { tiles: number; traps: number }> = {
  easy: { tiles: 4, traps: 1 }, medium: { tiles: 3, traps: 1 }, hard: { tiles: 2, traps: 1 }, expert: { tiles: 3, traps: 2 },
};

/** Trap tiles of every row, bottom row first. */
export function towersLayout(input: SeedInput, level: LadderLevel): number[][] {
  const { tiles, traps } = TOWERS_LEVELS[level];
  const fs = floats(input, TOWERS_ROWS * traps);
  return Array.from({ length: TOWERS_ROWS }, (_, row) => {
    const left = Array.from({ length: tiles }, (_, i) => i);
    return Array.from({ length: traps }, (_, k) => left.splice(Math.floor(fs[row * traps + k]! * left.length), 1)[0]!).sort((a, b) => a - b);
  });
}

export function towersMultiplier(level: LadderLevel, rows: number, edge: HouseEdge): number {
  const { tiles, traps } = TOWERS_LEVELS[level];
  return rows === 0 ? 1 : floor2((1 - edge) * (tiles / (tiles - traps)) ** rows);
}

function towers(input: SeedInput, level: LadderLevel, actions: readonly string[], edge: HouseEdge): LadderState {
  const { tiles } = TOWERS_LEVELS[level];
  const layout = towersLayout(input, level);
  if (actions.length > TOWERS_ROWS) throw new RangeError('the round is over');
  let lost = false;
  actions.forEach((a, row) => {
    if (lost) throw new RangeError('the round is over');
    if (!/^\d$/.test(a) || Number(a) >= tiles) throw new RangeError(`choose tile 0 to ${tiles - 1}`);
    lost = layout[row]!.includes(Number(a));
  });
  const steps = lost ? actions.length - 1 : actions.length;
  const top = !lost && steps === TOWERS_ROWS;
  const up = lost || top ? 0 : towersMultiplier(level, steps + 1, edge);
  return {
    status: lost ? 'lost' : top ? 'top' : 'active', steps, multiplier: lost ? 0 : towersMultiplier(level, steps, edge),
    next: up ? Object.fromEntries(Array.from({ length: tiles }, (_, i) => [String(i), up])) : {},
    view: { picks: actions.map(Number), traps: layout.slice(0, actions.length) },
  };
}

// ---------- Street Cat ----------
/** Lanes to cross and the chance, out of 25, that a lane is clear. */
export const STREET_LEVELS: Record<LadderLevel, { lanes: number; clear: number }> = {
  easy: { lanes: 24, clear: 24 }, medium: { lanes: 22, clear: 22 }, hard: { lanes: 20, clear: 20 }, expert: { lanes: 15, clear: 15 },
};

/** Lane (from 1) where a car comes, or null when the whole street is clear. */
export function streetCar(input: SeedInput, level: LadderLevel): number | null {
  const { lanes, clear } = STREET_LEVELS[level];
  const i = floats(input, lanes).findIndex((f) => f >= clear / 25);
  return i < 0 ? null : i + 1;
}

export function streetMultiplier(level: LadderLevel, lane: number, edge: HouseEdge): number {
  return lane === 0 ? 1 : floor2((1 - edge) * (25 / STREET_LEVELS[level].clear) ** lane);
}

function street(input: SeedInput, level: LadderLevel, actions: readonly string[], edge: HouseEdge): LadderState {
  const { lanes } = STREET_LEVELS[level];
  const car = streetCar(input, level);
  if (actions.some((a) => a !== 'go')) throw new RangeError('the only move is go');
  if (actions.length > Math.min(lanes, car ?? lanes)) throw new RangeError('the round is over');
  const lost = car !== null && actions.length === car;
  const steps = lost ? actions.length - 1 : actions.length;
  const top = !lost && steps === lanes;
  return {
    status: lost ? 'lost' : top ? 'top' : 'active', steps, multiplier: lost ? 0 : streetMultiplier(level, steps, edge),
    next: lost || top ? {} : { go: streetMultiplier(level, steps + 1, edge) }, view: { lane: actions.length },
  };
}

/** State of a round after the player's actions. Throws RangeError on an action that is not allowed. */
export function ladder(input: SeedInput, game: LadderGame, level: LadderLevel, actions: readonly string[], edge: HouseEdge): LadderState {
  assertEdge(edge);
  if (game === 'hilo') return hilo(input, actions, edge);
  return game === 'towers' ? towers(input, level, actions, edge) : street(input, level, actions, edge);
}

/** Everything that was hidden during the round, shown once it has settled. */
export function ladderReveal(input: SeedInput, game: LadderGame, level: LadderLevel): Record<string, unknown> {
  if (game === 'towers') return { layout: towersLayout(input, level) };
  return game === 'street' ? { car: streetCar(input, level) } : {};
}
