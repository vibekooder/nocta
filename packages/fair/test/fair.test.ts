import { createHmac, createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  buildChain, coinflip, crashPoint, dice, diceMultiplier, drawCards, floats, generateServerSeed,
  hashServerSeed, limbo, limboResult, minesLayout, minesMultiplier, plinko, plinkoTable,
  roulettePocket, verifyChainLink, PLINKO_ROWS, type SeedInput,
} from '../src/index.js';

const SEED: SeedInput = {
  serverSeed: 'a'.repeat(64),
  clientSeed: 'nocta-client',
  nonce: 0,
};
const seedAt = (nonce: number): SeedInput => ({ ...SEED, nonce });

describe('rng', () => {
  it('matches an independent HMAC-SHA256 implementation (node:crypto)', () => {
    const digest = createHmac('sha256', SEED.serverSeed).update(`${SEED.clientSeed}:${SEED.nonce}:0`).digest();
    const expected = digest[0]! / 256 + digest[1]! / 256 ** 2 + digest[2]! / 256 ** 3 + digest[3]! / 256 ** 4;
    expect(floats(SEED, 1)[0]).toBe(expected);
  });

  it('is deterministic and continues across 32-byte blocks', () => {
    const a = floats(SEED, 20);
    const b = floats(SEED, 20);
    expect(a).toEqual(b);
    const block1 = createHmac('sha256', SEED.serverSeed).update(`${SEED.clientSeed}:${SEED.nonce}:1`).digest();
    expect(a[8]).toBe(block1[0]! / 256 + block1[1]! / 256 ** 2 + block1[2]! / 256 ** 3 + block1[3]! / 256 ** 4);
  });

  it('changes with nonce and client seed', () => {
    expect(floats(seedAt(1), 1)).not.toEqual(floats(seedAt(2), 1));
    expect(floats({ ...SEED, clientSeed: 'other' }, 1)).not.toEqual(floats(SEED, 1));
  });

  it('rejects malformed inputs', () => {
    expect(() => floats({ ...SEED, serverSeed: 'xyz' }, 1)).toThrow();
    expect(() => floats({ ...SEED, clientSeed: '' }, 1)).toThrow();
    expect(() => floats({ ...SEED, nonce: -1 }, 1)).toThrow();
  });

  it('produces uniform floats in [0, 1)', () => {
    const buckets = new Array(10).fill(0);
    const N = 20000;
    for (let n = 0; n < N / 8; n++) for (const f of floats(seedAt(n), 8)) {
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
      buckets[Math.floor(f * 10)]++;
    }
    for (const c of buckets) expect(Math.abs(c - N / 10)).toBeLessThan(N / 10 * 0.1);
  });

  it('commits to server seeds with sha256', () => {
    const s = generateServerSeed();
    expect(s).toMatch(/^[0-9a-f]{64}$/);
    expect(hashServerSeed(s)).toBe(createHash('sha256').update(s).digest('hex'));
  });
});

describe('dice', () => {
  it('rolls within 0.00 to 100.00 and pays 1% edge at 50% chance', () => {
    expect(diceMultiplier({ target: 50, direction: 'over' }, 0.01)).toBe(1.98);
    const r = dice(SEED, { target: 50, direction: 'over' }, 0.01);
    expect(r.roll).toBeGreaterThanOrEqual(0);
    expect(r.roll).toBeLessThanOrEqual(100);
    expect(r.win).toBe(r.roll > 50);
  });

  it('has expected return close to 99%', () => {
    let ret = 0;
    const N = 40000;
    for (let n = 0; n < N; n++) ret += dice(seedAt(n), { target: 50, direction: 'under' }, 0.01).multiplier;
    expect(ret / N).toBeGreaterThan(0.97);
    expect(ret / N).toBeLessThan(1.01);
  });

  it('rejects out-of-range targets', () => {
    expect(() => dice(SEED, { target: 99.99, direction: 'over' }, 0.01)).not.toThrow();
    expect(() => dice(SEED, { target: 100, direction: 'over' }, 0.01)).toThrow();
    expect(() => dice(SEED, { target: 1, direction: 'over' }, 0.01)).toThrow();
  });
});

describe('limbo and crash distribution', () => {
  it('limbo: P(result >= 2) is about 49.5%', () => {
    const N = 40000;
    let hits = 0;
    for (let n = 0; n < N; n++) if (limboResult(seedAt(n), 0.01) >= 2) hits++;
    expect(hits / N).toBeGreaterThan(0.48);
    expect(hits / N).toBeLessThan(0.51);
  });

  it('limbo pays the target on a win', () => {
    const r = limbo(SEED, 1.5, 0.01);
    expect(r.multiplier).toBe(r.win ? 1.5 : 0);
  });

  it('crash chain links verify and crash points have the same distribution', () => {
    const chain = buildChain('b'.repeat(64), 50);
    const commitment = chain[0]!;
    // the commitment is hashed from later seeds: each round seed hashes forward to the previous one
    expect(verifyChainLink(chain[10]!, commitment)).toBe(10);
    expect(verifyChainLink('c'.repeat(64), commitment, 100)).toBeNull();
    let hits = 0;
    const N = 20000;
    for (let i = 0; i < N; i++) if (crashPoint(createHash('sha256').update(String(i)).digest('hex'), 'salt', 0.01) >= 2) hits++;
    expect(hits / N).toBeGreaterThan(0.48);
    expect(hits / N).toBeLessThan(0.51);
  });
});

describe('coinflip and roulette', () => {
  it('coinflip pays 1.98x at 1% edge', () => {
    const r = coinflip(SEED, 'heads', 0.01);
    expect(r.multiplier).toBe(r.win ? 1.98 : 0);
  });
  it('roulette covers all 37 pockets', () => {
    const seen = new Set<number>();
    for (let n = 0; n < 2000; n++) seen.add(roulettePocket(seedAt(n)));
    expect(seen.size).toBe(37);
    expect(Math.max(...seen)).toBe(36);
  });
});

describe('mines', () => {
  it('places exactly N unique mines on 25 tiles', () => {
    for (let n = 0; n < 200; n++) {
      const layout = minesLayout(seedAt(n), 5);
      expect(new Set(layout).size).toBe(5);
      for (const t of layout) expect(t >= 0 && t < 25).toBe(true);
    }
  });
  it('multiplier matches fair odds minus edge', () => {
    // 1 mine, 1 safe reveal: fair odds 25/24
    expect(minesMultiplier(1, 1, 0.01)).toBe(Math.floor((0.99 * 25) / 24 * 100) / 100);
    expect(minesMultiplier(3, 0, 0.01)).toBe(1);
    expect(() => minesMultiplier(3, 23, 0.01)).toThrow();
  });
});

describe('plinko', () => {
  it('every table has expected return between 98% and 99%', () => {
    for (const rows of PLINKO_ROWS) for (const risk of ['low', 'medium', 'high'] as const) {
      const table = plinkoTable(rows, risk, 0.01);
      let c = 1;
      let ev = 0;
      for (let k = 0; k <= rows; k++) {
        ev += (table[k]! * c) / 2 ** rows;
        c = (c * (rows - k)) / (k + 1);
      }
      expect(ev).toBeLessThanOrEqual(0.99 + 1e-9);
      expect(ev).toBeGreaterThan(0.98);
      expect(table).toEqual([...table].reverse());
    }
  });
  it('bucket equals the number of right bounces', () => {
    const r = plinko(SEED, 12, 'medium', 0.01);
    expect(r.path).toHaveLength(12);
    expect(r.bucket).toBe(r.path.filter((p) => p === 'R').length);
  });
});

describe('cards', () => {
  it('draws valid cards deterministically', () => {
    const cards = drawCards(SEED, 6);
    expect(cards).toHaveLength(6);
    expect(cards).toEqual(drawCards(SEED, 6));
    for (const c of cards) expect(c.index >= 0 && c.index < 52).toBe(true);
  });
});
