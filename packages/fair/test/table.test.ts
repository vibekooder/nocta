import { describe, expect, it } from 'vitest';
import {
  baccarat, blackjack, crashMultiplierAt, crashTimeFor, handTotal, pocketColor, roulette, roulettePayout,
  type BlackjackAction, type Card, type SeedInput,
} from '../src/index.js';

const at = (nonce: number): SeedInput => ({ serverSeed: 'b'.repeat(64), clientSeed: 'table-tests', nonce });
const card = (rank: Card['rank']): Card => ({ index: 0, rank, suit: 'spades' });

describe('roulette', () => {
  it('pays each bet type by the standard table', () => {
    expect(roulettePayout({ type: 'straight', value: 17 }, 17)).toBe(36);
    expect(roulettePayout({ type: 'straight', value: 0 }, 0)).toBe(36);
    expect(roulettePayout({ type: 'red' }, 1)).toBe(2);
    expect(roulettePayout({ type: 'black' }, 1)).toBe(0);
    expect(roulettePayout({ type: 'red' }, 0)).toBe(0);
    expect(roulettePayout({ type: 'even' }, 0)).toBe(0);
    expect(roulettePayout({ type: 'dozen', value: 3 }, 36)).toBe(3);
    expect(roulettePayout({ type: 'column', value: 1 }, 34)).toBe(3);
    expect(roulettePayout({ type: 'column', value: 3 }, 36)).toBe(3);
    expect(roulettePayout({ type: 'high' }, 19)).toBe(2);
    expect(() => roulettePayout({ type: 'straight', value: 37 }, 1)).toThrow(RangeError);
    expect(pocketColor(0)).toBe('green');
  });

  it('every bet type returns exactly 36/37 over the 37 pockets', () => {
    const bets = [{ type: 'straight', value: 5 }, { type: 'red' }, { type: 'odd' }, { type: 'low' }, { type: 'dozen', value: 2 }, { type: 'column', value: 2 }] as const;
    for (const b of bets) {
      const total = Array.from({ length: 37 }, (_, p) => roulettePayout(b, p)).reduce((s, x) => s + x, 0);
      expect(total).toBe(36);
    }
  });

  it('is deterministic per seed', () => {
    expect(roulette(at(3), [{ type: 'red' }])).toEqual(roulette(at(3), [{ type: 'red' }]));
  });
});

describe('blackjack', () => {
  const find = (ok: (n: number) => boolean) => { for (let n = 0; n < 20_000; n++) if (ok(n)) return n; throw new Error('no such hand'); };
  const open = (n: number) => blackjack(at(n), []).status === 'active' && !blackjack(at(n), []).allowed.includes('insure');

  it('counts soft and hard totals', () => {
    expect(handTotal([card('A'), card('6')])).toEqual({ total: 17, soft: true });
    expect(handTotal([card('A'), card('6'), card('K')])).toEqual({ total: 17, soft: false });
    expect(handTotal([card('A'), card('A'), card('9')])).toEqual({ total: 21, soft: true });
  });

  it('hides the dealer hole card while the hand is active', () => {
    const s = blackjack(at(find(open)), []);
    expect(s.dealer).toHaveLength(1);
    expect(s.allowed.slice(0, 3)).toEqual(['hit', 'stand', 'double']);
  });

  it('double draws exactly one card and ends the hand', () => {
    const n = find((i) => open(i) && !blackjack(at(i), []).allowed.includes('split'));
    const s = blackjack(at(n), ['double']);
    expect(s.hands[0]!.cards).toHaveLength(3);
    expect(s.hands[0]!.doubled).toBe(true);
    expect(s.staked).toBe(2);
    expect(s.status).toBe('settled');
    expect(() => blackjack(at(n), ['double', 'hit'])).toThrow(RangeError);
    expect(() => blackjack(at(n), ['split'])).toThrow(RangeError);
    expect(() => blackjack(at(n), ['insure'])).toThrow(RangeError);
  });

  it('settles naturals on the deal and refuses further actions', () => {
    const n = find((i) => blackjack(at(i), []).result === 'blackjack');
    expect(blackjack(at(n), []).returned).toBe(2.5);
    expect(() => blackjack(at(n), ['hit'])).toThrow(RangeError);
  });

  it('offers insurance only on a dealer ace, and it pays only against a dealer blackjack', () => {
    const offered = (i: number) => blackjack(at(i), []).allowed.includes('insure');
    const good = find((i) => offered(i) && blackjack(at(i), ['insure']).status === 'settled');
    const bad = find((i) => offered(i) && blackjack(at(i), ['insure']).status === 'active');
    expect(blackjack(at(good), []).dealer).toEqual([expect.objectContaining({ rank: 'A' })]);
    expect(blackjack(at(good), ['insure'])).toMatchObject({ insured: true, insuranceReturn: 3, returned: 0, result: 'lose' });
    expect(blackjack(at(good), ['decline'])).toMatchObject({ insured: false, insuranceReturn: 0, result: 'lose' });
    expect(blackjack(at(bad), ['insure', 'stand'])).toMatchObject({ insured: true, insuranceReturn: 0 });
    expect(() => blackjack(at(good), ['hit'])).toThrow(RangeError);
    expect(() => blackjack(at(bad), ['insure', 'insure'])).toThrow(RangeError);
  });

  it('splits a pair into two hands that play and settle on their own', () => {
    const pair = find((i) => { const s = blackjack(at(i), []); return s.allowed.includes('split') && s.hands[0]!.cards[0]!.rank === '8' && blackjack(at(i), ['split']).status === 'active'; });
    const s = blackjack(at(pair), ['split']);
    expect(s.hands).toHaveLength(2);
    expect(s.hands.every((h) => h.cards.length === 2 && h.cards[0]!.rank === '8')).toBe(true);
    expect(s.allowed).not.toContain('split');
    const end = blackjack(at(pair), ['split', 'stand', 'stand']);
    expect(end.status).toBe('settled');
    expect(end.staked).toBe(2);
    expect(end.returned).toBe(end.hands.reduce((n, h) => n + (h.result === 'win' ? 2 : h.result === 'push' ? 1 : 0), 0));
    const doubled = blackjack(at(pair), ['split', 'double', 'double']);
    expect(doubled.staked).toBe(4);
  });

  it('split aces take one card each and never count as a blackjack', () => {
    const n = find((i) => { const s = blackjack(at(i), []); return s.allowed.includes('split') && s.hands[0]!.cards[0]!.rank === 'A'; });
    const s = blackjack(at(n), ['split']);
    expect(s.status).toBe('settled');
    expect(s.hands.map((h) => h.cards.length)).toEqual([2, 2]);
    expect(s.hands.some((h) => h.result === 'blackjack')).toBe(false);
  });

  it('dealer stands on all 17s, stays put when the player is bust, and pays by comparison', () => {
    for (let n = 0; n < 600; n++) {
      let s = blackjack(at(n), []);
      const acts: BlackjackAction[] = [];
      while (s.status === 'active') {
        const h = s.hands[s.turn]!;
        acts.push(s.allowed.includes('insure') ? 'decline' : s.allowed.includes('split') ? 'split' : h.total < 17 ? 'hit' : 'stand');
        s = blackjack(at(n), acts);
      }
      if (s.result === 'blackjack' || (s.dealerTotal === 21 && s.dealer.length === 2)) continue;
      if (s.hands.every((h) => h.total > 21)) { expect(s.dealer).toHaveLength(2); expect(s.returned).toBe(0); continue; }
      if (s.dealer.length > 2) expect(handTotal(s.dealer.slice(0, -1)).total).toBeLessThan(17);
      expect(s.dealerTotal).toBeGreaterThanOrEqual(17);
      for (const h of s.hands) expect(h.result).toBe(h.total > 21 ? 'lose' : s.dealerTotal > 21 || h.total > s.dealerTotal ? 'win' : h.total === s.dealerTotal ? 'push' : 'lose');
    }
  });

  it('replays rounds from before split and insurance as they were', () => {
    const n = find((i) => blackjack(at(i), []).allowed.includes('insure') && blackjack(at(i), ['decline']).status === 'active');
    expect(blackjack(at(n), [], 1).allowed).toEqual(['hit', 'stand', 'double']);
    expect(blackjack(at(n), ['stand'], 1).dealer).toEqual(blackjack(at(n), ['decline', 'stand']).dealer);
    const pair = find((i) => blackjack(at(i), []).allowed.includes('split'));
    expect(blackjack(at(pair), [], 1).allowed).not.toContain('split');
  });
});

describe('baccarat', () => {
  it('outcome frequencies match punto banco (8000 hands)', () => {
    const N = 8000;
    const count = { player: 0, banker: 0, tie: 0 };
    for (let n = 0; n < N; n++) count[baccarat(at(n), 'player').winner]++;
    expect(count.banker / N).toBeCloseTo(0.4586, 1);
    expect(count.player / N).toBeCloseTo(0.4462, 1);
    expect(Math.abs(count.tie / N - 0.0952)).toBeLessThan(0.015);
  });

  it('pays banker 1.95, tie 9 and pushes side bets on a tie', () => {
    for (let n = 0; n < 300; n++) {
      const r = baccarat(at(n), 'banker');
      expect(r.payoutFactor).toBe(r.winner === 'banker' ? 1.95 : r.winner === 'tie' ? 1 : 0);
      expect(baccarat(at(n), 'tie').payoutFactor).toBe(r.winner === 'tie' ? 9 : 0);
      expect(r.player.length).toBeGreaterThanOrEqual(2);
      expect(r.player.length).toBeLessThanOrEqual(3);
    }
  });
});

describe('crash curve', () => {
  it('starts at 1.00 and inverts', () => {
    expect(crashMultiplierAt(0)).toBe(1);
    for (const m of [1.01, 1.5, 2, 10, 100]) expect(crashMultiplierAt(crashTimeFor(m))).toBeGreaterThanOrEqual(m);
    expect(crashMultiplierAt(crashTimeFor(2) - 200)).toBeLessThan(2);
  });
});
