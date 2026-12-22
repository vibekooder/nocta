import { cardFromIndex, type Card } from './games.js';
import { floats, type SeedInput } from './rng.js';

/**
 * Video poker, jacks or better, with the full-pay 9/6 table. Ten cards come off one 52-card deck:
 * the first five are dealt, and each card the player does not hold is replaced by the next one.
 */
export const POKER_HANDS = [
  { name: 'Royal flush', pays: 800 }, { name: 'Straight flush', pays: 50 }, { name: 'Four of a kind', pays: 25 }, { name: 'Full house', pays: 9 }, { name: 'Flush', pays: 6 },
  { name: 'Straight', pays: 4 }, { name: 'Three of a kind', pays: 3 }, { name: 'Two pairs', pays: 2 }, { name: 'Jacks or better', pays: 1 },
] as const;
export const POKER_MAX_WIN = POKER_HANDS[0].pays;

export function pokerDeck(input: SeedInput): Card[] {
  const left = Array.from({ length: 52 }, (_, i) => i);
  return floats(input, 10).map((f) => cardFromIndex(left.splice(Math.floor(f * left.length), 1)[0]!));
}

/** Index into POKER_HANDS, or null when the hand pays nothing. */
export function pokerHand(cards: readonly Card[]): number | null {
  const ranks = cards.map((c) => c.index % 13).sort((a, b) => a - b); // ace is 0, king is 12
  const flush = cards.every((c) => c.suit === cards[0]!.suit);
  const groups = [...new Set(ranks)].map((r) => ranks.filter((x) => x === r).length).sort((a, b) => b - a);
  const royal = ranks.join() === '0,9,10,11,12';
  const straight = royal || (groups.length === 5 && ranks[4]! - ranks[0]! === 4);
  if (straight && flush) return royal ? 0 : 1;
  if (groups[0] === 4) return 2;
  if (groups[0] === 3 && groups[1] === 2) return 3;
  if (flush) return 4;
  if (straight) return 5;
  if (groups[0] === 3) return 6;
  if (groups[0] === 2 && groups[1] === 2) return 7;
  return ranks.some((r, i) => (r === 0 || r >= 10) && ranks.indexOf(r) !== i) ? 8 : null;
}

export interface PokerState { cards: Card[]; hand: number | null; multiplier: number }

/** The dealt hand, or with `hold` (positions 0 to 4 to keep) the final one. */
export function poker(input: SeedInput, hold?: readonly number[]): PokerState {
  const deck = pokerDeck(input);
  let drawn = 5;
  const cards = deck.slice(0, 5).map((c, i) => (!hold || hold.includes(i) ? c : deck[drawn++]!));
  const hand = pokerHand(cards);
  return { cards, hand, multiplier: hand === null ? 0 : POKER_HANDS[hand]!.pays };
}
