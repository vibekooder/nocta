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
// Infinite deck, dealer stands on soft 17, blackjack pays 3:2, double on the first two cards,
// no split or insurance. Cards come from the seed stream in deal order: player, dealer, player,
// dealer (hole card), then each card drawn by an action, then the dealer's draws.
export type BlackjackAction = 'hit' | 'stand' | 'double';
export type BlackjackResult = 'blackjack' | 'win' | 'push' | 'lose';
export interface BlackjackState {
  player: Card[];
  dealer: Card[];
  playerTotal: number;
  playerSoft: boolean;
  dealerTotal: number;
  doubled: boolean;
  status: 'active' | 'settled';
  result: BlackjackResult | null;
  /** Total returned per unit of the *total* stake (the doubled stake when doubled). */
  payoutFactor: number;
  allowed: BlackjackAction[];
}

const STREAM = 52; // far more cards than any hand without splits can use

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

export function blackjack(input: SeedInput, actions: BlackjackAction[]): BlackjackState {
  const deck = drawCards(input, STREAM);
  let next = 4;
  const player = [deck[0]!, deck[2]!];
  const dealer = [deck[1]!, deck[3]!];
  let doubled = false;
  let done = false;

  const settle = (result: BlackjackResult, factor: number): BlackjackState => {
    const p = handTotal(player);
    return {
      player, dealer, playerTotal: p.total, playerSoft: p.soft, dealerTotal: handTotal(dealer).total,
      doubled, status: 'settled', result, payoutFactor: factor, allowed: [],
    };
  };

  if (isBlackjack(player) || isBlackjack(dealer)) {
    if (actions.length > 0) throw new RangeError('the round ended on the deal');
    if (isBlackjack(player) && isBlackjack(dealer)) return settle('push', 1);
    return isBlackjack(player) ? settle('blackjack', 2.5) : settle('lose', 0);
  }

  for (const [i, action] of actions.entries()) {
    if (done) throw new RangeError(`action ${i + 1} comes after the hand ended`);
    if (action === 'double') {
      if (player.length !== 2) throw new RangeError('you can only double on your first two cards');
      doubled = true;
      player.push(deck[next++]!);
      done = true;
    } else if (action === 'hit') {
      player.push(deck[next++]!);
      if (handTotal(player).total >= 21) done = true;
    } else if (action === 'stand') {
      done = true;
    } else {
      throw new RangeError(`unknown action ${String(action)}`);
    }
  }

  const p = handTotal(player);
  if (!done && p.total < 21) {
    return {
      player, dealer: [dealer[0]!], playerTotal: p.total, playerSoft: p.soft, dealerTotal: handTotal([dealer[0]!]).total,
      doubled, status: 'active', result: null, payoutFactor: 0,
      allowed: player.length === 2 ? ['hit', 'stand', 'double'] : ['hit', 'stand'],
    };
  }
  if (p.total > 21) return settle('lose', 0);

  // Dealer draws to 17 and stands on soft 17.
  while (handTotal(dealer).total < 17) dealer.push(deck[next++]!);
  const d = handTotal(dealer).total;
  if (d > 21 || p.total > d) return settle('win', 2);
  if (p.total === d) return settle('push', 1);
  return settle('lose', 0);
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
