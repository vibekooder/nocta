import { Inject, Injectable } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { isEvmAddress, toChecksumAddress } from '../chain/evm.js';
import { SEPOLIA_CHAIN_ID } from '../chain/evm-rpc.js';
import { ENV, type Env } from '../config/env.js';

export interface SignRequest { payoutId: string; nonce: number; asset: string; to: string; amount: string; gas: string; maxFeePerGas: string; maxPriorityFeePerGas: string }

/** The signer looked at the request and will not sign it. Nothing was signed. */
export class SignerRefused extends Error {}

/**
 * Talks to apps/signer, the only process that holds the hot wallet key. This server asks for a
 * signature; the signer decides with its own limits and its own record of what it already signed.
 */
@Injectable()
export class SignerClient {
  private cached?: string;
  constructor(@Inject(ENV) private readonly env: Env) {}

  get enabled() { return Boolean(this.env.SIGNER_URL && this.env.SIGNER_SECRET); }

  private async request<T>(method: 'GET' | 'POST', path: string, body = ''): Promise<T> {
    if (!this.enabled) throw new Error('The signer is not configured');
    const ts = String(Date.now());
    const mac = createHmac('sha256', this.env.SIGNER_SECRET!).update(`${ts}.${method}.${path}.${body}`).digest('hex');
    const res = await fetch(new URL(path, this.env.SIGNER_URL), {
      method, headers: { 'content-type': 'application/json', 'x-signer-timestamp': ts, 'x-signer-mac': mac },
      ...(method === 'POST' ? { body } : {}), signal: AbortSignal.timeout(10_000),
    });
    const json = (await res.json().catch(() => ({}))) as T & { code?: string; message?: string };
    if (res.status === 422 && json.code === 'refused') throw new SignerRefused(json.message ?? 'refused');
    if (!res.ok) throw new Error(`signer answered HTTP ${res.status}`);
    return json;
  }

  /** The hot wallet's address. */
  async address(): Promise<string> {
    if (this.cached) return this.cached;
    const r = await this.request<{ address: string; chainId: number }>('GET', '/address');
    if (BigInt(r.chainId) !== SEPOLIA_CHAIN_ID || !isEvmAddress(r.address)) throw new Error('The signer is not a Sepolia signer');
    return (this.cached = toChecksumAddress(r.address));
  }

  async sign(r: SignRequest): Promise<string> {
    const { rawTx } = await this.request<{ rawTx: string }>('POST', '/sign', JSON.stringify(r));
    if (!/^0x02[0-9a-f]+$/.test(rawTx)) throw new Error('The signer returned something that is not a transaction');
    return rawTx;
  }
}
