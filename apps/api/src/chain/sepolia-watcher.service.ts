import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { HDKey } from '@scure/bip32';
import { ENV, type Env } from '../config/env.js';
import { DbService, type Queryable } from '../db/db.service.js';
import { RedisService } from '../redis/redis.service.js';
import { DepositService } from '../payments/deposit.service.js';
import { deriveEvmAddress, parseXpub } from './evm.js';
import { assertSepolia, EVM_RPC, hex, SEPOLIA as NETWORK, topicAddress, TRANSFER_TOPIC, type EvmRpc, type RpcBlock, type RpcLog, type RpcReceipt } from './evm-rpc.js';

/** Blocks scanned per poll at most, so one poll stays short after downtime. */
const MAX_BLOCKS_PER_POLL = 25;
/** A public node is often a block behind for one poll. The next poll repeats the work, so only a run of failures is reported. */
const FAILURES_BEFORE_WARNING = 4;

/**
 * Deposits on Ethereum Sepolia. Scans new blocks for plain ETH and USDC transfers to our deposit
 * addresses, records them with their block, and settles each once it has the network's
 * confirmations and its receipt still succeeds in the same block (a reorg drops it instead).
 * This server holds only an xpub: it can see deposits, never move them.
 */
@Injectable()
export class SepoliaWatcherService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('SepoliaWatcher');
  private readonly xpub: HDKey | null;
  private timer?: NodeJS.Timeout;
  private running = false;
  private chainChecked = false;
  private failures = 0;
  lastError: string | null = null;

  constructor(
    private readonly db: DbService,
    private readonly deposits: DepositService,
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
      `UPDATE currency_network SET enabled = $1, withdrawals_enabled = $3 WHERE currency_code IN ('ETH', 'USDC') AND network_code = $2`,
      [this.enabled, NETWORK, this.enabled && Boolean(this.env.SIGNER_URL)],
    );
    if (this.enabled && this.env.SEPOLIA_POLL_MS > 0) {
      this.timer = setInterval(() => void this.poll().catch((e) => this.failed(e)), this.env.SEPOLIA_POLL_MS);
    }
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Records a failed poll. Warns once per run of failures, so an outage is one line in the log. */
  failed(e: unknown) {
    if (++this.failures < FAILURES_BEFORE_WARNING) return;
    this.lastError = String(e);
    if (this.failures === FAILURES_BEFORE_WARNING) this.log.warn(`${this.failures} polls in a row failed: ${String(e)}`);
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
    if (!this.enabled || this.running) return { scanned: 0, detected: 0, credited: 0, held: 0, dropped: 0 };
    // Several API processes may run; only one scans at a time.
    const lock = await this.redis.client.set('sepolia:lock', '1', 'PX', 60_000, 'NX');
    if (lock !== 'OK') return { scanned: 0, detected: 0, credited: 0, held: 0, dropped: 0 };
    this.running = true;
    try {
      if (!this.chainChecked) {
        await assertSepolia(this.rpc);
        this.chainChecked = true;
      }
      const head = Number(BigInt(await this.rpc.call<string>('eth_blockNumber', [])));
      const { scanned, detected } = await this.scan(head);
      const { credited, held, dropped } = await this.confirm(head);
      this.lastError = null;
      this.failures = 0;
      return { scanned, detected, credited, held, dropped };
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
      const b = await this.rpc.call<RpcBlock | null>('eth_getBlockByNumber', [hex(Number(cursor.last_block)), false]);
      if (b && b.hash !== cursor.last_hash) from = Math.max(0, Number(cursor.last_block) - 12);
    }
    const to = Math.min(head, from + MAX_BLOCKS_PER_POLL - 1);
    if (from > to) return { scanned: 0, detected: 0 };

    const routes = new Map((await this.db.query<{ currency_code: string; min_deposit: string; confirmations: number; token_address: string | null }>(
      `SELECT cn.currency_code, cn.min_deposit::text, n.confirmations, cn.token_address FROM currency_network cn JOIN network n ON n.code = cn.network_code
        WHERE cn.network_code = $1 AND cn.enabled`, [NETWORK])).map((r) => [r.currency_code, r]));
    // A player has one address per coin, but coins sent to the "wrong" one of their addresses are still theirs.
    const addresses = new Map((await this.db.query<{ id: string; user_id: string; address: string }>(
      'SELECT id, user_id, address FROM deposit_address WHERE network_code = $1', [NETWORK],
    )).map((a) => [a.address.toLowerCase(), a]));

    let detected = 0, last: RpcBlock | null = null;
    const record = async (currency: string, to: string, tx: string, output: number, value: bigint, block: number, blockHash: string) => {
      const hit = addresses.get(to.toLowerCase()), route = routes.get(currency);
      if (!hit || !route || value <= 0n) return;
      const rows = await this.db.query(
        `INSERT INTO chain_deposit (deposit_address_id, user_id, currency_code, network_code, tx_hash, output_index, amount,
                                    required_confirmations, status, block_number, block_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (network_code, tx_hash, output_index) DO UPDATE
           SET block_number = EXCLUDED.block_number, block_hash = EXCLUDED.block_hash, status = 'detected', confirmations = 0
           WHERE chain_deposit.status IN ('detected', 'confirming', 'dropped') AND chain_deposit.block_hash <> EXCLUDED.block_hash
         RETURNING id`,
        [hit.id, hit.user_id, currency, NETWORK, tx.toLowerCase(), output, value.toString(), route.confirmations,
          value < BigInt(route.min_deposit) ? 'below_minimum' : 'detected', block, blockHash]);
      if (rows.length) detected++;
    };

    const hashes = new Map<number, string>();
    for (let n = from; n <= to; n++) {
      const block = await this.rpc.call<RpcBlock | null>('eth_getBlockByNumber', [hex(n), true]);
      if (!block) break; // node not caught up yet; try again next poll
      hashes.set(n, block.hash);
      for (const tx of block.transactions) if (tx.to) await record('ETH', tx.to, tx.hash, 0, BigInt(tx.value), n, block.hash);
      last = block;
    }
    const usdc = routes.get('USDC')?.token_address;
    if (last && usdc) {
      const logs = await this.rpc.call<RpcLog[]>('eth_getLogs', [{ address: usdc, topics: [TRANSFER_TOPIC], fromBlock: hex(from), toBlock: last.number }]);
      for (const l of logs) {
        if (l.removed || l.topics.length !== 3) continue;
        const n = Number(BigInt(l.blockNumber));
        // The chain moved between the two reads. Leave the cursor where it is and scan again.
        if (hashes.get(n)?.toLowerCase() !== l.blockHash.toLowerCase()) throw new Error('The chain changed during the scan; trying again');
        // Output 0 is the ETH value of the same transaction, so logs start at 1.
        await record('USDC', topicAddress(l.topics[2]!), l.transactionHash, Number(BigInt(l.logIndex)) + 1, BigInt(l.data), n, l.blockHash);
      }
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
    let credited = 0, held = 0, dropped = 0;
    for (const d of open) {
      const confs = Math.max(0, head - Number(d.block_number) + 1);
      if (confs < d.required_confirmations) {
        await this.db.query(
          `UPDATE chain_deposit SET confirmations = $2, status = 'confirming' WHERE id = $1 AND status IN ('detected', 'confirming')`, [d.id, confs]);
        continue;
      }
      const receipt = await this.rpc.call<RpcReceipt | null>('eth_getTransactionReceipt', [d.tx_hash]);
      const block = await this.rpc.call<RpcBlock | null>('eth_getBlockByNumber', [hex(Number(d.block_number)), false]);
      if (!block) continue; // the node is behind; ask again next poll
      const moved = block.hash.toLowerCase() !== d.block_hash.toLowerCase();
      // Same block but no receipt: the node has not caught up. Dropping here would lose a real deposit.
      if (!moved && (!receipt || receipt.blockHash.toLowerCase() !== d.block_hash.toLowerCase())) continue;
      if (moved || receipt!.status !== '0x1') {
        // Failed, or no longer in the block we saw. A re-mined copy is picked up again by scan().
        await this.db.query(`UPDATE chain_deposit SET status = 'dropped', confirmations = 0 WHERE id = $1 AND status IN ('detected', 'confirming')`, [d.id]);
        dropped++;
        continue;
      }
      const outcome = await this.deposits.settle(d.id, confs);
      if (outcome === 'credited') credited++;
      if (outcome === 'held') held++;
    }
    return { credited, held, dropped };
  }

  async status() {
    const cursor = await this.db.one<{ last_block: string; updated_at: Date }>(
      'SELECT last_block::text, updated_at FROM chain_cursor WHERE network_code = $1', [NETWORK]);
    return { network: NETWORK, enabled: this.enabled, lastBlock: cursor?.last_block ?? null, lastScanAt: cursor?.updated_at ?? null, lastError: this.lastError };
  }
}
