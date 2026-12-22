import { assertEdge, floor2, type HouseEdge } from './edge.js';
import { cardFromIndex, type Card } from './games.js';
import { floats, type SeedInput } from './rng.js';

/**
 * Hilo, Towers, Street Cat, Balloon, Fish Cups, Paw Paper Scissors and Snake Alley: climb one step
 * at a time, cash out whenever you like, lose the stake on a wrong step. Each is a pure function of the seed input and the player's actions, so a settled
 * round can be replayed by anyone once the server seed is revealed.
 */
export const LADDER_GAMES = ['hilo', 'towers', 'street', 'balloon', 'cups', 'rps', 'alley'] as const;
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

// ---------- Balloon ----------
/** Every pump uses one of 25 breaths, and this many of them burst the balloon. */
export const BALLOON_BREATHS = 25;
export const BALLOON_LEVELS: Record<LadderLevel, number> = { easy: 1, medium: 3, hard: 5, expert: 10 };

/** Pump (from 1) that bursts the balloon: the first bad breath when all 25 are shuffled. */
export function balloonBurst(input: SeedInput, level: LadderLevel): number {
  const bad = BALLOON_LEVELS[level];
  const left = Array.from({ length: BALLOON_BREATHS }, (_, i) => i + 1);
  return Math.min(...floats(input, bad).map((f) => left.splice(Math.floor(f * left.length), 1)[0]!));
}

export function balloonMultiplier(level: LadderLevel, pumps: number, edge: HouseEdge): number {
  let fair = 1;
  for (let i = 0; i < pumps; i++) fair *= (BALLOON_BREATHS - i) / (BALLOON_BREATHS - BALLOON_LEVELS[level] - i);
  return pumps === 0 ? 1 : floor2((1 - edge) * fair);
}

function balloon(input: SeedInput, level: LadderLevel, actions: readonly string[], edge: HouseEdge): LadderState {
  const burst = balloonBurst(input, level);
  if (actions.some((a) => a !== 'go')) throw new RangeError('the only move is go');
  const max = BALLOON_BREATHS - BALLOON_LEVELS[level];
  if (actions.length > Math.min(max, burst)) throw new RangeError('the round is over');
  const lost = actions.length === burst;
  const steps = lost ? burst - 1 : actions.length;
  const top = !lost && steps === max;
  return {
    status: lost ? 'lost' : top ? 'top' : 'active', steps, multiplier: lost ? 0 : balloonMultiplier(level, steps, edge),
    next: lost || top ? {} : { go: balloonMultiplier(level, steps + 1, edge) }, view: { pumps: actions.length },
  };
}

// ---------- Fish Cups ----------
export const CUPS_ROUNDS = 8;
export const CUPS_LEVELS: Record<LadderLevel, { cups: number; fish: number }> = {
  easy: { cups: 3, fish: 2 }, medium: { cups: 2, fish: 1 }, hard: { cups: 3, fish: 1 }, expert: { cups: 4, fish: 1 },
};

/** Cups with a fish under them, round by round. */
export function cupsLayout(input: SeedInput, level: LadderLevel): number[][] {
  const { cups, fish } = CUPS_LEVELS[level];
  const fs = floats(input, CUPS_ROUNDS * fish);
  return Array.from({ length: CUPS_ROUNDS }, (_, round) => {
    const left = Array.from({ length: cups }, (_, i) => i);
    return Array.from({ length: fish }, (_, k) => left.splice(Math.floor(fs[round * fish + k]! * left.length), 1)[0]!).sort((a, b) => a - b);
  });
}
export function cupsMultiplier(level: LadderLevel, rounds: number, edge: HouseEdge): number {
  const { cups, fish } = CUPS_LEVELS[level];
  return rounds === 0 ? 1 : floor2((1 - edge) * (cups / fish) ** rounds);
}

function cupsGame(input: SeedInput, level: LadderLevel, actions: readonly string[], edge: HouseEdge): LadderState {
  const { cups } = CUPS_LEVELS[level];
  const layout = cupsLayout(input, level);
  if (actions.length > CUPS_ROUNDS) throw new RangeError('the round is over');
  let lost = false;
  actions.forEach((a, round) => {
    if (lost) throw new RangeError('the round is over');
    if (!/^\d$/.test(a) || Number(a) >= cups) throw new RangeError(`choose cup 0 to ${cups - 1}`);
    lost = !layout[round]!.includes(Number(a));
  });
  const steps = lost ? actions.length - 1 : actions.length;
  const top = !lost && steps === CUPS_ROUNDS;
  const up = cupsMultiplier(level, steps + 1, edge);
  return {
    status: lost ? 'lost' : top ? 'top' : 'active', steps, multiplier: lost ? 0 : cupsMultiplier(level, steps, edge),
    next: lost || top ? {} : Object.fromEntries(Array.from({ length: cups }, (_, i) => [String(i), up])),
    view: { picks: actions.map(Number), fish: layout.slice(0, actions.length) },
  };
}

// ---------- Paw Paper Scissors ----------
export const RPS_MOVES = ['rock', 'paper', 'scissors'] as const;
export const RPS_WINS = 10;
/** A round ends after this many throws, however many of them were draws. */
export const RPS_MAX_THROWS = 50;
/** A draw is thrown again, so a win is worth double before the edge. */
export const rpsMultiplier = (wins: number, edge: HouseEdge) => (wins === 0 ? 1 : floor2((1 - edge) * 2 ** wins));

function rps(input: SeedInput, actions: readonly string[], edge: HouseEdge): LadderState {
  if (actions.length > RPS_MAX_THROWS) throw new RangeError('the round is over');
  const throws = floats(input, Math.max(1, actions.length)).slice(0, actions.length).map((f) => Math.floor(f * 3));
  let steps = 0;
  let lost = false;
  actions.forEach((action, i) => {
    if (lost || steps === RPS_WINS) throw new RangeError('the round is over');
    const mine = (RPS_MOVES as readonly string[]).indexOf(action);
    if (mine < 0) throw new RangeError('throw rock, paper or scissors');
    const d = (mine - throws[i]! + 3) % 3; // 0 draw, 1 win, 2 loss
    if (d === 1) steps++;
    if (d === 2) lost = true;
  });
  const top = !lost && (steps === RPS_WINS || actions.length === RPS_MAX_THROWS);
  const up = rpsMultiplier(steps + 1, edge);
  return {
    status: lost ? 'lost' : top ? 'top' : 'active', steps, multiplier: lost ? 0 : rpsMultiplier(steps, edge),
    next: lost || top ? {} : Object.fromEntries(RPS_MOVES.map((m) => [m, up])), view: { throws: throws.map((t) => RPS_MOVES[t]!) },
  };
}

// ---------- Snake Alley ----------
export const ALLEY_ROLLS = 5;
/** Totals of two dice that meet a snake. */
export const ALLEY_SNAKES: Record<LadderLevel, readonly number[]> = { easy: [7], medium: [3, 5, 7], hard: [3, 6, 7, 8], expert: [5, 6, 7, 8, 9] };
/** How much more a rare total pays than a common one: 0 would make every safe tile equal. */
const RARITY = 0.3;
const twoDice = (total: number) => (6 - Math.abs(total - 7)) / 36;

/** Fair multiplier for each total from 2 to 12: 0 for a snake, and more for totals that come up less often. */
export function alleyTiles(level: LadderLevel): Record<number, number> {
  const safe = Array.from({ length: 11 }, (_, i) => i + 2).filter((t) => !ALLEY_SNAKES[level].includes(t));
  // Chance times tile, added up over the safe totals, has to come to 1.
  const scale = safe.reduce((a, t) => a + twoDice(t) ** (1 - RARITY), 0);
  return Object.fromEntries(Array.from({ length: 11 }, (_, i) => [i + 2, safe.includes(i + 2) ? 1 / (twoDice(i + 2) ** RARITY * scale) : 0]));
}

function alley(input: SeedInput, level: LadderLevel, actions: readonly string[], edge: HouseEdge): LadderState {
  if (actions.some((a) => a !== 'go')) throw new RangeError('the only move is go');
  if (actions.length > ALLEY_ROLLS) throw new RangeError('the round is over');
  const tiles = alleyTiles(level);
  const fs = floats(input, ALLEY_ROLLS * 2);
  const rolls = actions.map((_, i) => [Math.floor(fs[i * 2]! * 6) + 1, Math.floor(fs[i * 2 + 1]! * 6) + 1] as const);
  let fair = 1;
  rolls.forEach(([a, b]) => { if (fair === 0) throw new RangeError('the round is over'); fair *= tiles[a + b]!; });
  const lost = fair === 0;
  const top = !lost && rolls.length === ALLEY_ROLLS;
  const pay = (x: number) => floor2((1 - edge) * x);
  return {
    status: lost ? 'lost' : top ? 'top' : 'active', steps: lost ? rolls.length - 1 : rolls.length, multiplier: lost ? 0 : rolls.length ? pay(fair) : 1,
    // What the best roll would pay; the tiles on the board show every total.
    next: lost || top ? {} : { go: pay(fair * Math.max(...Object.values(tiles))) }, view: { rolls },
  };
}

/** State of a round after the player's actions. Throws RangeError on an action that is not allowed. */
export function ladder(input: SeedInput, game: LadderGame, level: LadderLevel, actions: readonly string[], edge: HouseEdge): LadderState {
  assertEdge(edge);
  if (game === 'hilo') return hilo(input, actions, edge);
  if (game === 'rps') return rps(input, actions, edge);
  const play = { towers, street, balloon, cups: cupsGame, alley }[game];
  return play(input, level, actions, edge);
}

/** Everything that was hidden during the round, shown once it has settled. */
export function ladderReveal(input: SeedInput, game: LadderGame, level: LadderLevel): Record<string, unknown> {
  if (game === 'towers') return { layout: towersLayout(input, level) };
  if (game === 'cups') return { layout: cupsLayout(input, level) };
  if (game === 'balloon') return { burst: balloonBurst(input, level) };
  return game === 'street' ? { car: streetCar(input, level) } : {};
}
