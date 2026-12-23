import { fromMinor } from '@nocta/contracts';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type pg from 'pg';
import { MailerService } from '../auth/mailer.service.js';
import { addressWord, assertSepolia, canonicalReceipt, EVM_RPC, hex, RpcError, SEPOLIA, transferred, type EvmRpc, type RpcBlock, type RpcReceipt } from '../chain/evm-rpc.js';
import { ENV, type Env } from '../config/env.js';
import { DbService } from '../db/db.service.js';
import { LedgerService } from '../ledger/ledger.service.js';
import { PaymentControlService } from './payment-control.service.js';
import { SignerClient, SignerRefused } from './signer.client.js';

const GWEI = 10n ** 9n;
/** New sends wait while the network is dearer than this. */
const MAX_FEE_PER_GAS = 200n * GWEI;
const MIN_TIP = GWEI / 10n;
const MAX_GAS = 150_000n;
/** New payouts started per pass. */
const BATCH = 5;
/** A payout not mined after this long is sent again with a higher fee. */
const REPLACE_AFTER_MIN = 10;
/** Any number; it only has to be the same in every API process. */
const LOCK = 7272751;

interface Open {
  id: string; withdrawal_id: string; from_address: string; nonce: string; gas_limit: string; max_fee_per_gas: string; max_priority_fee_per_gas: string; status: string; user_id: string; currency_code: string; amount: string; fee: string;
  to_address: string; required_confirmations: number; token_address: string | null;
}
interface PayoutTx { tx_hash: string; raw_tx: string; max_fee_per_gas: string; max_priority_fee_per_gas: string; stale: boolean }

/**
 * Sends approved withdrawals on Sepolia and follows each one until it is final.
 *
 *   approved -> sending    a payout row with its wallet nonce is stored; cancelling is no longer possible
 *            -> broadcast  the signed transaction was stored first, then handed to the network
 *            -> completed  mined with enough confirmations; locked funds leave the ledger
 *            -> failed     mined but rejected by the chain; locked funds go back to the player
 *
 * It can stop between any two steps and carry on, because every step is stored before the next one
 * starts. When the outcome is not known the money stays locked: nothing here ever guesses.
 */
@Injectable()
export class PayoutService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Payouts');
  private timer?: NodeJS.Timeout;
  private busy = false;
  private chainChecked = false;
  lastError: string | null = null;
  /** Why approved withdrawals are waiting, for the console. */
  waiting: string | null = null;

  constructor(
    private readonly db: DbService, private readonly ledger: LedgerService, private readonly mailer: MailerService,
    private readonly signer: SignerClient, private readonly control: PaymentControlService,
    @Inject(ENV) private readonly env: Env, @Inject(EVM_RPC) private readonly rpc: EvmRpc,
  ) {}

  get enabled() { return this.signer.enabled; }

  onModuleInit() {
    if (this.enabled && this.env.PAYOUT_TICK_MS > 0) {
      this.timer = setInterval(() => void this.tick().catch((e: unknown) => { this.lastError = String(e); this.log.warn(String(e)); }), this.env.PAYOUT_TICK_MS);
    }
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  /** One pass: follow what is under way, then start new payouts. Only one API process runs it at a time. */
  async tick() {
    const idle = { started: 0, completed: 0, failed: 0 };
    if (!this.enabled || this.busy) return idle;
    this.busy = true;
    const lock = await this.db.pool.connect().catch((e: unknown) => { this.busy = false; throw e; });
    let locked = false;
    try {
      locked = (await lock.query<{ ok: boolean }>('SELECT pg_try_advisory_lock($1) AS ok', [LOCK])).rows[0]!.ok;
      if (!locked) return idle;
      if (!this.chainChecked) { await assertSepolia(this.rpc); this.chainChecked = true; }
      const result = await this.follow();
      const started = await this.start();
      this.lastError = null;
      return { started, ...result };
    } finally {
      if (locked) await lock.query('SELECT pg_advisory_unlock($1)', [LOCK]).catch(() => undefined);
      lock.release();
      this.busy = false;
    }
  }

  // ------------------------------------------------------------------ under way
  private open() {
    return this.db.query<Open>(
      `SELECT p.id, p.withdrawal_id, p.from_address, p.nonce::text, p.gas_limit::text, p.max_fee_per_gas::text, p.max_priority_fee_per_gas::text, p.status, w.user_id, w.currency_code, w.amount::text, w.fee::text,
              w.to_address, w.required_confirmations, cn.token_address
         FROM chain_payout p JOIN withdrawal_request w ON w.id = p.withdrawal_id
         JOIN currency_network cn ON cn.currency_code = w.currency_code AND cn.network_code = w.network_code
        WHERE p.network_code = $1 AND p.status IN ('created', 'signed', 'submitted') ORDER BY p.nonce`, [SEPOLIA]);
  }

  private async follow() {
    let completed = 0, failed = 0;
    for (const p of await this.open()) {
      try {
        if (p.status === 'created' && !(await this.sign(p))) continue;
        const outcome = await this.check(p);
        if (outcome === 'completed') completed++;
        if (outcome === 'failed') failed++;
      } catch (e) {
        // One payout in trouble must not stop the others.
        await this.note(p.id, e);
      }
    }
    return { completed, failed };
  }

  private async note(id: string, e: unknown) {
    const text = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    this.log.warn(`payout ${id}: ${text}`);
    await this.db.query('UPDATE chain_payout SET last_error = $2, updated_at = now() WHERE id = $1', [id, text]);
  }

  private async fees() {
    const [block, tip] = await Promise.all([
      this.rpc.call<RpcBlock>('eth_getBlockByNumber', ['latest', false]),
      this.rpc.call<string>('eth_maxPriorityFeePerGas', []).then(BigInt),
    ]);
    const priority = tip > MIN_TIP ? tip : MIN_TIP;
    return { priority, max: 2n * BigInt(block.baseFeePerGas ?? '0x0') + priority };
  }

  /** Asks for a signature and stores it. Returns false when the signer refused and the withdrawal went back to review. */
  private async sign(p: Open, fee?: { max: bigint; priority: bigint }): Promise<boolean> {
    const f = fee ?? { max: BigInt(p.max_fee_per_gas), priority: BigInt(p.max_priority_fee_per_gas) };
    let raw: string;
    try {
      raw = await this.signer.sign({
        payoutId: p.withdrawal_id, nonce: Number(p.nonce), asset: p.currency_code, to: p.to_address, amount: p.amount,
        gas: p.gas_limit, maxFeePerGas: f.max.toString(), maxPriorityFeePerGas: f.priority.toString(),
      });
    } catch (e) {
      // A refusal means nothing was signed. The nonce can be freed only if no later payout uses a higher one.
      if (!(e instanceof SignerRefused) || p.status !== 'created') throw e;
      const undone = await this.db.tx(async (c) => {
        const later = await c.query('SELECT 1 FROM chain_payout WHERE network_code = $1 AND from_address = $2 AND nonce > $3', [SEPOLIA, p.from_address, p.nonce]);
        if (later.rowCount) return false;
        await c.query("DELETE FROM chain_payout WHERE id = $1 AND status = 'created'", [p.id]);
        await this.toReview(c, p.withdrawal_id, 'signer_refused', `Signer refused: ${e.message}`);
        return true;
      });
      if (!undone) throw e;
      return false;
    }
    const hash = `0x${bytesToHex(keccak_256(hexToBytes(raw.slice(2))))}`;
    await this.db.tx(async (c) => {
      await c.query(
        `INSERT INTO chain_payout_tx (tx_hash, payout_id, raw_tx, max_fee_per_gas, max_priority_fee_per_gas) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
        [hash, p.id, raw, f.max.toString(), f.priority.toString()]);
      await c.query("UPDATE chain_payout SET status = 'signed', last_error = NULL, updated_at = now() WHERE id = $1 AND status = 'created'", [p.id]);
    });
    return true;
  }

  private async toReview(c: pg.PoolClient, withdrawalId: string, flag: string, note: string) {
    await c.query(
      `UPDATE withdrawal_request SET status = 'review', risk_flags = CASE WHEN $2 = ANY(risk_flags) THEN risk_flags ELSE array_append(risk_flags, $2) END,
              review_note = $3, updated_at = now() WHERE id = $1 AND status IN ('approved', 'sending')`, [withdrawalId, flag, note.slice(0, 500)]);
  }

  /** Looks for the payout on chain and moves it on. Sends it (again) when the network does not have it. */
  private async check(p: Open): Promise<'completed' | 'failed' | null> {
    const txs = await this.db.query<PayoutTx>(
      `SELECT tx_hash, raw_tx, max_fee_per_gas::text, max_priority_fee_per_gas::text, created_at < now() - make_interval(mins => $2) AS stale
         FROM chain_payout_tx WHERE payout_id = $1 ORDER BY created_at DESC`, [p.id, REPLACE_AFTER_MIN]);
    const head = Number(BigInt(await this.rpc.call<string>('eth_blockNumber', [])));
    for (const t of txs) {
      const receipt = await canonicalReceipt(this.rpc, t.tx_hash);
      if (!receipt) continue;
      const confirmations = Math.max(0, head - Number(BigInt(receipt.blockNumber)) + 1);
      await this.sent(p, t.tx_hash, confirmations);
      if (confirmations < p.required_confirmations) return null;
      const ok = receipt.status === '0x1' && (!p.token_address || transferred(receipt, p.token_address, p.to_address, BigInt(p.amount)));
      if (receipt.status === '0x1' && !ok) {
        await this.control.trip(SEPOLIA, `Payout ${p.id} was mined but did not move the expected amount`);
        throw new Error('mined, but the token transfer is missing; needs a person');
      }
      return (await this.finish(p, t.tx_hash, receipt, confirmations, ok)) ? (ok ? 'completed' : 'failed') : null;
    }

    // Not mined. If the nonce was used up deep in the chain by something else, stop everything: another
    // program holds this key, or its records are lost. The funds stay locked until staff has looked.
    const settledNonce = Number(BigInt(await this.rpc.call<string>('eth_getTransactionCount', [p.from_address, hex(Math.max(0, head - p.required_confirmations))])));
    if (settledNonce > Number(p.nonce)) {
      await this.control.trip(SEPOLIA, `Nonce ${p.nonce} of the hot wallet was used by a transaction Raika did not send`);
      throw new Error('its nonce was used by another transaction; needs a person');
    }

    const newest = txs[0]!;
    if (newest.stale) {
      const now = await this.fees();
      const up = (v: string) => (BigInt(v) * 5n) / 4n + 1n; // nodes ask for at least 10% more
      const max = up(newest.max_fee_per_gas) > now.max ? up(newest.max_fee_per_gas) : now.max;
      const priority = up(newest.max_priority_fee_per_gas) > now.priority ? up(newest.max_priority_fee_per_gas) : now.priority;
      if (max <= MAX_FEE_PER_GAS) {
        await this.sign(p, { max, priority });
        const [bumped] = await this.db.query<PayoutTx>('SELECT tx_hash, raw_tx FROM chain_payout_tx WHERE payout_id = $1 ORDER BY created_at DESC LIMIT 1', [p.id]);
        await this.broadcast(p, bumped!);
        return null;
      }
    }
    if (!(await this.rpc.call('eth_getTransactionByHash', [newest.tx_hash]))) await this.broadcast(p, newest);
    else await this.sent(p, newest.tx_hash, 0);
    return null;
  }

  private async broadcast(p: Open, t: { tx_hash: string; raw_tx: string }) {
    try {
      await this.rpc.call<string>('eth_sendRawTransaction', [t.raw_tx]);
    } catch (e) {
      // "already known" is success; for the rest the next pass finds the receipt or sends it again.
      if (!(e instanceof RpcError) || !/already known|known transaction|already imported/i.test(e.message)) throw e;
    }
    await this.sent(p, t.tx_hash, 0);
  }

  private async sent(p: Open, hash: string, confirmations: number) {
    await this.db.tx(async (c) => {
      await c.query("UPDATE chain_payout SET status = 'submitted', last_error = NULL, updated_at = now() WHERE id = $1 AND status IN ('signed', 'submitted')", [p.id]);
      await c.query("UPDATE withdrawal_request SET status = 'broadcast', tx_hash = $2, confirmations = $3, updated_at = now() WHERE id = $1 AND status IN ('sending', 'broadcast')",
        [p.withdrawal_id, hash, confirmations]);
    });
  }

  /** Final result: books the network cost, then either sends the locked funds out of the ledger or returns them. */
  private async finish(p: Open, hash: string, receipt: RpcReceipt, confirmations: number, ok: boolean) {
    const cost = BigInt(receipt.gasUsed) * BigInt(receipt.effectiveGasPrice);
    const done = await this.db.tx(async (c) => {
      const { rows } = await c.query<{ status: string }>('SELECT status FROM withdrawal_request WHERE id = $1 FOR UPDATE', [p.withdrawal_id]);
      if (rows[0]?.status !== 'broadcast') return false;
      const amount = BigInt(p.amount), fee = BigInt(p.fee);
      const locked = await this.ledger.userAccount(c, p.user_id, 'user_locked', p.currency_code);
      const settle = await this.ledger.post(c, ok ? {
        kind: 'withdrawal_complete',
        legs: [{ accountId: locked, amount: -(amount + fee) },
          { accountId: await this.ledger.houseAccount(c, 'chain_clearing', p.currency_code), amount },
          { accountId: await this.ledger.houseAccount(c, 'house_fees', p.currency_code), amount: fee }],
        referenceType: 'withdrawal', referenceId: p.withdrawal_id, memo: 'Withdrawal sent (Ethereum Sepolia)',
      } : {
        kind: 'withdrawal_release',
        legs: [{ accountId: locked, amount: -(amount + fee) }, { accountId: await this.ledger.userAccount(c, p.user_id, 'user_available', p.currency_code), amount: amount + fee }],
        referenceType: 'withdrawal', referenceId: p.withdrawal_id, memo: 'Withdrawal rejected by the network, funds returned',
      });
      // Gas is always paid in ETH, also for a transfer that failed.
      const costTx = cost > 0n ? await this.ledger.post(c, {
        kind: 'network_cost',
        legs: [{ accountId: await this.ledger.houseAccount(c, 'network_costs', 'ETH'), amount: -cost }, { accountId: await this.ledger.houseAccount(c, 'chain_clearing', 'ETH'), amount: cost }],
        referenceType: 'chain_payout', referenceId: p.id, memo: 'Network fee for a withdrawal',
      }) : null;
      await c.query('UPDATE chain_payout SET status = $2, tx_hash = $3, network_cost = $4, cost_transaction_id = $5, last_error = NULL, updated_at = now() WHERE id = $1',
        [p.id, ok ? 'confirmed' : 'failed', hash, cost.toString(), costTx]);
      await c.query('UPDATE withdrawal_request SET status = $2, tx_hash = $3, confirmations = $4, settle_transaction_id = $5, updated_at = now() WHERE id = $1',
        [p.withdrawal_id, ok ? 'completed' : 'failed', hash, confirmations, settle]);
      return true;
    });
    if (done) await this.tell(p, ok);
    return done;
  }

  private async tell(p: Open, ok: boolean) {
    const u = await this.db.one<{ email: string; decimals: number; display_code: string }>(
      'SELECT u.email, c.decimals, c.display_code FROM app_user u, currency c WHERE u.id = $1 AND c.code = $2', [p.user_id, p.currency_code]);
    const text = `${fromMinor(p.amount, u!.decimals)} ${u!.display_code}`;
    await this.mailer.send({
      userId: p.user_id, to: u!.email, template: ok ? 'withdrawal_completed' : 'withdrawal_failed',
      subject: ok ? `Withdrawal of ${text} completed` : `Withdrawal of ${text} did not go through`,
      body: ok ? `Your withdrawal of ${text} to ${p.to_address} is confirmed on Ethereum Sepolia. Testnet coins have no real value.`
        : `The network rejected your withdrawal of ${text} to ${p.to_address}. The full amount and the fee are back in your balance. Check that the address can receive this coin.`,
      actionPath: '/wallet?tab=history',
    });
  }

  // ------------------------------------------------------------------ new payouts
  private async start() {
    this.waiting = null;
    let started = 0;
    while (started < BATCH) {
      // Strictly one after another: a payout without a signature would leave a gap in the nonces.
      if (await this.db.one("SELECT 1 FROM chain_payout WHERE network_code = $1 AND status = 'created'", [SEPOLIA])) break;
      const w = await this.db.one<{ id: string; currency_code: string; amount: string; to_address: string; token_address: string | null; user_status: string }>(
        `SELECT w.id, w.currency_code, w.amount::text, w.to_address, cn.token_address, u.status AS user_status
           FROM withdrawal_request w JOIN app_user u ON u.id = w.user_id
           JOIN currency_network cn ON cn.currency_code = w.currency_code AND cn.network_code = w.network_code
          WHERE w.network_code = $1 AND w.status = 'approved' ORDER BY w.created_at LIMIT 1`, [SEPOLIA]);
      if (!w) break;
      const control = await this.control.get(SEPOLIA);
      if (control.withdrawals_paused) { this.waiting = `Paused: ${control.reason}`; break; }
      if (!['active', 'self_excluded'].includes(w.user_status)) {
        await this.db.tx((c) => this.toReview(c, w.id, 'account_not_active', 'The account was restricted before this withdrawal was sent'));
        continue;
      }
      if (!(await this.prepare(w))) break;
      started++;
    }
    return started;
  }

  /** Checks funds and gas, reserves a nonce, signs and sends. Returns false when payouts have to wait. */
  private async prepare(w: { id: string; currency_code: string; amount: string; to_address: string; token_address: string | null }) {
    const from = await this.signer.address();
    const fees = await this.fees();
    if (fees.max > MAX_FEE_PER_GAS) { this.waiting = 'Network fees are very high right now'; return false; }

    const amount = BigInt(w.amount);
    const call = w.token_address
      ? { from, to: w.token_address, data: `0xa9059cbb${addressWord(w.to_address)}${amount.toString(16).padStart(64, '0')}` }
      : { from, to: w.to_address, value: hex(amount) };

    const [eth, token] = await Promise.all([
      this.rpc.call<string>('eth_getBalance', [from, 'latest']).then(BigInt),
      w.token_address ? this.rpc.call<string>('eth_call', [{ to: w.token_address, data: `0x70a08231${addressWord(from)}` }, 'latest']).then(BigInt) : Promise.resolve(0n),
    ]);
    // What payouts already under way will still take from the wallet.
    const reserved = await this.db.one<{ gas: string; eth: string; same: string }>(
      `SELECT coalesce(sum(p.gas_limit * coalesce((SELECT max(t.max_fee_per_gas) FROM chain_payout_tx t WHERE t.payout_id = p.id), p.max_fee_per_gas)), 0)::text AS gas,
              coalesce(sum(w.amount) FILTER (WHERE w.currency_code = 'ETH'), 0)::text AS eth, coalesce(sum(w.amount) FILTER (WHERE w.currency_code = $2), 0)::text AS same
         FROM chain_payout p JOIN withdrawal_request w ON w.id = p.withdrawal_id WHERE p.network_code = $1 AND p.status IN ('created', 'signed', 'submitted')`, [SEPOLIA, w.currency_code]);
    const ethFree = eth - BigInt(reserved!.gas) - BigInt(reserved!.eth);
    const needEth = (w.token_address ? 0n : amount) + MAX_GAS * fees.max;
    if (ethFree < needEth) { this.waiting = `The hot wallet needs more ETH (${fromMinor(needEth - ethFree, 18, 6)} short)`; return false; }
    if (w.token_address && token - BigInt(reserved!.same) < amount) { this.waiting = `The hot wallet needs more ${w.currency_code}`; return false; }

    let gas: bigint;
    try {
      gas = BigInt(await this.rpc.call<string>('eth_estimateGas', [call]));
    } catch (e) {
      if (!(e instanceof RpcError)) throw e;
      // The wallet has the funds, so the destination itself does not accept this transfer.
      await this.db.tx((c) => this.toReview(c, w.id, 'destination_rejects', `The network would reject this transfer: ${e.message}`));
      return true;
    }
    if (gas > 21_000n) gas = (gas * 5n) / 4n;
    if (gas > MAX_GAS) {
      await this.db.tx((c) => this.toReview(c, w.id, 'destination_costly', `Sending to this address needs ${gas} gas`));
      return true;
    }

    const chainNonce = Number(BigInt(await this.rpc.call<string>('eth_getTransactionCount', [from, 'pending'])));
    const id = await this.db.tx(async (c) => {
      const { rows } = await c.query<{ status: string }>('SELECT status FROM withdrawal_request WHERE id = $1 FOR UPDATE', [w.id]);
      if (rows[0]?.status !== 'approved') return null; // cancelled a moment ago
      const last = (await c.query<{ n: string | null }>('SELECT max(nonce)::text AS n FROM chain_payout WHERE network_code = $1 AND from_address = $2', [SEPOLIA, from])).rows[0]!.n;
      const next = last === null ? chainNonce : Number(last) + 1;
      if (chainNonce > next) throw new Error('nonce_ahead');
      await c.query('INSERT INTO chain_payout (withdrawal_id, network_code, from_address, nonce, gas_limit, max_fee_per_gas, max_priority_fee_per_gas) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [w.id, SEPOLIA, from, next, gas.toString(), fees.max.toString(), fees.priority.toString()]);
      await c.query("UPDATE withdrawal_request SET status = 'sending', updated_at = now() WHERE id = $1", [w.id]);
      return w.id;
    }).catch(async (e: unknown) => {
      if (!(e instanceof Error) || e.message !== 'nonce_ahead') throw e;
      await this.control.trip(SEPOLIA, 'The hot wallet has sent transactions that Raika did not record');
      this.waiting = 'Paused: the hot wallet was used by something else';
      return undefined;
    });
    if (id === undefined) return false;
    if (id === null) return true;
    const p = (await this.open()).find((o) => o.withdrawal_id === w.id)!;
    try {
      if (await this.sign(p)) await this.check(p);
    } catch (e) { await this.note(p.id, e); }
    return true;
  }

  // ------------------------------------------------------------------ console
  async status() {
    const base = { network: SEPOLIA, enabled: this.enabled, waiting: this.waiting, lastError: this.lastError };
    const open = await this.db.query(
      `SELECT p.id, p.withdrawal_id AS "withdrawalId", p.status, p.nonce::int, p.last_error AS "lastError", p.created_at AS "createdAt", w.tx_hash AS "txHash"
         FROM chain_payout p JOIN withdrawal_request w ON w.id = p.withdrawal_id WHERE p.status IN ('created', 'signed', 'submitted') ORDER BY p.nonce LIMIT 50`);
    if (!this.enabled) return { ...base, open, wallet: null };
    try {
      const address = await this.signer.address();
      const usdc = await this.db.one<{ token_address: string }>("SELECT token_address FROM currency_network WHERE network_code = $1 AND currency_code = 'USDC'", [SEPOLIA]);
      const [eth, token] = await Promise.all([
        this.rpc.call<string>('eth_getBalance', [address, 'latest']), this.rpc.call<string>('eth_call', [{ to: usdc!.token_address, data: `0x70a08231${addressWord(address)}` }, 'latest'])]);
      return { ...base, open, wallet: { address, eth: BigInt(eth).toString(), usdc: BigInt(token).toString() } };
    } catch (e) {
      return { ...base, open, wallet: null, lastError: this.lastError ?? String(e) };
    }
  }
}
