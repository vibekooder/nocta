import { Inject, Injectable } from '@nestjs/common';
import { assertSepolia, canonicalReceipt, EVM_RPC, SEPOLIA, transferred, type EvmRpc, type RpcTx } from '../chain/evm-rpc.js';
import { ENV, type Env } from '../config/env.js';
import { DbService } from '../db/db.service.js';
import { PaymentControlService } from './payment-control.service.js';

export interface ChainIssue { check: string; detail: Record<string, unknown> }
const RECENT = 200;

/**
 * Compares the books with the chain itself: were the deposits we credited and the withdrawals we
 * closed really mined, with the same amounts, and did anything leave the hot wallet that we did not
 * record? A mismatch pauses withdrawals until staff has looked.
 */
@Injectable()
export class ChainAuditService {
  constructor(private readonly db: DbService, private readonly control: PaymentControlService, @Inject(ENV) private readonly env: Env, @Inject(EVM_RPC) private readonly rpc: EvmRpc) {}

  async run(): Promise<ChainIssue[]> {
    if (!this.env.SEPOLIA_XPUB) return []; // the network is switched off
    const deposits = await this.db.query<{ id: string; tx_hash: string; amount: string; address: string; token_address: string | null }>(
      `SELECT d.id, d.tx_hash, d.amount::text, a.address, cn.token_address FROM chain_deposit d JOIN deposit_address a ON a.id = d.deposit_address_id
         JOIN currency_network cn ON cn.currency_code = d.currency_code AND cn.network_code = d.network_code
        WHERE d.network_code = $1 AND d.status IN ('credited', 'held') ORDER BY d.detected_at DESC LIMIT ${RECENT}`, [SEPOLIA]);
    const payouts = await this.db.query<{ id: string; tx_hash: string; amount: string; to_address: string; token_address: string | null }>(
      `SELECT p.id, p.tx_hash, w.amount::text, w.to_address, cn.token_address FROM chain_payout p JOIN withdrawal_request w ON w.id = p.withdrawal_id
         JOIN currency_network cn ON cn.currency_code = w.currency_code AND cn.network_code = w.network_code
        WHERE p.network_code = $1 AND p.status = 'confirmed' ORDER BY p.nonce DESC LIMIT ${RECENT}`, [SEPOLIA]);
    const wallets = await this.db.query<{ from_address: string; last: string }>(
      'SELECT from_address, max(nonce)::text AS last FROM chain_payout WHERE network_code = $1 GROUP BY from_address', [SEPOLIA]);
    if (!deposits.length && !payouts.length && !wallets.length) return [];

    const issues: ChainIssue[] = [];
    try {
      await assertSepolia(this.rpc);
      const moved = async (hash: string, to: string, amount: bigint, token: string | null) => {
        const receipt = await canonicalReceipt(this.rpc, hash);
        if (!receipt || receipt.status !== '0x1') return false;
        if (token) return transferred(receipt, token, to, amount);
        const tx = await this.rpc.call<RpcTx | null>('eth_getTransactionByHash', [hash]);
        return tx?.to?.toLowerCase() === to.toLowerCase() && BigInt(tx.value) === amount;
      };
      for (const d of deposits) {
        if (!(await moved(d.tx_hash, d.address, BigInt(d.amount), d.token_address))) issues.push({ check: 'deposit_on_chain', detail: { depositId: d.id, txHash: d.tx_hash } });
      }
      for (const p of payouts) {
        if (!(await moved(p.tx_hash, p.to_address, BigInt(p.amount), p.token_address))) issues.push({ check: 'withdrawal_on_chain', detail: { payoutId: p.id, txHash: p.tx_hash } });
      }
      for (const w of wallets) {
        const used = Number(BigInt(await this.rpc.call<string>('eth_getTransactionCount', [w.from_address, 'latest'])));
        if (used > Number(w.last) + 1) issues.push({ check: 'unknown_wallet_use', detail: { wallet: w.from_address, usedNonces: used, recorded: Number(w.last) + 1 } });
      }
    } catch (e) {
      // Not being able to look is reported, but is no reason to stop paying.
      return [...issues, { check: 'chain_unreachable', detail: { error: String(e).slice(0, 200) } }];
    }
    if (issues.length) await this.control.trip(SEPOLIA, `The books and the chain differ: ${[...new Set(issues.map((i) => i.check))].join(', ')}`);
    return issues;
  }
}
