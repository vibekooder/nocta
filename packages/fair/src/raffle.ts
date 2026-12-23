import { floatStream } from './rng.js';

/**
 * Winning tickets of a raffle, best prize first. Tickets are numbered from 1 to `total` and none is
 * drawn twice. Anyone can recompute the draw from the revealed seed, the raffle id and the total.
 */
export function raffleTickets(serverSeed: string, raffleId: string, total: number, prizes: number): number[] {
  if (!Number.isSafeInteger(total) || total < 0 || total > 2 ** 31) throw new RangeError('total must be 0 to 2^31');
  const next = floatStream({ serverSeed, clientSeed: raffleId, nonce: 0 });
  const drawn = new Set<number>();
  while (drawn.size < Math.min(prizes, total)) drawn.add(Math.floor(next() * total) + 1);
  return [...drawn];
}
