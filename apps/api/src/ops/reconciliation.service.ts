import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { AuditService } from '../admin/audit.service.js';
import { ENV, type Env } from '../config/env.js';
import { DbService } from '../db/db.service.js';
import { ChainAuditService } from '../payments/chain-audit.service.js';
import { RedisService } from '../redis/redis.service.js';

export interface ReconciliationIssue { check: string; detail: Record<string, unknown> }
export interface ReconciliationResult { id: number; ok: boolean; accountsChecked: number; transactionsChecked: number; issues: ReconciliationIssue[]; startedAt: Date; finishedAt: Date }

const LOCK_KEY = 'reconcile:lock';
const MAX_ISSUES_PER_CHECK = 50;

/**
 * Recomputes every cached balance from the append-only ledger and checks the invariants the
 * triggers are meant to guarantee. It reads inside one REPEATABLE READ snapshot so concurrent
 * postings cannot produce false mismatches. A failed run is written to the audit log.
 */
@Injectable()
export class ReconciliationService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Reconciliation');
  private timer?: NodeJS.Timeout;

  constructor(private readonly db: DbService, private readonly redis: RedisService, private readonly audit: AuditService, private readonly chain: ChainAuditService, @Inject(ENV) private readonly env: Env) {}

  onModuleInit() {
    if (this.env.RECONCILE_EVERY_MS > 0) {
      const check = Math.min(3_600_000, this.env.RECONCILE_EVERY_MS);
      this.timer = setInterval(() => void this.runIfDue().catch((e) => this.log.error(e)), check);
      this.timer.unref();
    }
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  /** Runs when the newest run is older than RECONCILE_EVERY_MS. A Redis lock keeps API instances from running it twice. */
  async runIfDue() {
    const last = await this.db.one<{ started_at: Date }>('SELECT started_at FROM reconciliation_run ORDER BY id DESC LIMIT 1');
    if (last && Date.now() - last.started_at.getTime() < this.env.RECONCILE_EVERY_MS) return null;
    const got = await this.redis.client.set(LOCK_KEY, '1', 'EX', 600, 'NX');
    if (!got) return null;
    try { return await this.run(null); } finally { await this.redis.client.del(LOCK_KEY); }
  }

  async run(triggeredBy: string | null): Promise<ReconciliationResult> {
    const startedAt = new Date();
    const issues: ReconciliationIssue[] = [];
    const add = (check: string, rows: Record<string, unknown>[]) => {
      for (const detail of rows.slice(0, MAX_ISSUES_PER_CHECK)) issues.push({ check, detail });
      if (rows.length > MAX_ISSUES_PER_CHECK) issues.push({ check, detail: { more: rows.length - MAX_ISSUES_PER_CHECK } });
    };

    const counts = await this.db.tx(async (c) => {
      await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
      // 1. Cached balance equals the sum of the account's entries.
      add('balance_matches_entries', (await c.query(
        `SELECT b.account_id AS "accountId", a.kind, a.currency_code AS currency, b.balance::text AS cached, coalesce(e.total, 0)::text AS derived
           FROM account_balance b JOIN ledger_account a ON a.id = b.account_id
           LEFT JOIN (SELECT account_id, sum(amount) AS total FROM ledger_entry GROUP BY account_id) e ON e.account_id = b.account_id
          WHERE b.balance <> coalesce(e.total, 0)`)).rows);
      // 2. Every transaction sums to zero per currency.
      add('transaction_balanced', (await c.query(
        `SELECT transaction_id AS "transactionId", currency_code AS currency, sum(amount)::text AS total
           FROM ledger_entry GROUP BY transaction_id, currency_code HAVING sum(amount) <> 0`)).rows);
      // 3. Every transaction has at least two legs.
      add('transaction_has_two_legs', (await c.query(
        `SELECT t.id AS "transactionId", t.kind, count(e.id)::int AS legs
           FROM ledger_transaction t LEFT JOIN ledger_entry e ON e.transaction_id = t.id
          GROUP BY t.id HAVING count(e.id) < 2`)).rows);
      // 4. No negative balance where the account does not allow one.
      add('no_negative_balance', (await c.query(
        `SELECT a.id AS "accountId", a.kind, a.currency_code AS currency, b.balance::text AS balance
           FROM account_balance b JOIN ledger_account a ON a.id = b.account_id
          WHERE NOT a.allow_negative AND b.balance < 0`)).rows);
      // 5. The ledger is closed: all balances of a currency sum to zero.
      add('currency_sums_to_zero', (await c.query(
        `SELECT a.currency_code AS currency, sum(b.balance)::text AS total
           FROM account_balance b JOIN ledger_account a ON a.id = b.account_id
          GROUP BY a.currency_code HAVING sum(b.balance) <> 0`)).rows);
      // 6. Funds locked for withdrawals equal the open withdrawals (amount + fee) per player and currency.
      add('locked_matches_open_withdrawals', (await c.query(
        `WITH locked AS (
           SELECT a.owner_user_id AS user_id, a.currency_code AS currency, b.balance
             FROM ledger_account a JOIN account_balance b ON b.account_id = a.id WHERE a.kind = 'user_locked'),
         open AS (
           SELECT user_id, currency_code AS currency, sum(amount + fee) AS total
             FROM withdrawal_request WHERE status IN ('pending', 'review', 'approved', 'sending', 'broadcast') GROUP BY user_id, currency_code)
         SELECT coalesce(l.user_id, o.user_id) AS "userId", coalesce(l.currency, o.currency) AS currency,
                coalesce(l.balance, 0)::text AS locked, coalesce(o.total, 0)::text AS "openWithdrawals"
           FROM locked l FULL JOIN open o ON o.user_id = l.user_id AND o.currency = l.currency
          WHERE coalesce(l.balance, 0) <> coalesce(o.total, 0)`)).rows);
      // 7. Credited deposits each posted exactly one ledger transaction.
      add('deposit_posted_once', (await c.query(
        `SELECT d.id AS "depositId", count(t.id)::int AS postings
           FROM chain_deposit d LEFT JOIN ledger_transaction t ON t.reference_type = 'chain_deposit' AND t.reference_id = d.id
          WHERE d.status = 'credited' GROUP BY d.id HAVING count(t.id) <> 1`)).rows);
      // 8. A withdrawal closed on a real test network has one payout with the same result, and the other way round.
      add('withdrawal_matches_payout', (await c.query(
        `SELECT w.id AS "withdrawalId", w.status, p.status AS payout
           FROM withdrawal_request w LEFT JOIN chain_payout p ON p.withdrawal_id = w.id
          WHERE w.network_code <> 'simulated' AND (
                (w.status IN ('completed', 'failed', 'sending', 'broadcast') AND p.id IS NULL)
             OR (w.status = 'completed') <> (coalesce(p.status, '') = 'confirmed')
             OR (w.status = 'failed') <> (coalesce(p.status, '') = 'failed'))`)).rows);
      // 9. Payouts do not hang. Six hours is far beyond any normal delay on Sepolia.
      add('payout_not_stuck', (await c.query(
        `SELECT id AS "payoutId", status, last_error AS "lastError" FROM chain_payout
          WHERE status IN ('created', 'signed', 'submitted') AND created_at < now() - interval '6 hours'`)).rows);
      const n = (await c.query<{ accounts: number; transactions: number }>(
        'SELECT (SELECT count(*)::int FROM ledger_account) AS accounts, (SELECT count(*)::int FROM ledger_transaction) AS transactions')).rows[0]!;
      return n;
    });

    // Outside the snapshot: compare recent deposits and withdrawals with the chain itself.
    issues.push(...await this.chain.run());

    const finishedAt = new Date();
    const ok = issues.length === 0;
    const row = (await this.db.one<{ id: string }>(
      `INSERT INTO reconciliation_run (started_at, finished_at, ok, accounts_checked, transactions_checked, issues, triggered_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [startedAt, finishedAt, ok, counts.accounts, counts.transactions, JSON.stringify(issues), triggeredBy],
    ))!;
    if (!ok) {
      this.log.error(`Ledger reconciliation run ${row.id} found ${issues.length} issue(s)`);
      await this.audit.log({ actorId: triggeredBy, action: 'reconciliation.failed', targetType: 'reconciliation_run', targetId: row.id, details: { issues: issues.length, checks: [...new Set(issues.map((i) => i.check))] } });
    }
    return { id: Number(row.id), ok, accountsChecked: counts.accounts, transactionsChecked: counts.transactions, issues, startedAt, finishedAt };
  }

  async list(limit = 30) {
    return this.db.query(
      `SELECT r.id::int, r.started_at AS "startedAt", r.finished_at AS "finishedAt", r.ok, r.accounts_checked AS "accountsChecked",
              r.transactions_checked AS "transactionsChecked", r.issues, u.email AS "triggeredBy"
         FROM reconciliation_run r LEFT JOIN app_user u ON u.id = r.triggered_by ORDER BY r.id DESC LIMIT $1`, [limit]);
  }
}
