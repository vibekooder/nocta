import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, randomBytes, utf8ToBytes } from '@noble/hashes/utils.js';

/** Inputs that fully determine one bet's outcome. */
export interface SeedInput {
  /** Secret server seed (hex string). Revealed after the player rotates seeds. */
  serverSeed: string;
  /** Player-chosen seed. Any non-empty string up to 64 characters. */
  clientSeed: string;
  /** Bet counter on this seed pair, starting at 0. */
  nonce: number;
}

const BYTES_PER_FLOAT = 4;
const BLOCK_BYTES = 32;

export function assertSeedInput({ serverSeed, clientSeed, nonce }: SeedInput): void {
  if (!/^[0-9a-f]{64}$/i.test(serverSeed)) throw new RangeError('serverSeed must be 64 hex characters');
  if (clientSeed.length < 1 || clientSeed.length > 64) throw new RangeError('clientSeed must be 1 to 64 characters');
  if (!Number.isSafeInteger(nonce) || nonce < 0) throw new RangeError('nonce must be a non-negative integer');
}

/** 32 bytes from HMAC-SHA256(serverSeed, `${clientSeed}:${nonce}:${round}`). */
export function block(input: SeedInput, round: number): Uint8Array {
  return hmac(sha256, utf8ToBytes(input.serverSeed), utf8ToBytes(`${input.clientSeed}:${input.nonce}:${round}`));
}

/** Converts 4 bytes into a float in [0, 1): b0/256 + b1/256^2 + b2/256^3 + b3/256^4. */
export function bytesToFloat(bytes: Uint8Array, offset = 0): number {
  let result = 0;
  let divisor = 1;
  for (let i = 0; i < BYTES_PER_FLOAT; i++) {
    divisor *= 256;
    result += (bytes[offset + i] ?? 0) / divisor;
  }
  return result;
}

/** Deterministic stream of `count` floats in [0, 1) for one bet. */
export function floats(input: SeedInput, count: number): number[] {
  assertSeedInput(input);
  if (!Number.isInteger(count) || count < 1 || count > 1024) throw new RangeError('count must be 1 to 1024');
  const out: number[] = [];
  const perBlock = BLOCK_BYTES / BYTES_PER_FLOAT;
  for (let round = 0; out.length < count; round++) {
    const bytes = block(input, round);
    for (let i = 0; i < perBlock && out.length < count; i++) out.push(bytesToFloat(bytes, i * BYTES_PER_FLOAT));
  }
  return out;
}

export function float(input: SeedInput): number {
  return floats(input, 1)[0]!;
}

/** New 32-byte server seed from a CSPRNG, hex encoded. */
export function generateServerSeed(): string {
  return bytesToHex(randomBytes(32));
}

/** Public commitment shown before play: SHA-256 of the server seed string. */
export function hashServerSeed(serverSeed: string): string {
  return bytesToHex(sha256(utf8ToBytes(serverSeed)));
}

/** Default client seed suggestion (16 random bytes, hex). */
export function generateClientSeed(): string {
  return bytesToHex(randomBytes(16));
}
