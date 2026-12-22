import { describe, expect, it } from 'vitest';
import {
  abyss, abyssPlay, abyssWins, ABYSS_BUY_PRICE, ABYSS_MAX_WIN, ABYSS_SIZE, ABYSS_TOP_SPOT, ember, emberPlay, emberWins, EMBER_BUY_PRICE, EMBER_MAX_WIN, EMBER_ROWS, storm, stormPlay, STORM_BUY_PRICE, STORM_MAX_WIN, STORM_ORB,
} from '../src/index.js';
import {
  catwalk, CATWALK_WILD, catwalkWins, floats, floatStream, hiloChances, hiloRank, keno, kenoChance, kenoDraw, kenoTable, ladder, LADDER_LEVELS, ladderReveal, market,
  MARKET_BUY_PRICE, MARKET_LANTERN, MARKET_MAX_WIN, marketPlay, marketSymbolPay, STREET_LEVELS, streetCar, streetMultiplier, TOWERS_LEVELS, TOWERS_ROWS, towersLayout, wheelTable,
  WHEEL_SEGMENTS, yarn, YARN_BUY_PRICE, YARN_WILD, yarnClusters, yarnPlay, catwalkPlay, type SeedInput,
} from '../src/index.js';
import {
  alleyTiles, ALLEY_SNAKES, balloonBurst, balloonMultiplier, BALLOON_LEVELS, BIGSIX_KINDS, BIGSIX_WHEEL, bigsixPays, cardFromIndex, CRATE_TIERS, crateTable, CUPS_LEVELS, CUPS_ROUNDS, cupsLayout, GEM_HANDS, gemHand,
  haul, HAUL_BUY_PRICE, HAUL_GRAND, haulPlay, poker, pokerDeck, POKER_HANDS, pokerHand, quick, QUICK_GAMES, quickOptions, quickTop, RACE_CHANCES, raceOrder, racePays, RPS_MOVES, SCRATCH_PRIZES, scratchCard,
  sicboPays, SICBO_PICKS, temple, TEMPLE_BUY_PRICE, TEMPLE_IDOL, templePlay, templeWins, triple, triplePlay, TRIPLE_WILD, tripleWins, versusPays, ways, WAYS_BUY_PRICE, waysPlay, WAYS_WILD, waysWins,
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
    expect(mean(() => triplePlay(next).total, 300_000)).toBeCloseTo(0.96, 1);
    expect(mean(() => haulPlay(next, true).total, 40_000) / HAUL_BUY_PRICE).toBeCloseTo(0.96, 1);
    expect(mean(() => waysPlay(next, true).total, 25_000) / WAYS_BUY_PRICE).toBeCloseTo(0.96, 1);
    expect(mean(() => stormPlay(next, true).total, 25_000) / STORM_BUY_PRICE).toBeCloseTo(0.96, 1);
    expect(mean(() => emberPlay(next, true).total, 40_000) / EMBER_BUY_PRICE).toBeCloseTo(0.96, 1);
    expect(mean(() => abyssPlay(next, true).total, 15_000) / ABYSS_BUY_PRICE).toBeCloseTo(0.96, 1);
    expect(mean(() => templePlay(next, true).total, 40_000) / TEMPLE_BUY_PRICE).toBeCloseTo(0.96, 1);
  }, 90_000);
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

describe('Triple Paw, Golden Haul, Rooftop Ways and Cat Temple', () => {
  it('are repeatable and add up', () => {
    for (const play of [(i: SeedInput) => triple(i), haul, ways, temple]) for (let n = 0; n < 200; n++) {
      const buy = n % 3 === 0;
      const r = play(seed(n), buy);
      expect(play(seed(n), buy)).toEqual(r);
      expect(r.total).toBe((r.spins as { total: number }[]).reduce((a, s) => a + s.total, 0));
    }
  });

  it('pay the right lines and ways', () => {
    expect(tripleWins([1, 0, 2, 3, 0, 4, 5, TRIPLE_WILD, 1])).toEqual([{ line: 0, symbol: 0, pay: 130 }]);
    // Two keys, then a wild worth three and a key, then one key: 2 x 4 x 1 ways.
    const grid = [0, 0, 6, 5, WAYS_WILD + 2, 0, 5, 6, 0, 4, 4, 4, 1, 2, 3, 1, 1, 2, 3, 1];
    expect(waysWins(grid)).toEqual([{ symbol: 0, reels: 3, ways: 8, pay: 32 }]);
    expect(templeWins([0, 4, 1, 2, TEMPLE_IDOL, 3, 1, 4, 0, 2, 5, 3, 0, 1, 2])).toContainEqual({ line: 0, symbol: 4, count: 3, pay: 90 });
  });

  it('keeps every coin during a haul and resets the respins on a new one', () => {
    let grew = 0;
    for (let n = 0; n < 300; n++) {
      const { spins, maxed } = haul(seed(n), true);
      spins.slice(1).forEach((s, i) => {
        const prev = spins[i]!;
        prev.coins.forEach((v, c) => { if (v) expect(s.coins[c]).toBe(v); });
        const more = s.coins.filter(Boolean).length > prev.coins.filter(Boolean).length;
        if (more) grew++;
        if (!s.grand) expect(s.left).toBe(more ? 3 : prev.left - 1);
      });
      const end = spins.at(-1)!;
      if (!maxed) expect(end.total).toBe(end.coins.reduce((a, b) => a + b, 0) + (end.grand ? HAUL_GRAND : 0));
    }
    expect(grew).toBeGreaterThan(100);
  });

  it('grows the drawn temple symbol only in free spins', () => {
    for (let n = 0; n < 200; n++) {
      const r = temple(seed(n), true);
      for (const s of r.spins) for (const reel of s.grown) expect(s.grid.slice(reel * 3, reel * 3 + 3)).toContain(r.symbol);
      expect(r.spins.length).toBeLessThanOrEqual(40);
    }
    for (let n = 0; n < 200; n++) expect(temple(seed(n)).spins[0]!.grown).toEqual([]);
  });
});

describe('one-tap games', () => {
  const near = (ev: number) => { expect(ev).toBeLessThanOrEqual(0.99 + 1e-9); expect(ev).toBeGreaterThan(0.975); };
  it('price every option at or just under 1 - edge', () => {
    expect(RACE_CHANCES.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    RACE_CHANCES.forEach((p, i) => near(p * racePays(i, 0.01)));
    for (const t of CRATE_TIERS) { const table = crateTable(t, 0.01); expect(table.reduce((a, i) => a + i.chance, 0)).toBeCloseTo(1, 9); near(table.reduce((a, i) => a + i.chance * i.pays, 0)); }
    expect(GEM_HANDS.reduce((a, h) => a + h.ways, 0)).toBe(7 ** 5);
    near(GEM_HANDS.reduce((a, h) => a + h.ways * h.pays, 0) / 7 ** 5);
    near(SCRATCH_PRIZES.reduce((a, p) => a + p.chance * p.pays, 0));
    near((6 / 13) * versusPays('cat', 0.01));
    near((1 / 13) * versusPays('tie', 0.01));
    BIGSIX_KINDS.forEach((k, i) => { expect(BIGSIX_WHEEL.filter((x) => x === i)).toHaveLength(k.count); near((k.count / 54) * bigsixPays(i, 0.01)); });
    // Sic Bo over all 216 rolls, through the real game function's payout rules.
    for (const pick of SICBO_PICKS) {
      let total = 0;
      for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) for (let c = 1; c <= 6; c++) {
        const sum = a + b + c, triplet = a === b && b === c, pays = sicboPays(pick, 0.01);
        const hits = pick.startsWith('face') ? [a, b, c].filter((x) => x === Number(pick.slice(4))).length
          : Number(pick.startsWith('total') ? sum === Number(pick.slice(5)) : pick === 'triple' ? triplet : !triplet && { small: sum <= 10, big: sum > 10, odd: sum % 2 === 1, even: sum % 2 === 0 }[pick]);
        total += hits ? pays[hits - 1]! : 0;
      }
      near(total / 216);
    }
  });

  it('settle within the published top prize and refuse unknown options', () => {
    for (const g of QUICK_GAMES) for (const pick of quickOptions(g)) for (let n = 0; n < 60; n++) {
      const r = quick(seed(n), g, pick, 0.01);
      expect(quick(seed(n), g, pick, 0.01)).toEqual(r);
      expect(r.multiplier).toBeLessThanOrEqual(quickTop(g, pick, 0.01));
    }
    expect(() => quick(seed(0), 'race', '6', 0.01)).toThrow();
    expect(() => quick(seed(0), 'sicbo', 'total3', 0.01)).toThrow();
  });

  it('race, scratch and gems show what they paid for', () => {
    let wins = 0;
    for (let n = 0; n < 4000; n++) {
      const order = raceOrder(seed(n));
      expect([...order].sort()).toEqual([0, 1, 2, 3, 4, 5]);
      if (order[0] === 0) wins++;
      const { cells, prize } = scratchCard(seed(n));
      expect(cells).toHaveLength(9);
      SCRATCH_PRIZES.forEach((_, i) => { const k = cells.filter((c) => c === i).length; if (i === prize) expect(k).toBe(3); else expect(k).toBeLessThan(3); });
    }
    expect(wins / 4000).toBeCloseTo(0.3, 1);
    expect([[1, 1, 1, 1, 1], [1, 1, 1, 1, 2], [1, 1, 1, 2, 2], [1, 1, 1, 2, 3], [1, 1, 2, 2, 3], [1, 1, 2, 3, 4], [0, 1, 2, 3, 4]].map(gemHand)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
});

describe('Video Poker', () => {
  const hand = (s: string) => pokerHand(s.split(' ').map((c) => cardFromIndex('SHDC'.indexOf(c.at(-1)!) * 13 + ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'].indexOf(c.slice(0, -1)))));
  it('ranks hands', () => {
    const names = ['10S JS QS KS AS', '5H 6H 7H 8H 9H', '9S 9H 9D 9C 2S', '3S 3H 3D KC KS', '2S 5S 9S JS KS', '10S JH QS KS AS', '7S 7H 7D 2C KS', '7S 7H 2D 2C KS', 'JS JH 2D 3C KS'].map(hand);
    expect(names).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(hand('10S 10H 2D 3C KS')).toBeNull();
    expect(hand('AS 2H 3D 4C 5S')).toBe(5);
    expect(hand('AS AH 2D 3C KS')).toBe(8);
    expect(hand('QS KH AD 2C 3S')).toBeNull();
  });
  it('deals ten different cards and keeps the held ones', () => {
    for (let n = 0; n < 300; n++) {
      const deck = pokerDeck(seed(n));
      expect(new Set(deck.map((c) => c.index)).size).toBe(10);
      const r = poker(seed(n), [1, 3]);
      expect(r.cards).toEqual([deck[5], deck[1], deck[6], deck[3], deck[7]]);
      expect(r.multiplier).toBe(r.hand === null ? 0 : POKER_HANDS[r.hand]!.pays);
    }
  });
});

describe('Balloon, Fish Cups, Paw Paper Scissors and Snake Alley', () => {
  it('balloon bursts at its pump, and survival chance times pay is at most 1 - edge', () => {
    for (const level of LADDER_LEVELS) {
      let survive = 1;
      for (let k = 1; k <= 25 - BALLOON_LEVELS[level]; k++) {
        survive *= (25 - BALLOON_LEVELS[level] - k + 1) / (25 - k + 1);
        const ev = survive * balloonMultiplier(level, k, 0.01);
        expect(ev).toBeLessThanOrEqual(0.99 + 1e-9);
        expect(ev).toBeGreaterThan(0.97);
      }
      for (let n = 0; n < 60; n++) {
        const burst = balloonBurst(seed(n), level);
        // With one bad breath it can be the very last one, and then every pump on offer is good.
        if (burst <= 25 - BALLOON_LEVELS[level]) expect(ladder(seed(n), 'balloon', level, new Array<string>(burst).fill('go'), 0.01)).toMatchObject({ status: 'lost', multiplier: 0 });
        if (burst > 1) expect(ladder(seed(n), 'balloon', level, new Array<string>(burst - 1).fill('go'), 0.01).status).not.toBe('lost');
      }
    }
  });

  it('cups can be followed to the top and show no round early', () => {
    for (const level of LADDER_LEVELS) {
      const layout = cupsLayout(seed(8), level);
      const right = layout.map((r) => String(r[0]));
      for (let k = 0; k <= CUPS_ROUNDS; k++) {
        const s = ladder(seed(8), 'cups', level, right.slice(0, k), 0.01);
        expect(s.status).toBe(k === CUPS_ROUNDS ? 'top' : 'active');
        expect(s.view.fish).toEqual(layout.slice(0, k));
      }
      const wrong = Array.from({ length: CUPS_LEVELS[level].cups }, (_, i) => i).find((i) => !layout[0]!.includes(i))!;
      expect(ladder(seed(8), 'cups', level, [String(wrong)], 0.01).status).toBe('lost');
    }
  });

  it('rock paper scissors wins, draws and loses a third each', () => {
    const seen = { win: 0, draw: 0, lost: 0 };
    for (let n = 0; n < 3000; n++) {
      const s = ladder(seed(n), 'rps', 'medium', ['rock'], 0.01);
      const theirs = (s.view.throws as string[])[0];
      const want = theirs === 'rock' ? 'draw' : theirs === 'scissors' ? 'win' : 'lost';
      expect(s.status).toBe(want === 'lost' ? 'lost' : 'active');
      expect(s.multiplier).toBe({ win: 1.98, draw: 1, lost: 0 }[want]);
      seen[want as keyof typeof seen]++;
    }
    for (const v of Object.values(seen)) expect(v / 3000).toBeCloseTo(1 / 3, 1);
    expect(ladder(seed(1), 'rps', 'medium', [], 0.01).next).toEqual(Object.fromEntries(RPS_MOVES.map((m) => [m, 1.98])));
  });

  it('alley tiles are fair before the edge and snakes end the round', () => {
    for (const level of LADDER_LEVELS) {
      const tiles = alleyTiles(level);
      expect(Object.entries(tiles).reduce((a, [t, m]) => a + ((6 - Math.abs(Number(t) - 7)) / 36) * m, 0)).toBeCloseTo(1, 9);
      for (let n = 0; n < 100; n++) {
        const s = ladder(seed(n), 'alley', level, ['go'], 0.01);
        const [a, b] = (s.view.rolls as [number, number][])[0]!;
        expect(s.status).toBe(ALLEY_SNAKES[level].includes(a + b) ? 'lost' : 'active');
        if (s.status === 'active') expect(s.multiplier).toBeLessThanOrEqual(0.99 * tiles[a + b]!);
      }
    }
  });
});

describe('Stormclaw, Ember Wyrm and Abyss Eight', () => {
  it('are repeatable, add up and stay under the ceiling', () => {
    for (const [play, max] of [[storm, STORM_MAX_WIN], [ember, EMBER_MAX_WIN], [abyss, ABYSS_MAX_WIN]] as const) for (let n = 0; n < 200; n++) {
      const buy = n % 3 === 0;
      const r = play(seed(n), buy);
      expect(play(seed(n), buy)).toEqual(r);
      expect(r.total).toBeLessThanOrEqual(max * 100);
      if (!r.maxed) expect(r.total).toBe((r.spins as { total: number }[]).reduce((a, s) => a + s.total, 0));
    }
  });

  it('strikes symbols into orbs, and the orbs left on the board are the ones added up', () => {
    let struck = 0;
    for (let n = 0; n < 400; n++) for (const s of storm(seed(n), n % 4 === 0).spins) {
      s.steps.forEach((step, i) => {
        for (const { cell, was } of step.struck) { struck++; expect(i).toBeGreaterThan(0); expect(was).toBeLessThan(STORM_ORB); expect(step.grid[cell]).toBeGreaterThan(STORM_ORB); }
      });
      const left = s.steps.at(-1)!.grid.reduce((a, v) => a + (v > STORM_ORB ? v - STORM_ORB : 0), 0);
      expect(s.orbs).toBe(left);
    }
    expect(struck).toBeGreaterThan(20);
  });

  it('counts ways through burning reels with their multiplier', () => {
    const quiet = new Array<number>(6 * EMBER_ROWS).fill(7).map((_, i) => [0, 1, 2, 3][i % 4]! + (Math.floor(i / 4) % 2) * 4);
    expect(emberWins(quiet, [0, 0, 0, 0, 0, 0])).toEqual([]);
    const lit = emberWins(quiet, [0, 3, 0, 0, 0, 0]);
    // Reels 1 and 3 share symbols 0 to 3, and the burning reel 2 is wild on four rows at 3x.
    expect(lit.map((w) => [w.symbol, w.reels, w.ways])).toEqual([[0, 3, 12], [1, 3, 12], [2, 3, 12], [3, 3, 12]]);
  });

  it('keeps burning reels and glowing cells through the free spins', () => {
    for (let n = 0; n < 60; n++) {
      const fire = ember(seed(n), true).spins;
      fire.forEach((s, i) => { if (i) s.burning.forEach((m, reel) => expect(m).toBeGreaterThanOrEqual(fire[i - 1]!.burning[reel]!)); });
      const all = abyss(seed(n), true).spins.flatMap((s) => s.steps);
      all.forEach((step, i) => { if (i) step.spots.forEach((v, c) => { expect(v).toBeGreaterThanOrEqual(all[i - 1]!.spots[c]!); expect(v).toBeLessThanOrEqual(ABYSS_TOP_SPOT); }); });
    }
  });

  it('multiplies a group by the sum of the glowing cells under it', () => {
    const grid = Array.from({ length: ABYSS_SIZE ** 2 }, (_, i) => 1 + ((i + Math.floor(i / ABYSS_SIZE)) % 2)); for (let i = 0; i < 5; i++) grid[i] = 0;
    const spots = new Array<number>(ABYSS_SIZE ** 2).fill(0); const [plain] = abyssWins(grid, spots); spots[0] = 4; spots[1] = 2; const [glowing] = abyssWins(grid, spots);
    expect(plain!.multiplier).toBe(1); expect(glowing!.multiplier).toBe(6); expect(glowing!.pay).toBe(plain!.pay * 6);
  });
});
