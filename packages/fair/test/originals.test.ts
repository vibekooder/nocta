import { describe, expect, it } from 'vitest';
import {
  catwalk, CATWALK_WILD, catwalkWins, floats, floatStream, hiloChances, hiloRank, keno, kenoChance, kenoDraw, kenoTable, ladder, LADDER_LEVELS, ladderReveal, market,
  MARKET_BUY_PRICE, MARKET_LANTERN, MARKET_MAX_WIN, marketPlay, marketSymbolPay, STREET_LEVELS, streetCar, streetMultiplier, TOWERS_LEVELS, TOWERS_ROWS, towersLayout, wheelTable,
  WHEEL_SEGMENTS, yarn, YARN_BUY_PRICE, YARN_WILD, yarnClusters, yarnPlay, catwalkPlay, type SeedInput,
} from '../src/index.js';

const seed = (nonce: number): SeedInput => ({ serverSeed: 'ab'.repeat(32), clientSeed: 'originals', nonce });
const RISKS = ['low', 'medium', 'high'] as const;

/** Fast repeatable generator for return checks; real rounds use the HMAC stream. */
function mulberry(a: number) {
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('number stream', () => {
  it('gives the same numbers as floats()', () => {
    const next = floatStream(seed(3));
    expect(Array.from({ length: 50 }, next)).toEqual(floats(seed(3), 50));
  });
});

describe('Midnight Market', () => {
  it('is repeatable and adds up from the boards it reports', () => {
    for (let n = 0; n < 400; n++) {
      const r = market(seed(n), n % 4 === 0);
      expect(market(seed(n), n % 4 === 0)).toEqual(r);
      expect(r.total).toBe(r.spins.reduce((a, s) => a + s.total, 0));
      let lit = 0;
      for (const s of r.spins) {
        for (const step of s.steps) {
          expect(step.grid).toHaveLength(30);
          for (const w of step.wins) {
            expect(step.grid.filter((c) => c === w.symbol)).toHaveLength(w.count);
            expect(w.pay).toBe(marketSymbolPay(w.symbol, w.count));
          }
        }
        expect(s.steps.at(-1)!.wins).toEqual([]);
        const lanterns = s.steps.at(-1)!.grid.reduce((a, c) => a + Math.max(0, c - MARKET_LANTERN), 0);
        lit = s.free ? lit + lanterns : lanterns;
        expect(s.multiplier).toBe(Math.max(1, lit));
        if (!s.free) lit = 0;
      }
      const awarded = r.spins.reduce((a, s) => a + s.awarded, 0) + (n % 4 === 0 ? 9 : 0);
      if (!r.maxed) expect(r.spins.filter((s) => s.free)).toHaveLength(awarded);
    }
  });

  it('never pays more than the maximum win', () => {
    const next = mulberry(9);
    let top = 0;
    for (let i = 0; i < 20_000; i++) top = Math.max(top, marketPlay(next, true).total);
    expect(top).toBeGreaterThan(0);
    expect(top).toBeLessThanOrEqual(MARKET_MAX_WIN * 100);
  }, 30_000);
});

describe('Yarn Burst', () => {
  it('finds clusters, and a wild can join two of them', () => {
    const grid = new Array<number>(49).fill(7);
    [0, 1, 2, 3].forEach((c) => { grid[c] = 0; });
    grid[4] = YARN_WILD;
    [11, 18, 25, 32].forEach((c) => { grid[c] = 1; });
    expect(yarnClusters(grid).map((c) => [c.colour, c.cells])).toEqual([[0, [0, 1, 2, 3, 4]], [1, [4, 11, 18, 25, 32]]]);
    grid[4] = 7;
    expect(yarnClusters(grid)).toEqual([]);
  });

  it('adds up, and the chain carries across free spins only', () => {
    for (let n = 0; n < 200; n++) {
      const r = yarn(seed(n), n % 2 === 0);
      expect(r.total).toBe(r.spins.reduce((a, s) => a + s.total, 0));
      const free = r.spins.filter((s) => s.free).flatMap((s) => s.steps.map((x) => x.multiplier));
      expect([...free].sort((a, b) => a - b)).toEqual(free);
      if (!r.maxed) for (const s of r.spins) expect(s.total).toBe(s.steps.reduce((a, x) => a + x.multiplier * x.clusters.reduce((b, c) => b + c.pay, 0), 0));
    }
  });
});

describe('Cat Walk', () => {
  it('pays lines from the left with wilds', () => {
    // Middle row: gem, wild, gem, chip, chip. Everything else is arranged not to pay.
    const grid = [0, 5, 1, 2, CATWALK_WILD, 3, 4, 5, 6, 1, 0, 2, 3, 0, 4];
    expect(catwalkWins(grid)).toContainEqual({ line: 0, symbol: 5, count: 3, pay: 60 });
  });

  it('walks each cat one reel left per respin and raises the multiplier', () => {
    let walked = 0;
    for (let n = 0; n < 600; n++) {
      const r = catwalk(seed(n));
      r.spins.forEach((s, i) => {
        expect(s.multiplier).toBe(i + 1);
        const prev = r.spins[i - 1];
        prev?.grid.forEach((c, at) => { if (c === CATWALK_WILD && at >= 3) { expect(s.grid[at - 3]).toBe(CATWALK_WILD); walked++; } });
      });
      expect(r.spins.at(-1)!.grid.slice(3).includes(CATWALK_WILD)).toBe(false);
    }
    expect(walked).toBeGreaterThan(50);
  });
});

describe('slot returns', () => {
  // Wide bands: slots are too volatile to pin down in a unit test. The published 96% comes from a
  // much longer run of the same functions; this catches an accidental change to weights or pays.
  const mean = (play: () => number, n: number) => { let s = 0; for (let i = 0; i < n; i++) s += play(); return s / n / 100; };
  it('stay near 96%', () => {
    const next = mulberry(2026);
    expect(mean(() => marketPlay(next, true).total, 30_000) / MARKET_BUY_PRICE).toBeCloseTo(0.96, 1);
    expect(mean(() => yarnPlay(next, true).total, 25_000) / YARN_BUY_PRICE).toBeCloseTo(0.96, 1);
    expect(mean(() => yarnPlay(next).total, 120_000)).toBeCloseTo(0.96, 1);
    expect(mean(() => catwalkPlay(next).total, 250_000)).toBeCloseTo(0.96, 1);
  }, 60_000);
});

describe('Keno and Wheel', () => {
  it('draws ten different numbers from 1 to 40', () => {
    const seen = new Set<number>();
    for (let n = 0; n < 200; n++) {
      const d = kenoDraw(seed(n));
      expect(new Set(d).size).toBe(10);
      d.forEach((x) => { expect(x).toBeGreaterThanOrEqual(1); expect(x).toBeLessThanOrEqual(40); seen.add(x); });
    }
    expect(seen.size).toBe(40);
  });

  it('keno tables rise with hits and return at most 1 - edge', () => {
    for (const risk of RISKS) for (let k = 1; k <= 10; k++) {
      const t = kenoTable(k, risk, 0.01);
      for (let h = 1; h <= k; h++) expect(t[h]!).toBeGreaterThanOrEqual(t[h - 1]!);
      const ev = t.reduce((a, m, h) => a + m * kenoChance(k, h), 0);
      expect(ev).toBeLessThanOrEqual(0.99 + 1e-9);
      expect(ev).toBeGreaterThan(0.984);
    }
    expect(() => keno(seed(0), [1, 1], 'low', 0.01)).toThrow();
  });

  it('wheel tables return exactly 1 - edge', () => {
    for (const risk of RISKS) for (const n of WHEEL_SEGMENTS) {
      const t = wheelTable(n, risk, 0.01);
      expect(t).toHaveLength(n);
      expect(t.reduce((a, b) => a + b, 0) / n).toBeCloseTo(0.99, 9);
    }
  });
});

describe('Hilo, Towers and Street Cat', () => {
  it('hilo prices every guess at 1 - edge and follows the cards', () => {
    for (let r = 2; r <= 12; r++) expect(hiloChances(r).higher! + hiloChances(r).lower!).toBeCloseTo(14 / 13);
    for (let n = 0; n < 200; n++) {
      const s0 = ladder(seed(n), 'hilo', 'medium', [], 0.01);
      const from = hiloRank((s0.view.cards as { index: number }[])[0] as never);
      for (const [guess, pays] of Object.entries(s0.next)) {
        expect(pays).toBeCloseTo(0.99 / hiloChances(from)[guess]!, 1);
        const s1 = ladder(seed(n), 'hilo', 'medium', [guess], 0.01);
        const to = hiloRank((s1.view.cards as { index: number }[])[1] as never);
        const right = guess === 'same' ? to === from : guess === 'higher' ? (from === 1 ? to > 1 : to >= from) : (from === 13 ? to < 13 : to <= from);
        expect(s1.status).toBe(right ? 'active' : 'lost');
        expect(s1.multiplier).toBe(right ? pays : 0);
      }
      const skipped = ladder(seed(n), 'hilo', 'medium', ['skip'], 0.01);
      expect(skipped).toMatchObject({ steps: 0, multiplier: 1, status: 'active' });
    }
    const all = ladder(seed(1), 'hilo', 'medium', new Array<string>(51).fill('skip'), 0.01);
    expect(all).toMatchObject({ status: 'top', multiplier: 1, next: {} });
  });

  it('towers can be climbed to the top along the safe tiles and shows no row early', () => {
    for (const level of LADDER_LEVELS) {
      const { tiles, traps } = TOWERS_LEVELS[level];
      const layout = towersLayout(seed(5), level);
      const safe = layout.map((row) => String(Array.from({ length: tiles }, (_, i) => i).find((i) => !row.includes(i))));
      for (let k = 0; k <= TOWERS_ROWS; k++) {
        const s = ladder(seed(5), 'towers', level, safe.slice(0, k), 0.01);
        expect(s.status).toBe(k === TOWERS_ROWS ? 'top' : 'active');
        expect(s.view.traps).toHaveLength(k);
        if (k) expect(s.multiplier / (0.99 * (tiles / (tiles - traps)) ** k)).toBeCloseTo(1, 1);
      }
      expect(ladder(seed(5), 'towers', level, [String(layout[0]![0])], 0.01)).toMatchObject({ status: 'lost', multiplier: 0, next: {} });
      expect(ladderReveal(seed(5), 'towers', level)).toEqual({ layout });
    }
    expect(() => ladder(seed(5), 'towers', 'hard', ['2'], 0.01)).toThrow();
  });

  it('street cat is hit at the car and nowhere else', () => {
    for (const level of LADDER_LEVELS) for (let n = 0; n < 60; n++) {
      const car = streetCar(seed(n), level);
      const { lanes } = STREET_LEVELS[level];
      const last = car ?? lanes;
      for (let k = 1; k <= last; k++) {
        const s = ladder(seed(n), 'street', level, new Array<string>(k).fill('go'), 0.01);
        expect(s.status).toBe(k === car ? 'lost' : k === lanes ? 'top' : 'active');
        expect(s.multiplier).toBe(k === car ? 0 : streetMultiplier(level, k, 0.01));
        expect(s.view).toEqual({ lane: k });
      }
      expect(() => ladder(seed(n), 'street', level, new Array<string>(last + 1).fill('go'), 0.01)).toThrow();
    }
  });
});
