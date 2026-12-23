import { describe, expect, it } from 'vitest';
import { raffleTickets } from '../src/index.js';

const seed = 'ab'.repeat(32);

describe('raffle draw', () => {
  it('is repeatable and depends on the seed and the raffle', () => {
    expect(raffleTickets(seed, 'r1', 5000, 10)).toEqual(raffleTickets(seed, 'r1', 5000, 10));
    expect(raffleTickets(seed, 'r1', 5000, 10)).not.toEqual(raffleTickets(seed, 'r2', 5000, 10));
    expect(raffleTickets(seed, 'r1', 5000, 10)).not.toEqual(raffleTickets('cd'.repeat(32), 'r1', 5000, 10));
  });
  it('never draws a ticket twice or outside the range', () => {
    expect(raffleTickets(seed, 'r', 6, 10).sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(raffleTickets(seed, 'r', 0, 10)).toEqual([]);
  });
  it('gives every ticket the same chance', () => {
    const hits = [0, 0, 0, 0];
    for (let i = 0; i < 8000; i++) hits[raffleTickets(seed, `r${i}`, 4, 1)[0]! - 1]!++;
    for (const h of hits) expect(Math.abs(h - 2000)).toBeLessThan(200);
  });
});
