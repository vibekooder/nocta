import { assertEdge, floor2, type HouseEdge } from './edge.js';
import { cardFromIndex, type Card } from './games.js';
import { floats, floatStream, pickWeighted, type SeedInput } from './rng.js';

/**
 * One-tap games: the player chooses one option (or nothing) and the round settles at once.
 * Each is a pure function of the seed input and that option.
 */
export const QUICK_GAMES = ['race', 'crates', 'gems', 'scratch', 'versus', 'sicbo', 'bigsix'] as const;
export type QuickGame = (typeof QUICK_GAMES)[number];
export interface QuickResult { multiplier: number; outcome: Record<string, unknown> }

interface Rules {
  options: readonly string[];
  /** Highest multiplier the option can pay. */
  top: (pick: string, edge: HouseEdge) => number;
  play: (input: SeedInput, pick: string, edge: HouseEdge) => QuickResult;
}
const pays = (chance: number, edge: HouseEdge) => floor2((1 - edge) / chance);
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

// ---------- Cat Race ----------
/** Chance of winning for each of the six runners. */
export const RACE_CHANCES = [0.3, 0.24, 0.18, 0.13, 0.09, 0.06] as const;
export const racePays = (runner: number, edge: HouseEdge) => pays(RACE_CHANCES[runner]!, edge);

/** Finishing order: each place goes to one of the runners still on the track, in proportion to its chance. */
export function raceOrder(input: SeedInput): number[] {
  const left = RACE_CHANCES.map((_, i) => i);
  return floats(input, left.length).map((f) => left.splice(pickWeighted(f, left.map((i) => RACE_CHANCES[i]!)), 1)[0]!);
}

// ---------- Crates ----------
export const CRATE_TIERS = ['alley', 'harbour', 'rooftop', 'moon'] as const;
export type CrateTier = (typeof CRATE_TIERS)[number];
/** Prizes from the rarest down as [multiplier, chance]. The common prize takes the chance and the return left over. */
const CRATE_PRIZES: Record<CrateTier, readonly (readonly [number, number])[]> = {
  alley: [[25, 0.002], [8, 0.015], [3, 0.06], [1.5, 0.2], [0.6, 0.3]],
  harbour: [[100, 0.001], [20, 0.008], [6, 0.04], [2, 0.12], [0.5, 0.3]],
  rooftop: [[500, 0.0004], [50, 0.004], [10, 0.025], [3, 0.07], [0.4, 0.2]],
  moon: [[1000, 0.0003], [100, 0.002], [20, 0.01], [5, 0.03], [0.5, 0.2]],
};
export function crateTable(tier: CrateTier, edge: HouseEdge): { pays: number; chance: number }[] {
  const items = CRATE_PRIZES[tier].map(([m, chance]) => ({ pays: m, chance }));
  const chance = 1 - sum(items.map((i) => i.chance));
  return [...items, { pays: floor2((1 - edge - sum(items.map((i) => i.pays * i.chance))) / chance), chance }];
}

// ---------- Gems ----------
export const GEM_COLOURS = 7;
/** Hands from best to worst. All five gems are drawn on their own, so a colour can repeat. */
export const GEM_HANDS = [
  { name: 'Five of a kind', pays: 60, ways: 7 }, { name: 'Four of a kind', pays: 8, ways: 210 }, { name: 'Full house', pays: 5, ways: 420 },
  { name: 'Three of a kind', pays: 2.6, ways: 2100 }, { name: 'Two pairs', pays: 1.7, ways: 3150 }, { name: 'One pair', pays: 0.19, ways: 8400 }, { name: 'All different', pays: 0, ways: 2520 },
] as const;
/** Index into GEM_HANDS. */
export function gemHand(gems: readonly number[]): number {
  const c = Array.from({ length: GEM_COLOURS }, (_, i) => gems.filter((g) => g === i).length).sort((a, b) => b - a);
  if (c[0] === 5) return 0;
  if (c[0] === 4) return 1;
  if (c[0] === 3) return c[1] === 2 ? 2 : 3;
  if (c[0] === 2) return c[1] === 2 ? 4 : 5;
  return 6;
}

// ---------- Lucky Scratch ----------
/** Three of a symbol on the card pay its prize. Chances are per card. */
export const SCRATCH_PRIZES = [
  { symbol: 'crown', pays: 500, chance: 0.0002 }, { symbol: 'gem', pays: 100, chance: 0.001 }, { symbol: 'rocket', pays: 25, chance: 0.006 }, { symbol: 'gift', pays: 10, chance: 0.015 },
  { symbol: 'bell', pays: 5, chance: 0.034 }, { symbol: 'fish', pays: 2, chance: 0.09 }, { symbol: 'milk', pays: 1, chance: 0.14 },
] as const;
/** The first number decides the prize; the rest only decide where the symbols sit. */
export function scratchCard(input: SeedInput): { cells: number[]; prize: number | null } {
  const next = floatStream(input);
  const chances = SCRATCH_PRIZES.map((p) => p.chance);
  const hit = pickWeighted(next(), [...chances, 1 - sum(chances)]);
  const prize = hit < SCRATCH_PRIZES.length ? hit : null;
  // No other symbol may appear three times, so each one has two tickets at most.
  const pool = SCRATCH_PRIZES.flatMap((_, i) => (i === prize ? [] : [i, i]));
  const symbols = prize === null ? [] : [prize, prize, prize];
  while (symbols.length < 9) symbols.push(pool.splice(Math.floor(next() * pool.length), 1)[0]!);
  const cells = Array.from({ length: 9 }, () => symbols.splice(Math.floor(next() * symbols.length), 1)[0]!);
  return { cells, prize };
}

// ---------- Cat vs Dog ----------
export const VERSUS_SIDES = ['cat', 'dog', 'tie'] as const;
export const versusPays = (side: string, edge: HouseEdge) => pays(side === 'tie' ? 1 / 13 : 6 / 13, edge);
/** One card each from an endless deck, ace low and king high. */
export function versusDeal(input: SeedInput): { cat: Card; dog: Card; winner: (typeof VERSUS_SIDES)[number] } {
  const [cat, dog] = floats(input, 2).map((f) => cardFromIndex(Math.floor(f * 52))) as [Card, Card];
  const a = cat.index % 13, b = dog.index % 13;
  return { cat, dog, winner: a === b ? 'tie' : a > b ? 'cat' : 'dog' };
}

// ---------- Sic Bo ----------
export const sicboDice = (input: SeedInput) => floats(input, 3).map((f) => Math.floor(f * 6) + 1);
export const SICBO_PICKS: readonly string[] = [
  'small', 'big', 'odd', 'even', 'triple', ...Array.from({ length: 14 }, (_, i) => `total${i + 4}`), ...Array.from({ length: 6 }, (_, i) => `face${i + 1}`),
];
const ROLLS = Array.from({ length: 216 }, (_, i) => [Math.floor(i / 36) + 1, (Math.floor(i / 6) % 6) + 1, (i % 6) + 1]);
/** How strongly a roll hits a bet: 0 for a miss, and 1 to 3 dice for a single-number bet. */
function sicboHits(dice: readonly number[], pick: string): number {
  const total = sum(dice);
  const triple = dice.every((d) => d === dice[0]);
  if (pick.startsWith('face')) return dice.filter((d) => d === Number(pick.slice(4))).length;
  if (pick.startsWith('total')) return Number(total === Number(pick.slice(5)));
  if (pick === 'triple') return Number(triple);
  if (triple) return 0; // small, big, odd and even all lose to a triple
  return Number(pick === 'small' ? total <= 10 : pick === 'big' ? total >= 11 : pick === 'odd' ? total % 2 === 1 : total % 2 === 0);
}
/** What a bet pays for 1, 2 or 3 matching dice. Only single-number bets use more than the first. */
export function sicboPays(pick: string, edge: HouseEdge): number[] {
  if (pick.startsWith('face')) return [2, 3, floor2((1 - edge) * 216 - 2 * 75 - 3 * 15)];
  return [pays(ROLLS.filter((r) => sicboHits(r, pick)).length / 216, edge)];
}

// ---------- Big Six ----------
/** Segments of each kind on the 54-segment wheel. */
export const BIGSIX_KINDS = [
  { symbol: 'milk', count: 25 }, { symbol: 'fish', count: 14 }, { symbol: 'bell', count: 8 }, { symbol: 'gift', count: 4 }, { symbol: 'gem', count: 2 }, { symbol: 'crown', count: 1 },
] as const;
export const BIGSIX_SEGMENTS = 54;
export const bigsixPays = (kind: number, edge: HouseEdge) => pays(BIGSIX_KINDS[kind]!.count / BIGSIX_SEGMENTS, edge);
/** Kinds clockwise from the pointer, with each kind spread as evenly as its count allows. */
export const BIGSIX_WHEEL: readonly number[] = (() => {
  const wheel = new Array<number>(BIGSIX_SEGMENTS).fill(-1);
  for (let kind = BIGSIX_KINDS.length - 1; kind >= 0; kind--) {
    const { count } = BIGSIX_KINDS[kind]!;
    for (let k = 0; k < count; k++) {
      let at = Math.floor(((k + 0.5) * BIGSIX_SEGMENTS) / count) % BIGSIX_SEGMENTS;
      while (wheel[at] !== -1) at = (at + 1) % BIGSIX_SEGMENTS;
      wheel[at] = kind;
    }
  }
  return wheel;
})();

// ---------- all of them ----------
const range = (n: number) => Array.from({ length: n }, (_, i) => String(i));
const RULES: Record<QuickGame, Rules> = {
  race: {
    options: range(RACE_CHANCES.length), top: (p, e) => racePays(Number(p), e),
    play: (input, p, e) => { const order = raceOrder(input); return { multiplier: order[0] === Number(p) ? racePays(Number(p), e) : 0, outcome: { order } }; },
  },
  crates: {
    options: CRATE_TIERS, top: (p, e) => crateTable(p as CrateTier, e)[0]!.pays,
    play: (input, p, e) => { const t = crateTable(p as CrateTier, e); const item = pickWeighted(floats(input, 1)[0]!, t.map((i) => i.chance)); return { multiplier: t[item]!.pays, outcome: { item } }; },
  },
  gems: {
    options: [''], top: () => GEM_HANDS[0].pays,
    play: (input) => { const gems = floats(input, 5).map((f) => Math.floor(f * GEM_COLOURS)); const hand = gemHand(gems); return { multiplier: GEM_HANDS[hand]!.pays, outcome: { gems, hand } }; },
  },
  scratch: {
    options: [''], top: () => SCRATCH_PRIZES[0].pays,
    play: (input) => { const c = scratchCard(input); return { multiplier: c.prize === null ? 0 : SCRATCH_PRIZES[c.prize]!.pays, outcome: { ...c } }; },
  },
  versus: {
    options: VERSUS_SIDES, top: versusPays,
    play: (input, p, e) => { const d = versusDeal(input); return { multiplier: d.winner === p ? versusPays(p, e) : 0, outcome: { ...d } }; },
  },
  sicbo: {
    options: SICBO_PICKS, top: (p, e) => Math.max(...sicboPays(p, e)),
    play: (input, p, e) => { const dice = sicboDice(input); const hits = sicboHits(dice, p); return { multiplier: hits ? sicboPays(p, e)[hits - 1]! : 0, outcome: { dice, total: sum(dice) } }; },
  },
  bigsix: {
    options: range(BIGSIX_KINDS.length), top: (p, e) => bigsixPays(Number(p), e),
    play: (input, p, e) => { const segment = Math.floor(floats(input, 1)[0]! * BIGSIX_SEGMENTS); const kind = BIGSIX_WHEEL[segment]!; return { multiplier: kind === Number(p) ? bigsixPays(kind, e) : 0, outcome: { segment, kind } }; },
  },
};

/** Options a player can choose from; a single empty option means there is nothing to choose. */
export const quickOptions = (game: QuickGame): readonly string[] => RULES[game].options;

function check(game: QuickGame, pick: string, edge: HouseEdge) {
  assertEdge(edge);
  if (!RULES[game].options.includes(pick)) throw new RangeError('unknown option for this game');
}
export function quickTop(game: QuickGame, pick: string, edge: HouseEdge): number {
  check(game, pick, edge);
  return RULES[game].top(pick, edge);
}
export function quick(input: SeedInput, game: QuickGame, pick: string, edge: HouseEdge): QuickResult {
  check(game, pick, edge);
  return RULES[game].play(input, pick, edge);
}
