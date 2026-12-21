import { secp256k1 } from '@noble/curves/secp256k1.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { HDKey } from '@scure/bip32';

/**
 * EVM address helpers for watch-only deposits. Only extended PUBLIC keys are accepted: the
 * server can derive and watch addresses but can never sign, so a server breach cannot move funds.
 */

const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export function isEvmAddress(s: string) {
  return EVM_ADDRESS.test(s);
}

/** EIP-55 mixed-case checksum. */
export function toChecksumAddress(address: string) {
  if (!isEvmAddress(address)) throw new Error('not an EVM address');
  const lower = address.slice(2).toLowerCase();
  const hash = bytesToHex(keccak_256(new TextEncoder().encode(lower)));
  let out = '0x';
  for (let i = 0; i < 40; i++) out += parseInt(hash[i]!, 16) >= 8 ? lower[i]!.toUpperCase() : lower[i];
  return out;
}

export function addressFromPublicKey(publicKey: Uint8Array) {
  const uncompressed = secp256k1.Point.fromBytes(publicKey).toBytes(false); // 0x04 || X || Y
  return toChecksumAddress(`0x${bytesToHex(keccak_256(uncompressed.slice(1))).slice(-40)}`);
}

/** Parses an extended public key and refuses anything that carries a private key. */
export function parseXpub(xpub: string) {
  const key = HDKey.fromExtendedKey(xpub.trim());
  if (key.privateKey) throw new Error('SEPOLIA_XPUB holds a private key. Give the server only the extended PUBLIC key (xpub).');
  return key;
}

/** Address at <xpub>/<index>. With the account-level xpub (m/44'/60'/0'), pass the change level too. */
export function deriveEvmAddress(xpub: HDKey, index: number) {
  if (!Number.isInteger(index) || index < 0 || index >= 2 ** 31) throw new Error('derivation index out of range');
  const child = xpub.deriveChild(index);
  if (!child.publicKey) throw new Error('could not derive a public key');
  return addressFromPublicKey(child.publicKey);
}
