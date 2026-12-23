import { drawCards, type Card } from './games.js';
import { float, type SeedInput } from './rng.js';

/**
 * Table games. Each is a pure function of the seed input (and, for blackjack, the player's
 * actions), so any settled round can be replayed by anyone once the server seed is revealed.
 * Payout factors are "total returned per unit staked": 0 = lost, 1 = stake back, 2 = even money.
 */

// ---------- Roulette (single zero, European) ----------
export const RED_NUMBERS = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36] as const;
export type RouletteBetType = 'straight' | 'red' | 'black' | 'odd' | 'even' | 'low' | 'high' | 'dozen' | 'column';
export interface RouletteBet { type: RouletteBetType; value?: number }

export function pocketColor(pocket: number): 'green' | 'red' | 'black' {
  if (pocket === 0) return 'green';
  return (RED_NUMBERS as readonly number[]).includes(pocket) ? 'red' : 'black';
}

export function assertRouletteBet(bet: RouletteBet): void {
  if (bet.type === 'straight' && !(Number.isInteger(bet.value) && bet.value! >= 0 && bet.value! <= 36)) throw new RangeError('straight bets need a number 0 to 36');
  if ((bet.type === 'dozen' || bet.type === 'column') && !(Number.isInteger(bet.value) && bet.value! >= 1 && bet.value! <= 3)) throw new RangeError(`${bet.type} bets need 1, 2 or 3`);
}

/** Payout factor of one bet on a pocket. Straight 36, dozen and column 3, even-money 2. */
export function roulettePayout(bet: RouletteBet, pocket: number): number {
  assertRouletteBet(bet);
  if (bet.type === 'straight') return bet.value === pocket ? 36 : 0;
  if (pocket === 0) return 0;
  switch (bet.type) {
    case 'red': return pocketColor(pocket) === 'red' ? 2 : 0;
    case 'black': return pocketColor(pocket) === 'black' ? 2 : 0;
    case 'odd': return pocket % 2 === 1 ? 2 : 0;
    case 'even': return pocket % 2 === 0 ? 2 : 0;
    case 'low': return pocket <= 18 ? 2 : 0;
    case 'high': return pocket >= 19 ? 2 : 0;
    case 'dozen': return Math.ceil(pocket / 12) === bet.value ? 3 : 0;
    case 'column': return ((pocket - 1) % 3) + 1 === bet.value ? 3 : 0;
  }
}

export function roulette(input: SeedInput, bets: RouletteBet[]) {
  const pocket = Math.floor(float(input) * 37);
  return { pocket, color: pocketColor(pocket), payouts: bets.map((b) => roulettePayout(b, pocket)) };
}

// ---------- Blackjack ----------
// Infinite deck, dealer stands on all 17s, blackjack pays 3:2, double on the first two cards of a hand
// (also after a split). A pair of equal value can be split once; split aces take one card each, and 21 on a
// split hand is not a blackjack. Insurance costs half the bet and pays 2:1. Cards come from the seed stream
// in deal order: player, dealer, player, dealer (hole card), then one card for each hand of a split, then
// each card drawn by an action, then the dealer's draws.
export const BLACKJACK_ACTIONS = ['hit', 'stand', 'double', 'split', 'insure', 'decline'] as const;
export type BlackjackAction = (typeof BLACKJACK_ACTIONS)[number];
export type BlackjackResult = 'blackjack' | 'win' | 'push' | 'lose';
/** Rules 1 had no split and no insurance. Rounds played under it must keep replaying as they were. */
export type BlackjackRules = 1 | 2;
export interface BlackjackHand { cards: Card[]; total: number; soft: boolean; doubled: boolean; result: BlackjackResult | null }
export interface BlackjackState {
  hands: BlackjackHand[];
  /** Hand the next action applies to. */
  turn: number;
  dealer: Card[];
  dealerTotal: number;
  insured: boolean;
  status: 'active' | 'settled';
  /** Whole round: blackjack, or whether the hands together returned more, the same or less than they cost. Insurance is left out. */
  result: BlackjackResult | null;
  /** Bets placed on the hands, in units of the first bet: 1, plus 1 for a split and for each double. */
  staked: number;
  /** Returned by the hands, in the same units. */
  returned: number;
  /** Returned per unit of insurance: 3 when the dealer has blackjack, otherwise 0. */
  insuranceReturn: number;
  allowed: BlackjackAction[];
}

const STREAM = 52; // far more cards than two hands and the dealer can use

function cardValue(c: Card): number {
  if (c.rank === 'A') return 11;
  if (c.rank === 'J' || c.rank === 'Q' || c.rank === 'K') return 10;
  return Number(c.rank);
}

export function handTotal(cards: Card[]): { total: number; soft: boolean } {
  let total = cards.reduce((s, c) => s + cardValue(c), 0);
  let aces = cards.filter((c) => c.rank === 'A').length;
  while (total > 21 && aces > 0) { total -= 10; aces--; }
  return { total, soft: aces > 0 };
}

const isBlackjack = (cards: Card[]) => cards.length === 2 && handTotal(cards).total === 21;
const RETURNS: Record<BlackjackResult, number> = { blackjack: 2.5, win: 2, push: 1, lose: 0 };

export function blackjack(input: SeedInput, actions: readonly BlackjackAction[], rules: BlackjackRules = 2): BlackjackState {
  const deck = drawCards(input, STREAM);
  let next = 4;
  const dealer = [deck[1]!, deck[3]!];
  const hands = [{ cards: [deck[0]!, deck[2]!], doubled: false, done: false }];
  let turn = 0;
  let insured = false;

  const state = (results: BlackjackResult[] | null, allowed: BlackjackAction[]): BlackjackState => {
    const staked = hands.reduce((n, h) => n + (h.doubled ? 2 : 1), 0);
    const returned = results ? hands.reduce((n, h, i) => n + RETURNS[results[i]!] * (h.doubled ? 2 : 1), 0) : 0;
    const shown = results ? dealer : [dealer[0]!];
    return {
      hands: hands.map((h, i) => ({ cards: h.cards, ...handTotal(h.cards), doubled: h.doubled, result: results?.[i] ?? null })),
      turn, dealer: shown, dealerTotal: handTotal(shown).total, insured, staked, returned,
      insuranceReturn: results && insured && isBlackjack(dealer) ? 3 : 0,
      status: results ? 'settled' : 'active',
      result: !results ? null : results[0] === 'blackjack' ? 'blackjack' : returned > staked ? 'win' : returned === staked ? 'push' : 'lose',
      allowed,
    };
  };
  const over = (at: number) => { if (at < actions.length) throw new RangeError(at === 0 ? 'the round ended on the deal' : `action ${at + 1} comes after the round ended`); };

  let at = 0;
  const natural = isBlackjack(hands[0]!.cards);
  if (rules >= 2 && dealer[0]!.rank === 'A' && !natural) {
    if (actions.length === 0) return state(null, ['insure', 'decline']);
    if (actions[0] !== 'insure' && actions[0] !== 'decline') throw new RangeError('answer the insurance offer first');
    insured = actions[0] === 'insure';
    at = 1;
  }
  if (natural || isBlackjack(dealer)) {
    over(at);
    return state([!natural ? 'lose' : isBlackjack(dealer) ? 'push' : 'blackjack'], []);
  }

  /** Closes hands that cannot take another card and moves on to the next open one. */
  const advance = () => {
    for (const h of hands) if (handTotal(h.cards).total >= 21) h.done = true;
    while (turn < hands.length - 1 && hands[turn]!.done) turn++;
  };
  for (; at < actions.length; at++) {
    const h = hands[turn]!;
    if (h.done) throw new RangeError(`action ${at + 1} comes after the round ended`);
    const action = actions[at]!;
    if (action === 'hit') h.cards.push(deck[next++]!);
    else if (action === 'stand') h.done = true;
    else if (action === 'double') {
      if (h.cards.length !== 2) throw new RangeError('you can only double on the first two cards of a hand');
      h.doubled = true; h.done = true;
      h.cards.push(deck[next++]!);
    } else if (action === 'split') {
      if (!canSplit(rules, hands, h.cards)) throw new RangeError('you can only split your first two cards, once, when they have the same value');
      const aces = h.cards[0]!.rank === 'A';
      hands.push({ cards: [h.cards.pop()!], doubled: false, done: aces });
      h.cards.push(deck[next++]!);
      hands[1]!.cards.push(deck[next++]!);
      h.done = aces;
    } else throw new RangeError(action === 'insure' || action === 'decline' ? 'insurance is not on offer' : `unknown action ${String(action)}`);
    advance();
  }

  const h = hands[turn]!;
  if (!h.done) {
    const first = h.cards.length === 2;
    return state(null, ['hit', 'stand', ...(first ? ['double' as const] : []), ...(canSplit(rules, hands, h.cards) ? ['split' as const] : [])]);
  }

  // Dealer draws to 17 and stands on soft 17, but only when a hand is still in play.
  if (hands.some((x) => handTotal(x.cards).total <= 21)) while (handTotal(dealer).total < 17) dealer.push(deck[next++]!);
  const d = handTotal(dealer).total;
  return state(hands.map((x) => {
    const p = handTotal(x.cards).total;
    return p > 21 ? 'lose' : d > 21 || p > d ? 'win' : p === d ? 'push' : 'lose';
  }), []);
}

function canSplit(rules: BlackjackRules, hands: readonly unknown[], cards: readonly Card[]) {
  return rules >= 2 && hands.length === 1 && cards.length === 2 && cardValue(cards[0]!) === cardValue(cards[1]!);
}

// ---------- Baccarat (punto banco) ----------
export type BaccaratSide = 'player' | 'banker' | 'tie';
export const BACCARAT_PAYOUT: Record<BaccaratSide, number> = { player: 2, banker: 1.95, tie: 9 };

const baccaratValue = (c: Card) => (c.rank === 'A' ? 1 : ['10', 'J', 'Q', 'K'].includes(c.rank) ? 0 : Number(c.rank));
const baccaratTotal = (cards: Card[]) => cards.reduce((s, c) => s + baccaratValue(c), 0) % 10;

/** Standard tableau. Cards in stream order: P1, B1, P2, B2, then the player's and banker's third cards. */
export function baccarat(input: SeedInput, side: BaccaratSide) {
  const deck = drawCards(input, 6);
  let next = 4;
  const player = [deck[0]!, deck[2]!];
  const banker = [deck[1]!, deck[3]!];
  const natural = baccaratTotal(player) >= 8 || baccaratTotal(banker) >= 8;
  if (!natural) {
    let third: number | null = null;
    if (baccaratTotal(player) <= 5) {
      const c = deck[next++]!;
      player.push(c);
      third = baccaratValue(c);
    }
    const b = baccaratTotal(banker);
    const bankerDraws = third === null
      ? b <= 5
      : b <= 2 || (b === 3 && third !== 8) || (b === 4 && third >= 2 && third <= 7)
        || (b === 5 && third >= 4 && third <= 7) || (b === 6 && third >= 6 && third <= 7);
    if (bankerDraws) banker.push(deck[next++]!);
  }
  const pt = baccaratTotal(player);
  const bt = baccaratTotal(banker);
  const winner: BaccaratSide = pt > bt ? 'player' : bt > pt ? 'banker' : 'tie';
  // A tie returns player and banker bets.
  const payoutFactor = winner === side ? BACCARAT_PAYOUT[side] : winner === 'tie' ? 1 : 0;
  return { player, banker, playerTotal: pt, bankerTotal: bt, winner, payoutFactor };
}

// ---------- Crash multiplier curve ----------
/** Growth rate per millisecond: 2× after about 11.6 s, 10× after about 38 s. */
export const CRASH_GROWTH = 0.00006;
export function crashMultiplierAt(elapsedMs: number): number {
  return Math.floor(Math.exp(CRASH_GROWTH * Math.max(0, elapsedMs)) * 100) / 100;
}
/** Milliseconds after start at which the curve reaches `multiplier`. */
export function crashTimeFor(multiplier: number): number {
  return Math.ceil(Math.log(Math.max(1, multiplier)) / CRASH_GROWTH);
}
