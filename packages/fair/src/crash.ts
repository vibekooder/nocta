import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { assertEdge, floor2, type HouseEdge } from './edge.js';

/**
 * Crash uses one shared hash chain per room. The chain is generated backwards:
 * seed[n] is random, seed[i] = sha256(seed[i+1]). Rounds are played from seed[0]
 * forwards, and the terminating hash is published before the first round, so every
 * revealed round seed can be hashed forward to prove it was fixed in advance.
 */
export function nextChainHash(seedHex: string): string {
  return bytesToHex(sha256(hexToBytes(seedHex)));
}

export function buildChain(terminalSeedHex: string, length: number): string[] {
  const chain = [terminalSeedHex];
  for (let i = 1; i < length; i++) chain.push(nextChainHash(chain[i - 1]!));
  return chain.reverse(); // chain[0] is played first
}

/** Verifies that `roundSeed` hashes forward to `commitment` within `maxSteps`. */
export function verifyChainLink(roundSeed: string, commitment: string, maxSteps = 1_000_000): number | null {
  let h = roundSeed;
  for (let i = 0; i <= maxSteps; i++) {
    if (h === commitment) return i;
    h = nextChainHash(h);
  }
  return null;
}

/**
 * Crash point from HMAC-SHA256(roundSeed, salt), where salt is a value published
 * before the chain starts (for example a future block hash). Uses the first 52 bits.
 * P(crash >= m) = (1 - edge) / m.
 */
export function crashPoint(roundSeedHex: string, salt: string, edge: HouseEdge): number {
  assertEdge(edge);
  const h = bytesToHex(hmac(sha256, hexToBytes(roundSeedHex), utf8ToBytes(salt)));
  const r = parseInt(h.slice(0, 13), 16) / 2 ** 52;
  return Math.max(1, floor2((1 - edge) / (1 - r)));
}
