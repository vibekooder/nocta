import { fromMinor, toMinor, type WithdrawalInput } from '@nocta/contracts';
import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { AuthService } from '../auth/auth.service.js';
import { MailerService } from '../auth/mailer.service.js';
import { DbService, type Queryable } from '../db/db.service.js';
import { LedgerService } from '../ledger/ledger.service.js';
import { RedisService } from '../redis/redis.service.js';
import { RgService } from '../rg/rg.service.js';
import { isEvmAddress, toChecksumAddress } from '../chain/evm.js';
import { PaymentControlService } from '../payments/payment-control.service.js';
import { SignerClient } from '../payments/signer.client.js';
import { SepoliaWatcherService } from '../chain/sepolia-watcher.service.js';

interface Route {
  currency_code: string; network_code: string; decimals: number; display_code: string; network_name: string;
  family: string; confirmations: number; min_deposit: string; min_withdrawal: string; max_withdrawal: string;
  token_address: string | null; withdrawal_fee: string; review_threshold: string; sandbox_max_deposit: string; withdrawals_enabled: boolean;
}

const FAUCET_PER_HOUR = 10;
const SIM_ADDRESS = /^sim1[0-9a-f]{38}$/;

export function simulatedAddress(seed: string) {
  return `sim1${createHash('sha256').update(seed).digest('hex').slice(0, 38)}`;
}

@Injectable()
export class WalletService {
  constructor(
    private readonly db: DbService,
    private readonly ledger: LedgerService,
    private readonly auth: AuthService,
    private readonly mailer: MailerService,
    private readonly redis: RedisService,
    private readonly rg: RgService,
    private readonly sepolia: SepoliaWatcherService,
    private readonly control: PaymentControlService,
    private readonly signer: SignerClient,
  ) {}

  private async route(currency: string, network: string, c: Queryable = this.db.pool): Promise<Route> {
    const r = await this.db.one<Route>(
      `SELECT cn.currency_code, cn.network_code, c.decimals, c.display_code, n.name AS network_name, n.family, n.confirmations,
              cn.min_deposit::text, cn.min_withdrawal::text, cn.max_withdrawal::text, cn.withdrawal_fee::text,
              cn.review_threshold::text, cn.sandbox_max_deposit::text, cn.withdrawals_enabled, cn.token_address
         FROM currency_network cn JOIN currency c ON c.code = cn.currency_code JOIN network n ON n.code = cn.network_code
        WHERE cn.currency_code = $1 AND cn.network_code = $2 AND cn.enabled AND c.enabled`, [currency, network], c,
    );
    if (!r) throw new BadRequestException({ message: `${currency} is not available on that network`, field: 'network' });
    return r;
  }

  private parse(amount: string, decimals: number) {
    try { return toMinor(amount, decimals); } catch (e) { throw new BadRequestException({ message: (e as Error).message, field: 'amount' }); }
  }

  /** Wallet overview: every enabled currency/network with limits, and the user's balances. */
  async overview(userId: string) {
    const routes = await this.db.query<Route>(
      `SELECT cn.currency_code, cn.network_code, c.decimals, c.display_code, n.name AS network_name, n.family, n.confirmations,
              cn.min_deposit::text, cn.min_withdrawal::text, cn.max_withdrawal::text, cn.withdrawal_fee::text,
              cn.review_threshold::text, cn.sandbox_max_deposit::text, cn.withdrawals_enabled, cn.token_address
         FROM currency_network cn JOIN currency c ON c.code = cn.currency_code JOIN network n ON n.code = cn.network_code
        WHERE cn.enabled AND c.enabled ORDER BY c.code, n.family <> 'simulated', n.code`,
    );
    const balances = await this.db.query<{ currency: string; kind: string; balance: string }>(
      `SELECT a.currency_code AS currency, a.kind, b.balance::text AS balance
         FROM ledger_account a JOIN account_balance b ON b.account_id = a.id WHERE a.owner_user_id = $1`, [userId],
    );
    const outside = await this.outsideFunds(userId);
    const byCurrency = new Map<string, { code: string; displayCode: string; decimals: number; available: string; locked: string; bonus: string; outside: string; networks: unknown[] }>();
    for (const r of routes) {
      const cur = byCurrency.get(r.currency_code) ?? {
        code: r.currency_code, displayCode: r.display_code, decimals: r.decimals,
        available: balances.find((b) => b.currency === r.currency_code && b.kind === 'user_available')?.balance ?? '0',
        locked: balances.find((b) => b.currency === r.currency_code && b.kind === 'user_locked')?.balance ?? '0',
        bonus: balances.find((b) => b.currency === r.currency_code && b.kind === 'user_bonus')?.balance ?? '0',
        outside: (outside.get(r.currency_code) ?? 0n).toString(),
        networks: [],
      };
      cur.networks.push({
        code: r.network_code, name: r.network_name, family: r.family, testnet: r.family !== 'simulated',
        withdrawals: r.withdrawals_enabled, confirmations: r.confirmations,
        minDeposit: r.min_deposit, maxSandboxDeposit: r.sandbox_max_deposit,
        minWithdrawal: r.min_withdrawal, maxWithdrawal: r.max_withdrawal, withdrawalFee: r.withdrawal_fee,
      });
      byCurrency.set(r.currency_code, cur);
    }
    return { mode: 'sandbox', currencies: [...byCurrency.values()] };
  }

  /**
   * How much of each currency the player may send to a real test network: what they deposited there,
   * minus what they already withdrew there. Faucet funds are made up, so they can never leave as
   * real testnet coins. Without the faucet this rule has no purpose and goes away with it.
   */
  private async outsideFunds(userId: string, c: Queryable = this.db.pool) {
    const rows = await this.db.query<{ currency_code: string; net: string }>(
      `SELECT currency_code, sum(amount)::text AS net FROM (
         SELECT currency_code, amount FROM chain_deposit WHERE user_id = $1 AND network_code <> 'simulated' AND status = 'credited'
         UNION ALL
         SELECT currency_code, -(amount + fee) FROM withdrawal_request
          WHERE user_id = $1 AND network_code <> 'simulated' AND status NOT IN ('rejected', 'cancelled', 'failed')) m GROUP BY currency_code`, [userId], c);
    return new Map(rows.map((r) => [r.currency_code, BigInt(r.net) > 0n ? BigInt(r.net) : 0n]));
  }

  async depositAddress(userId: string, currency: string, network: string, location?: string | null) {
    const r = await this.route(currency, network);
    if (r.family === 'simulated') {
      await this.rg.assertJurisdiction(userId);
      const address = simulatedAddress(`${userId}:${currency}:${network}`);
      const row = await this.db.one<{ address: string }>(
        `INSERT INTO deposit_address (user_id, currency_code, network_code, address) VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, currency_code, network_code) DO UPDATE SET address = deposit_address.address
         RETURNING address`, [userId, currency, network, address],
      );
      return { currency, network, address: row!.address, confirmationsRequired: r.confirmations, minDeposit: r.min_deposit };
    }
    if (network !== 'ethereum-sepolia' || !this.sepolia.enabled) {
      throw new BadRequestException({ message: 'Deposits on that network are not available', field: 'network' });
    }
    await this.rg.assertOutsideDeposit(userId, location);
    await this.control.assertOpen(network, 'deposits');
    // Watch-only testnet address from the xpub. Serialised per user so two tabs get the same one.
    const address = await this.db.tx(async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`deposit-address:${userId}`]);
      const existing = await this.db.one<{ address: string }>(
        'SELECT address FROM deposit_address WHERE user_id = $1 AND currency_code = $2 AND network_code = $3', [userId, currency, network], c);
      if (existing) return existing.address;
      const a = await this.sepolia.allocateAddress(c);
      await c.query(
        'INSERT INTO deposit_address (user_id, currency_code, network_code, address, derivation_index) VALUES ($1, $2, $3, $4, $5)',
        [userId, currency, network, a.address, a.index]);
      return a.address;
    });
    return { currency, network, address, confirmationsRequired: r.confirmations, minDeposit: r.min_deposit, testnet: true };
  }

  /** Sandbox faucet: pretends someone sent test coins to the user's deposit address on the simulated chain. */
  async sandboxDeposit(userId: string, currency: string, network: string, amount: string) {
    const user = await this.db.one<{ email_verified_at: Date | null; status: string }>('SELECT email_verified_at, status FROM app_user WHERE id = $1', [userId]);
    if (!user?.email_verified_at) throw new ForbiddenException('Verify your email before depositing.');
    if (user.status !== 'active') throw new ForbiddenException('Deposits are not available on this account.');
    const r = await this.route(currency, network);
    if (r.family !== 'simulated') throw new BadRequestException({ message: 'The faucet only sends on the simulated network', field: 'network' });
    const minor = this.parse(amount, r.decimals);
    if (minor > BigInt(r.sandbox_max_deposit)) {
      throw new BadRequestException({ message: `The faucet sends at most ${fromMinor(r.sandbox_max_deposit, r.decimals)} ${r.display_code} at a time`, field: 'amount' });
    }
    if (minor <= 0n) throw new BadRequestException({ message: 'Enter an amount above zero', field: 'amount' });
    await this.rg.assertCanDeposit(userId, currency, minor);
    const key = `faucet:${userId}:${Math.floor(Date.now() / 3_600_000)}`;
    const used = Number((await this.redis.client.multi().incr(key).expire(key, 3700).exec())?.[0]?.[1] ?? 0);
    if (used > FAUCET_PER_HOUR) throw new HttpException(`The faucet allows ${FAUCET_PER_HOUR} deposits an hour`, HttpStatus.TOO_MANY_REQUESTS);

    const addr = await this.depositAddress(userId, currency, network);
    const row = await this.db.one<{ id: string }>(
      `INSERT INTO chain_deposit (deposit_address_id, user_id, currency_code, network_code, tx_hash, amount, required_confirmations, status)
       SELECT id, $1, $2, $3, $4, $5, $6, $7 FROM deposit_address WHERE user_id = $1 AND currency_code = $2 AND network_code = $3
       RETURNING id`,
      [userId, currency, network, `simtx_${randomBytes(16).toString('hex')}`, minor.toString(), r.confirmations,
        minor < BigInt(r.min_deposit) ? 'below_minimum' : 'detected'],
    );
    return { depositId: row!.id, address: addr.address, status: minor < BigInt(r.min_deposit) ? 'below_minimum' : 'detected', confirmationsRequired: r.confirmations };
  }

  async deposits(userId: string) {
    return this.db.query(
      `SELECT d.id, d.currency_code AS currency, c.display_code AS "displayCode", c.decimals, d.network_code AS network,
              d.tx_hash AS "txHash", d.amount::text, d.confirmations, d.required_confirmations AS "requiredConfirmations",
              d.status, d.hold_reasons AS "holdReasons", d.detected_at AS "detectedAt", d.credited_at AS "creditedAt"
         FROM chain_deposit d JOIN currency c ON c.code = d.currency_code
        WHERE d.user_id = $1 ORDER BY d.detected_at DESC LIMIT 50`, [userId],
    );
  }

  // ------------------------------------------------------------------ withdrawals
  async requestWithdrawal(userId: string, input: WithdrawalInput, location?: string | null) {
    const user = await this.db.one<{
      email: string; status: string; kyc_tier: number; email_verified_at: Date | null; created_at: Date;
      password_changed_at: Date | null; country_code: string; kyc_needed: number | null;
    }>(
      `SELECT u.email, u.status, u.kyc_tier, u.email_verified_at, u.created_at, u.password_changed_at, u.country_code, j.kyc_tier_to_withdraw AS kyc_needed
         FROM app_user u LEFT JOIN jurisdiction_rule j ON j.country_code = u.country_code WHERE u.id = $1`, [userId],
    );
    if (!user) throw new NotFoundException();
    if (user.status !== 'active') throw new ForbiddenException('Withdrawals are not available on this account.');
    if (!user.email_verified_at) throw new ForbiddenException('Verify your email before withdrawing.');
    if (user.kyc_tier < (user.kyc_needed ?? 1)) throw new ForbiddenException({ message: 'Verify your identity before withdrawing.', code: 'kyc_required' });

    const r = await this.route(input.currency, input.network);
    if (!r.withdrawals_enabled) {
      throw new BadRequestException({ message: `Withdrawals on ${r.network_name} are not available yet. Raika holds no signing keys for it.`, field: 'network' });
    }
    const outside = r.family !== 'simulated';
    if (!outside && !SIM_ADDRESS.test(input.address)) {
      throw new BadRequestException({ message: 'Enter a simulated-chain address (sim1 followed by 38 hex characters)', field: 'address' });
    }
    const address = outside ? await this.evmDestination(input.address, r) : input.address;
    if (outside) await this.control.assertOpen(input.network, 'withdrawals');
    const own = await this.db.one('SELECT 1 FROM deposit_address WHERE network_code = $1 AND lower(address) = lower($2)', [input.network, address]);
    if (own) throw new BadRequestException({ message: 'You cannot withdraw to a Raika deposit address', field: 'address' });
    const amount = this.parse(input.amount, r.decimals);
    if (amount < BigInt(r.min_withdrawal)) throw new BadRequestException({ message: `Minimum withdrawal is ${fromMinor(r.min_withdrawal, r.decimals)} ${r.display_code}`, field: 'amount' });
    if (amount > BigInt(r.max_withdrawal)) throw new BadRequestException({ message: `Maximum withdrawal is ${fromMinor(r.max_withdrawal, r.decimals)} ${r.display_code}`, field: 'amount' });

    if (outside && !(await this.auth.hasSecondFactor(userId))) {
      throw new ForbiddenException({ message: 'Turn on two-factor authentication before you withdraw to an outside wallet.', code: '2fa_setup_required' });
    }
    const second = await this.auth.confirmSecondFactor(userId, input.code);
    if (second.required && !second.ok) {
      throw new BadRequestException({ message: input.code ? 'That two-factor code is not valid.' : 'Enter your two-factor code to withdraw.', field: 'code', requires2fa: true });
    }

    const fee = BigInt(r.withdrawal_fee);
    const flags: string[] = [];
    if (amount >= BigInt(r.review_threshold)) flags.push('large_amount');
    if (Date.now() - user.created_at.getTime() < 24 * 3600_000) flags.push('new_account');
    const recentSecurity = await this.db.one(
      `SELECT 1 FROM security_event WHERE user_id = $1 AND kind IN ('password_reset', '2fa_disabled') AND created_at > now() - interval '24 hours'`, [userId],
    );
    if (recentSecurity) flags.push('recent_security_change');
    if (location !== undefined && location !== user.country_code) flags.push('other_country');

    const { created, status } = await this.db.tx(async (c) => {
      if (outside) {
        // One at a time per player: two requests must not both fit under the same allowance.
        await c.query('SELECT 1 FROM app_user WHERE id = $1 FOR UPDATE', [userId]);
        const left = (await this.outsideFunds(userId, c)).get(input.currency) ?? 0n;
        if (amount + fee > left) {
          throw new BadRequestException({
            message: `Funds from the faucet can't be withdrawn. With the fee, you can send up to ${fromMinor(left, r.decimals)} ${r.display_code} to ${r.network_name}, which is what you deposited from outside.`, field: 'amount' });
        }
        const known = await c.query("SELECT 1 FROM withdrawal_request WHERE user_id = $1 AND network_code = $2 AND to_address = $3 AND status = 'completed' LIMIT 1", [userId, input.network, address]);
        if (!known.rowCount) flags.push('new_address');
        const day = (await c.query<{ s: string }>(
          `SELECT coalesce(sum(amount), 0)::text AS s FROM withdrawal_request WHERE user_id = $1 AND currency_code = $2 AND network_code <> 'simulated'
              AND status NOT IN ('rejected', 'cancelled', 'failed') AND created_at > now() - interval '24 hours'`, [userId, input.currency])).rows[0]!;
        if (!flags.includes('large_amount') && BigInt(day.s) + amount >= BigInt(r.review_threshold)) flags.push('daily_total');
      }
      const status = flags.length ? 'review' : 'approved';
      const available = await this.ledger.userAccount(c, userId, 'user_available', input.currency);
      const locked = await this.ledger.userAccount(c, userId, 'user_locked', input.currency);
      const lockTx = await this.ledger.post(c, {
        kind: 'withdrawal_lock', legs: [{ accountId: available, amount: -(amount + fee) }, { accountId: locked, amount: amount + fee }],
        referenceType: 'withdrawal', memo: `Lock for withdrawal to ${address}`, createdBy: userId,
      });
      const { rows } = await c.query<{ id: string; created_at: Date }>(
        `INSERT INTO withdrawal_request (user_id, currency_code, network_code, to_address, amount, fee, status, risk_flags, required_confirmations, lock_transaction_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id, created_at`,
        [userId, input.currency, input.network, address, amount.toString(), fee.toString(), status, flags, r.confirmations, lockTx],
      );
      return { created: rows[0]!, status };
    });
    await this.mailer.send({
      userId, to: user.email, template: 'withdrawal_requested', subject: `Withdrawal of ${input.amount} ${r.display_code} requested`,
      body: `A withdrawal of ${input.amount} ${r.display_code} to ${address} was requested${status === 'review' ? ' and is waiting for review' : ''}. If this wasn't you, cancel it and change your password now.`,
      actionPath: '/wallet?tab=history',
    });
    return { id: created.id, status, riskFlags: flags, amount: amount.toString(), fee: fee.toString(), createdAt: created.created_at };
  }

  /** A checked destination on an EVM network, in checksum form. */
  private async evmDestination(input: string, r: Route) {
    const bad = (message: string) => new BadRequestException({ message, field: 'address' });
    if (!isEvmAddress(input)) throw bad('Enter an Ethereum address (0x followed by 40 characters)');
    const address = toChecksumAddress(input);
    // Mixed case carries a checksum. If it does not match, a character is wrong.
    const body = input.slice(2);
    if (body !== body.toLowerCase() && body !== body.toUpperCase() && input !== address) throw bad('That address has a typing mistake. Copy it again from your wallet.');
    if (/^0x0+$/.test(input)) throw bad('That address belongs to nobody. Coins sent there are lost.');
    if (r.token_address && address === toChecksumAddress(r.token_address)) throw bad(`That is the ${r.display_code} contract, not a wallet. Coins sent there are lost.`);
    if (address === (await this.signer.address().catch(() => null))) throw bad('You cannot withdraw to a Raika wallet');
    return address;
  }

  /** Releases the locked funds. Only possible before the withdrawal is broadcast. */
  async cancelWithdrawal(userId: string, id: string, actorId = userId, note = 'Cancelled by user', status: 'cancelled' | 'rejected' = 'cancelled') {
    await this.db.tx(async (c) => {
      const { rows } = await c.query<{ currency_code: string; amount: string; fee: string; status: string; user_id: string }>(
        'SELECT currency_code, amount::text, fee::text, status, user_id FROM withdrawal_request WHERE id = $1 FOR UPDATE', [id],
      );
      const w = rows[0];
      if (!w || (actorId === userId && w.user_id !== userId)) throw new NotFoundException('Withdrawal not found');
      if (!['pending', 'review', 'approved'].includes(w.status)) throw new ConflictException(`A ${w.status} withdrawal cannot be cancelled`);
      const total = BigInt(w.amount) + BigInt(w.fee);
      const available = await this.ledger.userAccount(c, w.user_id, 'user_available', w.currency_code);
      const locked = await this.ledger.userAccount(c, w.user_id, 'user_locked', w.currency_code);
      const tx = await this.ledger.post(c, {
        kind: 'withdrawal_release', legs: [{ accountId: locked, amount: -total }, { accountId: available, amount: total }],
        referenceType: 'withdrawal', referenceId: id, memo: note, createdBy: actorId,
      });
      await c.query(
        `UPDATE withdrawal_request SET status = $2, settle_transaction_id = $3, review_note = $4, reviewed_by = CASE WHEN $5::uuid <> user_id THEN $5::uuid END, updated_at = now() WHERE id = $1`,
        [id, status, tx, note, actorId],
      );
    });
  }

  async approveWithdrawal(id: string, reviewerId: string | null = null, note = 'Approved in sandbox', c: Queryable = this.db.pool) {
    const rows = await this.db.query(
      `UPDATE withdrawal_request SET status = 'approved', review_note = $2, reviewed_by = $3, updated_at = now()
        WHERE id = $1 AND status = 'review' RETURNING id`, [id, note, reviewerId], c);
    if (rows.length === 0) throw new ConflictException('Only withdrawals in review can be approved');
  }

  async withdrawals(userId: string) {
    return this.db.query(
      `SELECT w.id, w.currency_code AS currency, c.display_code AS "displayCode", c.decimals, w.network_code AS network,
              w.to_address AS "toAddress", w.amount::text, w.fee::text, w.status, w.risk_flags AS "riskFlags", w.tx_hash AS "txHash",
              w.confirmations, w.required_confirmations AS "requiredConfirmations", w.created_at AS "createdAt", w.updated_at AS "updatedAt"
         FROM withdrawal_request w JOIN currency c ON c.code = w.currency_code
        WHERE w.user_id = $1 ORDER BY w.created_at DESC LIMIT 50`, [userId],
    );
  }

  /** Ledger history of the user's available and locked balances, newest first. */
  async transactions(userId: string, before?: string) {
    return this.db.query(
      `SELECT t.id, t.kind, t.memo, e.currency_code AS currency, c.display_code AS "displayCode", c.decimals,
              SUM(e.amount) FILTER (WHERE a.kind = 'user_available')::text AS "availableChange",
              SUM(e.amount) FILTER (WHERE a.kind = 'user_locked')::text AS "lockedChange",
              t.created_at AS "createdAt"
         FROM ledger_entry e
         JOIN ledger_account a ON a.id = e.account_id AND a.owner_user_id = $1
         JOIN ledger_transaction t ON t.id = e.transaction_id
         JOIN currency c ON c.code = e.currency_code
        WHERE ($2::timestamptz IS NULL OR t.created_at < $2)
        GROUP BY t.id, t.kind, t.memo, e.currency_code, c.display_code, c.decimals, t.created_at
        ORDER BY t.created_at DESC LIMIT 50`, [userId, before ?? null],
    );
  }
}
