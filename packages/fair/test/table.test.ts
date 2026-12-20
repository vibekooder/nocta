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
  it('counts soft and hard totals', () => {
    expect(handTotal([card('A'), card('6')])).toEqual({ total: 17, soft: true });
    expect(handTotal([card('A'), card('6'), card('K')])).toEqual({ total: 17, soft: false });
    expect(handTotal([card('A'), card('A'), card('9')])).toEqual({ total: 21, soft: true });
  });

  it('replays the same hand from the same seed and actions', () => {
    for (let n = 0; n < 50; n++) {
      const s = blackjack(at(n), []);
      if (s.status === 'active') expect(blackjack(at(n), ['hit'])).toEqual(blackjack(at(n), ['hit']));
    }
  });

  it('hides the dealer hole card while the hand is active', () => {
    const n = [...Array(100).keys()].find((i) => blackjack(at(i), []).status === 'active')!;
    const s = blackjack(at(n), []);
    expect(s.dealer).toHaveLength(1);
    expect(s.allowed).toEqual(['hit', 'stand', 'double']);
  });

  it('double draws exactly one card and ends the hand', () => {
    const n = [...Array(100).keys()].find((i) => blackjack(at(i), []).status === 'active')!;
    const s = blackjack(at(n), ['double']);
    expect(s.player).toHaveLength(3);
    expect(s.doubled).toBe(true);
    expect(s.status).toBe('settled');
    expect(() => blackjack(at(n), ['double', 'hit'])).toThrow(RangeError);
    expect(() => blackjack(at(n), ['hit', 'double'])).toThrow(RangeError);
  });

  it('settles naturals on the deal and refuses further actions', () => {
    const n = [...Array(2000).keys()].find((i) => blackjack(at(i), []).result === 'blackjack')!;
    expect(blackjack(at(n), []).payoutFactor).toBe(2.5);
    expect(() => blackjack(at(n), ['hit'])).toThrow(RangeError);
  });

  it('dealer stands on all 17s and the payout matches the comparison', () => {
    for (let n = 0; n < 400; n++) {
      let s = blackjack(at(n), []);
      const acts: BlackjackAction[] = [];
      while (s.status === 'active') { acts.push(s.playerTotal < 17 ? 'hit' : 'stand'); s = blackjack(at(n), acts); }
      if (s.playerTotal > 21) { expect(s.result).toBe('lose'); continue; }
      if (s.result === 'blackjack') continue;
      const d = handTotal(s.dealer);
      if (s.dealer.length > 2) expect(handTotal(s.dealer.slice(0, -1)).total).toBeLessThan(17);
      expect(d.total).toBeGreaterThanOrEqual(17);
      const expected = d.total > 21 || s.playerTotal > d.total ? 2 : s.playerTotal === d.total ? 1 : 0;
      expect(s.payoutFactor).toBe(expected);
    }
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
