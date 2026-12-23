import { appendFileSync, closeSync, existsSync, fsyncSync, openSync, readFileSync } from 'node:fs';
import { getAddress, isAddress } from 'viem';

/** The only chain this service signs for. It is a constant, not a setting, so no configuration can point it at mainnet. */
export const CHAIN_ID = 11155111;
/** Circle's USDC test token on Sepolia: the only contract it will call, and only `transfer`. */
export const USDC = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238';

const DAY = 86_400_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const UINT = /^\d{1,38}$/;

export type Asset = 'ETH' | 'USDC';
export interface SignRequest { payoutId: string; nonce: number; asset: Asset; to: string; amount: string; gas: string; maxFeePerGas: string; maxPriorityFeePerGas: string }
interface Entry { payoutId: string; nonce: number; asset: Asset; to: string; amount: string; maxFeePerGas: string; at: number }
export interface Limits { perTx: Record<Asset, bigint>; perDay: Record<Asset, bigint>; maxGasCost: bigint }

/** A request this service will never sign. Nothing was signed for it. */
export class Refused extends Error {}

export function parseRequest(b: unknown): SignRequest {
  const r = (b ?? {}) as Record<string, unknown>;
  const str = (k: string, re: RegExp) => {
    const v = r[k];
    if (typeof v !== 'string' || !re.test(v)) throw new Refused(`${k} is not valid`);
    return v;
  };
  if (r.asset !== 'ETH' && r.asset !== 'USDC') throw new Refused('asset must be ETH or USDC');
  if (typeof r.nonce !== 'number' || !Number.isSafeInteger(r.nonce) || r.nonce < 0) throw new Refused('nonce is not valid');
  if (typeof r.to !== 'string' || !isAddress(r.to, { strict: false })) throw new Refused('to is not an address');
  return {
    payoutId: str('payoutId', UUID), nonce: r.nonce, asset: r.asset, to: getAddress(r.to.toLowerCase()), amount: str('amount', UINT), gas: str('gas', UINT),
    maxFeePerGas: str('maxFeePerGas', UINT), maxPriorityFeePerGas: str('maxPriorityFeePerGas', UINT),
  };
}

/**
 * What the service has agreed to sign, kept in an append-only file. The API could be broken into;
 * this journal and its limits are what an attacker who controls the API still cannot get past.
 */
export class Journal {
  private readonly payouts = new Map<string, Entry>();
  private readonly nonces = new Map<number, string>();

  constructor(private readonly file: string, private readonly limits: Limits, private readonly own: string) {
    if (!existsSync(file)) return;
    // A damaged journal must stop the service: guessing here could sign a payout twice.
    for (const line of readFileSync(file, 'utf8').split('\n').filter(Boolean)) this.index(JSON.parse(line) as Entry);
  }

  private index(e: Entry) {
    const first = this.payouts.get(e.payoutId);
    this.payouts.set(e.payoutId, first ? { ...e, at: first.at } : e); // a replacement does not restart the 24 hours
    this.nonces.set(e.nonce, e.payoutId);
  }

  private spentToday(asset: Asset, now: number) {
    let sum = 0n;
    for (const e of this.payouts.values()) if (e.asset === asset && e.at > now - DAY) sum += BigInt(e.amount);
    return sum;
  }

  /** Checks a request and records it. Synchronous, so two requests can never both pass on the same allowance. */
  authorise(r: SignRequest, now = Date.now()) {
    const amount = BigInt(r.amount);
    const gasCost = BigInt(r.gas) * BigInt(r.maxFeePerGas);
    if (gasCost > this.limits.maxGasCost) throw new Refused('the network fee is above the limit');
    if (BigInt(r.maxPriorityFeePerGas) > BigInt(r.maxFeePerGas)) throw new Refused('the tip is above the maximum fee');

    const prior = this.payouts.get(r.payoutId);
    if (prior) {
      // Same payout again: a retry or a fee bump. Anything else about it must be unchanged.
      if (prior.nonce !== r.nonce || prior.asset !== r.asset || prior.to !== r.to || prior.amount !== r.amount) {
        throw new Refused('this payout was already signed with other details');
      }
    } else {
      if (this.nonces.has(r.nonce)) throw new Refused('this nonce belongs to another payout');
      if (amount <= 0n) throw new Refused('the amount must be above zero');
      if (amount > this.limits.perTx[r.asset]) throw new Refused(`the amount is above the ${r.asset} limit per payout`);
      if (this.spentToday(r.asset, now) + amount > this.limits.perDay[r.asset]) throw new Refused(`this would pass the ${r.asset} limit for 24 hours`);
      const to = r.to.toLowerCase();
      if (/^0x0{40}$/.test(to) || to === USDC.toLowerCase() || to === this.own.toLowerCase()) throw new Refused('that destination is not allowed');
    }
    if (prior && prior.maxFeePerGas === r.maxFeePerGas) return;
    const entry: Entry = { payoutId: r.payoutId, nonce: r.nonce, asset: r.asset, to: r.to, amount: r.amount, maxFeePerGas: r.maxFeePerGas, at: now };
    // On disk before the signature exists.
    appendFileSync(this.file, JSON.stringify(entry) + '\n', { mode: 0o600 });
    const fd = openSync(this.file, 'r');
    try { fsyncSync(fd); } finally { closeSync(fd); }
    this.index(entry);
  }
}
