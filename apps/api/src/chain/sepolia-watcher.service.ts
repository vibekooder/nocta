import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { HDKey } from '@scure/bip32';
import { MailerService } from '../auth/mailer.service.js';
import { ENV, type Env } from '../config/env.js';
import { DbService, type Queryable } from '../db/db.service.js';
import { LedgerService } from '../ledger/ledger.service.js';
import { RedisService } from '../redis/redis.service.js';
import { deriveEvmAddress, parseXpub } from './evm.js';

export const NETWORK = 'ethereum-sepolia';
export const SEPOLIA_CHAIN_ID = 11155111n;
/** Blocks scanned per poll at most, so one poll stays short after downtime. */
const MAX_BLOCKS_PER_POLL = 25;

interface RpcTx { hash: string; to: string | null; value: string; input?: string }
interface RpcBlock { number: string; hash: string; transactions: RpcTx[] }
interface RpcReceipt { status: string; blockHash: string; blockNumber: string }

/** JSON-RPC transport. Tests swap in a fake chain. */
export interface EvmRpc {
  call<T>(method: string, params: unknown[]): Promise<T>;
}
export const EVM_RPC = Symbol('EVM_RPC');

export class HttpEvmRpc implements EvmRpc {
  private id = 0;
  constructor(private readonly url: string) {}
  async call<T>(method: string, params: unknown[]): Promise<T> {
    const res = await fetch(this.url, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++this.id, method, params }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`${method}: HTTP ${res.status}`);
    const body = (await res.json()) as { result?: T; error?: { message: string } };
    if (body.error) throw new Error(`${method}: ${body.error.message}`);
    return body.result as T;
  }
}

/**
 * Watch-only deposits on Ethereum Sepolia. Scans new blocks for plain ETH transfers to our
 * deposit addresses, records them with their block, and credits each once it has the network's
 * confirmations and its receipt still succeeds in the same block (a reorg drops it instead).
 * The server holds only an xpub, so it cannot send anything: Sepolia withdrawals stay off.
 */
@Injectable()
export class SepoliaWatcherService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('SepoliaWatcher');
  private readonly xpub: HDKey | null;
  private timer?: NodeJS.Timeout;
  private running = false;
  private chainChecked = false;
  lastError: string | null = null;

  constructor(
    private readonly db: DbService,
    private readonly ledger: LedgerService,
    private readonly mailer: MailerService,
    private readonly redis: RedisService,
    @Inject(ENV) private readonly env: Env,
    @Inject(EVM_RPC) private readonly rpc: EvmRpc,
  ) {
    this.xpub = env.SEPOLIA_XPUB ? parseXpub(env.SEPOLIA_XPUB) : null; // throws on an xprv
  }

  get enabled() {
    return this.xpub !== null;
  }

  async onModuleInit() {
    // The route is on exactly when an xpub is configured, so the wallet only offers what works.
    await this.db.query(
      `UPDATE currency_network SET enabled = $1, withdrawals_enabled = false WHERE currency_code = 'ETH' AND network_code = $2`,
      [this.enabled, NETWORK],
    );
    if (this.enabled && this.env.SEPOLIA_POLL_MS > 0) {
      this.timer = setInterval(() => void this.poll().catch((e) => { this.lastError = String(e); this.log.warn(String(e)); }), this.env.SEPOLIA_POLL_MS);
    }
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Next unused address. Each user gets one per currency/network; the index is never reused. */
  async allocateAddress(c: Queryable) {
    if (!this.xpub) throw new Error('Sepolia deposits are not configured');
    const { rows } = await c.query<{ i: string }>(`SELECT nextval('deposit_derivation_seq')::text AS i`);
    const index = Number(rows[0]!.i);
    return { index, address: deriveEvmAddress(this.xpub, index) };
  }

  /** One watcher pass: scan new blocks, then confirm or drop open deposits. */
  async poll() {
    if (!this.enabled || this.running) return { scanned: 0, detected: 0, credited: 0, dropped: 0 };
    // Several API processes may run; only one scans at a time.
    const lock = await this.redis.client.set('sepolia:lock', '1', 'PX', 60_000, 'NX');
    if (lock !== 'OK') return { scanned: 0, detected: 0, credited: 0, dropped: 0 };
    this.running = true;
    try {
      if (!this.chainChecked) {
        const id = BigInt(await this.rpc.call<string>('eth_chainId', []));
        if (id !== SEPOLIA_CHAIN_ID) throw new Error(`RPC answered chain id ${id}, expected Sepolia (${SEPOLIA_CHAIN_ID}). Refusing to watch.`);
        this.chainChecked = true;
      }
      const head = Number(BigInt(await this.rpc.call<string>('eth_blockNumber', [])));
      const { scanned, detected } = await this.scan(head);
      const { credited, dropped } = await this.confirm(head);
      this.lastError = null;
      return { scanned, detected, credited, dropped };
    } finally {
      this.running = false;
      await this.redis.client.del('sepolia:lock');
    }
  }

  private async scan(head: number) {
    const cursor = await this.db.one<{ last_block: string; last_hash: string }>(
      'SELECT last_block::text, last_hash FROM chain_cursor WHERE network_code = $1', [NETWORK]);
    // First start: begin at the current head. Deposits sent before the watcher existed are out of scope.
    let from = cursor ? Number(cursor.last_block) + 1 : head;
    if (cursor && from <= head) {
      // If the block we stopped at was replaced by a reorg, step back and rescan it.
      const b = await this.rpc.call<RpcBlock | null>('eth_getBlockByNumber', [`0x${Number(cursor.last_block).toString(16)}`, false]);
      if (b && b.hash !== cursor.last_hash) from = Math.max(0, Number(cursor.last_block) - 12);
    }
    const to = Math.min(head, from + MAX_BLOCKS_PER_POLL - 1);
    if (from > to) return { scanned: 0, detected: 0 };

    const route = await this.db.one<{ min_deposit: string; confirmations: number }>(
      `SELECT cn.min_deposit::text, n.confirmations FROM currency_network cn JOIN network n ON n.code = cn.network_code
        WHERE cn.currency_code = 'ETH' AND cn.network_code = $1`, [NETWORK]);
    const addresses = new Map((await this.db.query<{ id: string; user_id: string; address: string }>(
      'SELECT id, user_id, address FROM deposit_address WHERE network_code = $1', [NETWORK],
    )).map((a) => [a.address.toLowerCase(), a]));

    let detected = 0, last: RpcBlock | null = null;
    for (let n = from; n <= to; n++) {
      const block = await this.rpc.call<RpcBlock | null>('eth_getBlockByNumber', [`0x${n.toString(16)}`, true]);
      if (!block) break; // node not caught up yet; try again next poll
      for (const tx of block.transactions) {
        const hit = tx.to ? addresses.get(tx.to.toLowerCase()) : undefined;
        const value = BigInt(tx.value);
        if (!hit || value <= 0n) continue;
        const status = value < BigInt(route!.min_deposit) ? 'below_minimum' : 'detected';
        const rows = await this.db.query(
          `INSERT INTO chain_deposit (deposit_address_id, user_id, currency_code, network_code, tx_hash, output_index, amount,
                                      required_confirmations, status, block_number, block_hash)
           VALUES ($1, $2, 'ETH', $3, $4, 0, $5, $6, $7, $8, $9)
           ON CONFLICT (network_code, tx_hash, output_index) DO UPDATE
             SET block_number = EXCLUDED.block_number, block_hash = EXCLUDED.block_hash, status = 'detected', confirmations = 0
             WHERE chain_deposit.status IN ('detected', 'confirming', 'dropped') AND chain_deposit.block_hash <> EXCLUDED.block_hash
           RETURNING id`,
          [hit.id, hit.user_id, NETWORK, tx.hash.toLowerCase(), value.toString(), route!.confirmations, status, n, block.hash],
        );
        if (rows.length) detected++;
      }
      last = block;
    }
    if (last) {
      await this.db.query(
        `INSERT INTO chain_cursor (network_code, last_block, last_hash) VALUES ($1, $2, $3)
         ON CONFLICT (network_code) DO UPDATE SET last_block = EXCLUDED.last_block, last_hash = EXCLUDED.last_hash, updated_at = now()`,
        [NETWORK, Number(BigInt(last.number)), last.hash]);
    }
    return { scanned: last ? Number(BigInt(last.number)) - from + 1 : 0, detected };
  }

  private async confirm(head: number) {
    const open = await this.db.query<{ id: string; tx_hash: string; block_number: string; block_hash: string; required_confirmations: number }>(
      `SELECT id, tx_hash, block_number::text, block_hash, required_confirmations FROM chain_deposit
        WHERE network_code = $1 AND status IN ('detected', 'confirming') ORDER BY block_number`, [NETWORK]);
    let credited = 0, dropped = 0;
    for (const d of open) {
      const confs = Math.max(0, head - Number(d.block_number) + 1);
      if (confs < d.required_confirmations) {
        await this.db.query(
          `UPDATE chain_deposit SET confirmations = $2, status = 'confirming' WHERE id = $1 AND status IN ('detected', 'confirming')`, [d.id, confs]);
        continue;
      }
      const receipt = await this.rpc.call<RpcReceipt | null>('eth_getTransactionReceipt', [d.tx_hash]);
      if (!receipt || receipt.status !== '0x1' || receipt.blockHash.toLowerCase() !== d.block_hash.toLowerCase()) {
        // Failed, or no longer in the block we saw. A re-mined copy is picked up again by scan().
        await this.db.query(`UPDATE chain_deposit SET status = 'dropped', confirmations = 0 WHERE id = $1 AND status <> 'credited'`, [d.id]);
        dropped++;
        continue;
      }
      if (await this.credit(d.id, confs)) credited++;
    }
    return { credited, dropped };
  }

  private async credit(depositId: string, confirmations: number) {
    const done = await this.db.tx(async (c) => {
      const { rows } = await c.query<{ user_id: string; currency_code: string; amount: string; status: string; display_code: string; decimals: number; email: string }>(
        `SELECT d.user_id, d.currency_code, d.amount::text, d.status, c.display_code, c.decimals, u.email
           FROM chain_deposit d JOIN currency c ON c.code = d.currency_code JOIN app_user u ON u.id = d.user_id
          WHERE d.id = $1 FOR UPDATE OF d`, [depositId]);
      const d = rows[0];
      if (!d || d.status === 'credited' || d.status === 'below_minimum') return null;
      const available = await this.ledger.userAccount(c, d.user_id, 'user_available', d.currency_code);
      const clearing = await this.ledger.houseAccount(c, 'chain_clearing', d.currency_code);
      const amount = BigInt(d.amount);
      const tx = await this.ledger.post(c, {
        kind: 'deposit', legs: [{ accountId: clearing, amount: -amount }, { accountId: available, amount }],
        referenceType: 'chain_deposit', referenceId: depositId, memo: 'Sepolia testnet deposit',
      });
      await c.query(
        `UPDATE chain_deposit SET status = 'credited', confirmations = $3, ledger_transaction_id = $2, credited_at = now() WHERE id = $1`,
        [depositId, tx, confirmations]);
      return d;
    });
    if (done) {
      const { fromMinor } = await import('@nocta/contracts');
      await this.mailer.send({
        userId: done.user_id, to: done.email, template: 'deposit_credited',
        subject: `Deposit of ${fromMinor(done.amount, done.decimals)} Sepolia ${done.display_code} credited`,
        body: `Your Sepolia testnet deposit of ${fromMinor(done.amount, done.decimals)} ${done.display_code} is confirmed and available. Testnet coins have no real value.`,
        actionPath: '/wallet',
      });
    }
    return Boolean(done);
  }

  async status() {
    const cursor = await this.db.one<{ last_block: string; updated_at: Date }>(
      'SELECT last_block::text, updated_at FROM chain_cursor WHERE network_code = $1', [NETWORK]);
    return { network: NETWORK, enabled: this.enabled, lastBlock: cursor?.last_block ?? null, lastScanAt: cursor?.updated_at ?? null, lastError: this.lastError };
  }
}
