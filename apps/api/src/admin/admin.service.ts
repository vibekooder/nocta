import { fromMinor, toMinor } from '@nocta/contracts';
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type pg from 'pg';
import { ENV, type Env } from '../config/env.js';
import { DbService } from '../db/db.service.js';
import { LedgerService } from '../ledger/ledger.service.js';
import { WalletService } from '../wallet/wallet.service.js';
import { AuditService } from './audit.service.js';

interface Actor { id: string; ip: string | null }

/** Back-office reads and actions. Every change is audited in the same transaction. */
@Injectable()
export class AdminService {
  constructor(
    private readonly db: DbService,
    private readonly ledger: LedgerService,
    private readonly wallet: WalletService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  // ------------------------------------------------------------------ dashboard
  async dashboard() {
    const counts = await this.db.one<Record<string, number>>(
      `SELECT (SELECT count(*)::int FROM app_user) AS players,
              (SELECT count(*)::int FROM app_user WHERE created_at > now() - interval '24 hours') AS "newPlayers24h",
              (SELECT count(*)::int FROM app_user WHERE created_at > now() - interval '7 days') AS "newPlayers7d",
              (SELECT count(DISTINCT user_id)::int FROM game_round WHERE created_at > now() - interval '24 hours') AS "activePlayers24h",
              (SELECT count(*)::int FROM withdrawal_request WHERE status = 'review') AS "withdrawalsInReview",
              (SELECT count(*)::int FROM fraud_flag WHERE status = 'open') AS "openFlags",
              (SELECT count(*)::int FROM support_ticket WHERE status = 'open') AS "openTickets",
              (SELECT count(*)::int FROM bonus_grant WHERE status = 'active') AS "activeBonuses",
              (SELECT count(*)::int FROM adjustment_request WHERE status = 'pending') AS "adjustmentsPending"`,
    );
    const money = await this.db.query<{ currency: string; display: string; decimals: number; window: string; deposits: string; withdrawals: string; staked: string; paid: string; bonus_cost: string }>(
      `WITH w(win, since) AS (VALUES ('24h', now() - interval '24 hours'), ('7d', now() - interval '7 days'))
       SELECT c.code AS currency, c.display_code AS display, c.decimals, w.win AS window,
              coalesce((SELECT sum(amount) FROM chain_deposit d WHERE d.currency_code = c.code AND d.status = 'credited' AND d.credited_at > w.since), 0)::text AS deposits,
              coalesce((SELECT sum(amount) FROM withdrawal_request r WHERE r.currency_code = c.code AND r.status = 'completed' AND r.updated_at > w.since), 0)::text AS withdrawals,
              coalesce((SELECT sum(stake) FROM game_round g WHERE g.currency_code = c.code AND g.status = 'settled' AND g.settled_at > w.since), 0)::text AS staked,
              coalesce((SELECT sum(payout) FROM game_round g WHERE g.currency_code = c.code AND g.status = 'settled' AND g.settled_at > w.since), 0)::text AS paid,
              coalesce((SELECT sum(amount) FROM reward_claim rc WHERE rc.currency_code = c.code AND rc.created_at > w.since), 0)::text AS bonus_cost
         FROM currency c CROSS JOIN w WHERE c.enabled ORDER BY c.code, w.win`,
    );
    const reconciliation = await this.db.one(
      `SELECT id::int, ok, finished_at AS "finishedAt", jsonb_array_length(issues)::int AS issues FROM reconciliation_run ORDER BY id DESC LIMIT 1`);
    return {
      counts,
      reconciliation: reconciliation ?? null,
      money: money.map((m) => ({
        currency: m.currency, displayCode: m.display, decimals: m.decimals, window: m.window,
        deposits: m.deposits, withdrawals: m.withdrawals, staked: m.staked, paid: m.paid,
        ggr: (BigInt(m.staked) - BigInt(m.paid)).toString(), rewardsPaid: m.bonus_cost,
      })),
    };
  }

  // ------------------------------------------------------------------ players
  async players(q?: string, status?: string) {
    const term = q?.trim() || null;
    return this.db.query(
      `SELECT u.id, u.email, u.username, u.status, u.kyc_tier AS "kycTier", u.country_code AS country, u.created_at AS "createdAt",
              (u.email_verified_at IS NOT NULL) AS "emailVerified",
              (SELECT count(*)::int FROM fraud_flag f WHERE f.user_id = u.id AND f.status = 'open') AS "openFlags",
              (SELECT array_agg(role_code) FROM user_role r WHERE r.user_id = u.id) AS roles
         FROM app_user u
        WHERE ($1::text IS NULL OR u.email ILIKE '%' || $1 || '%' OR u.username ILIKE '%' || $1 || '%' OR u.id::text = $1)
          AND ($2::text IS NULL OR u.status = $2)
        ORDER BY u.created_at DESC LIMIT 100`, [term, status || null],
    );
  }

  async player(id: string) {
    const u = await this.db.one(
      `SELECT u.id, u.email, u.username, u.status, u.kyc_tier AS "kycTier", u.country_code AS country, u.date_of_birth::text AS "dateOfBirth",
              u.email_verified_at AS "emailVerifiedAt", u.created_at AS "createdAt",
              EXISTS (SELECT 1 FROM totp_secret t WHERE t.user_id = u.id AND t.confirmed_at IS NOT NULL) AS "twoFactor",
              (SELECT array_agg(role_code) FROM user_role r WHERE r.user_id = u.id) AS roles
         FROM app_user u WHERE u.id = $1`, [id],
    );
    if (!u) throw new NotFoundException('Player not found');
    const [balances, transactions, rounds, withdrawals, deposits, kyc, limits, exclusions, devices, flags, notes, bonuses, tickets, adjustments] = await Promise.all([
      this.db.query(
        `SELECT c.code AS currency, c.display_code AS "displayCode", c.decimals,
                coalesce(sum(b.balance) FILTER (WHERE a.kind = 'user_available'), 0)::text AS available,
                coalesce(sum(b.balance) FILTER (WHERE a.kind = 'user_locked'), 0)::text AS locked,
                coalesce(sum(b.balance) FILTER (WHERE a.kind = 'user_bonus'), 0)::text AS bonus
           FROM currency c LEFT JOIN ledger_account a ON a.currency_code = c.code AND a.owner_user_id = $1
           LEFT JOIN account_balance b ON b.account_id = a.id
          WHERE c.enabled GROUP BY c.code ORDER BY c.code`, [id]),
      this.db.query(
        `SELECT t.id, t.kind, t.memo, t.created_at AS "createdAt", e.amount::text, a.kind AS account, a.currency_code AS currency, c.decimals, c.display_code AS "displayCode"
           FROM ledger_entry e JOIN ledger_account a ON a.id = e.account_id JOIN ledger_transaction t ON t.id = e.transaction_id JOIN currency c ON c.code = a.currency_code
          WHERE a.owner_user_id = $1 ORDER BY t.created_at DESC, e.id DESC LIMIT 50`, [id]),
      this.db.query(
        `SELECT r.id, r.game_code AS game, r.stake::text, r.payout::text, r.status, c.decimals, c.display_code AS "displayCode", r.created_at AS "createdAt"
           FROM game_round r JOIN currency c ON c.code = r.currency_code WHERE r.user_id = $1 ORDER BY r.created_at DESC LIMIT 30`, [id]),
      this.withdrawals(undefined, id),
      this.db.query(
        `SELECT d.id, d.amount::text, d.status, d.confirmations, c.decimals, c.display_code AS "displayCode", d.detected_at AS "createdAt"
           FROM chain_deposit d JOIN currency c ON c.code = d.currency_code WHERE d.user_id = $1 ORDER BY d.detected_at DESC LIMIT 20`, [id]),
      this.db.query(`SELECT id, target_tier AS "targetTier", status, provider, decision_note AS note, created_at AS "createdAt", decided_at AS "decidedAt" FROM kyc_case WHERE user_id = $1 ORDER BY created_at DESC`, [id]),
      this.db.query(`SELECT kind, period, currency_code AS currency, amount::text, effective_at AS "effectiveAt" FROM rg_limit WHERE user_id = $1 AND superseded_at IS NULL`, [id]),
      this.db.query(`SELECT kind, starts_at AS "startsAt", ends_at AS "endsAt" FROM rg_exclusion WHERE user_id = $1 ORDER BY starts_at DESC`, [id]),
      this.db.query(`SELECT id, label, first_seen_at AS "firstSeenAt", last_seen_at AS "lastSeenAt" FROM device WHERE user_id = $1 ORDER BY last_seen_at DESC LIMIT 10`, [id]),
      this.flags(undefined, id),
      this.db.query(`SELECT n.id::int, n.body, n.created_at AS "createdAt", a.email AS author FROM user_note n JOIN app_user a ON a.id = n.author_id WHERE n.user_id = $1 ORDER BY n.id DESC`, [id]),
      this.db.query(`SELECT g.id, g.promotion_code AS code, g.amount::text, g.wagered::text, g.wagering_required::text AS "wageringRequired", g.status, c.decimals, c.display_code AS "displayCode", g.created_at AS "createdAt" FROM bonus_grant g JOIN currency c ON c.code = g.currency_code WHERE g.user_id = $1 ORDER BY g.created_at DESC`, [id]),
      this.db.query(`SELECT id, subject, status, updated_at AS "updatedAt" FROM support_ticket WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 10`, [id]),
      this.adjustmentRequests(undefined, id),
    ]);
    return { ...u, balances, transactions, rounds, withdrawals, deposits, kyc, limits, exclusions, devices, flags, notes, bonuses, tickets, adjustments };
  }

  async setStatus(actor: Actor, id: string, status: 'active' | 'suspended', reason: string) {
    if (id === actor.id) throw new ForbiddenException('You cannot change the status of your own account');
    return this.db.tx(async (c) => {
      const { rows } = await c.query<{ status: string }>('SELECT status FROM app_user WHERE id = $1 FOR UPDATE', [id]);
      const cur = rows[0];
      if (!cur) throw new NotFoundException('Player not found');
      if (cur.status === 'closed' || cur.status === 'self_excluded') throw new ConflictException(`A ${cur.status.replace('_', '-')} account cannot be changed here`);
      if (cur.status === status) throw new ConflictException(`The account is already ${status}`);
      await c.query('UPDATE app_user SET status = $2, updated_at = now() WHERE id = $1', [id, status]);
      if (status === 'suspended') {
        await c.query('UPDATE session SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [id]);
        await c.query('UPDATE admin_session SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [id]);
      }
      await c.query('INSERT INTO security_event (user_id, kind) VALUES ($1, $2)', [id, status === 'suspended' ? 'account_suspended' : 'account_reinstated']);
      await this.audit.log({ actorId: actor.id, action: `player.${status === 'suspended' ? 'suspend' : 'reinstate'}`, targetType: 'user', targetId: id, ip: actor.ip, details: { from: cur.status, to: status, reason } }, c);
      return { id, status };
    });
  }

  async addNote(actor: Actor, id: string, body: string) {
    const u = await this.db.one('SELECT 1 FROM app_user WHERE id = $1', [id]);
    if (!u) throw new NotFoundException('Player not found');
    return this.db.tx(async (c) => {
      const { rows } = await c.query<{ id: string }>('INSERT INTO user_note (user_id, author_id, body) VALUES ($1, $2, $3) RETURNING id', [id, actor.id, body]);
      await this.audit.log({ actorId: actor.id, action: 'player.note', targetType: 'user', targetId: id, ip: actor.ip, details: { noteId: Number(rows[0]!.id) } }, c);
      return { id: Number(rows[0]!.id) };
    });
  }

  async setKycTier(actor: Actor, id: string, tier: number, reason: string) {
    if (id === actor.id) throw new ForbiddenException('You cannot change your own verification level');
    return this.db.tx(async (c) => {
      const { rows } = await c.query<{ kyc_tier: number }>('SELECT kyc_tier FROM app_user WHERE id = $1 FOR UPDATE', [id]);
      if (!rows[0]) throw new NotFoundException('Player not found');
      const from = rows[0].kyc_tier;
      if (from === tier) throw new ConflictException(`The player is already at level ${tier}`);
      await c.query('UPDATE app_user SET kyc_tier = $2, updated_at = now() WHERE id = $1', [id, tier]);
      await c.query(
        `INSERT INTO kyc_case (user_id, target_tier, status, provider, reviewer_id, decision_note, decided_at)
         VALUES ($1, $2, $3, 'manual', $4, $5, now())`,
        [id, Math.max(1, tier), tier > from ? 'approved' : 'rejected', actor.id, reason],
      );
      await this.audit.log({ actorId: actor.id, action: 'player.kyc', targetType: 'user', targetId: id, ip: actor.ip, details: { from, to: tier, reason } }, c);
      return { id, kycTier: tier };
    });
  }

  /**
   * Manual balance correction. Credits come from the house bankroll and debits go back to it,
   * as one balanced ledger transaction. A debit can never take the player below zero (the ledger
   * refuses negative player balances).
   */
  /**
   * Manual credit or debit against the house bankroll. Below ADJUSTMENT_REVIEW_USD it posts at once;
   * at or above it, it becomes a pending request that a different staff member must approve.
   */
  async adjust(actor: Actor, id: string, currency: string, direction: 'credit' | 'debit', amount: string, reason: string) {
    if (id === actor.id) throw new ForbiddenException('You cannot adjust your own balance');
    return this.db.tx(async (c) => {
      const { rows } = await c.query<{ status: string }>('SELECT status FROM app_user WHERE id = $1 FOR UPDATE', [id]);
      if (!rows[0]) throw new NotFoundException('Player not found');
      const cur = (await c.query<{ decimals: number; display_code: string; usd_rate: string }>('SELECT decimals, display_code, usd_rate::text FROM currency WHERE code = $1 AND enabled', [currency])).rows[0];
      if (!cur) throw new BadRequestException({ message: 'Unknown currency', field: 'currency' });
      let minor: bigint;
      try { minor = toMinor(amount, cur.decimals); } catch { throw new BadRequestException({ message: `Use at most ${cur.decimals} decimals`, field: 'amount' }); }
      if (minor <= 0n) throw new BadRequestException({ message: 'Enter an amount above zero', field: 'amount' });
      if (direction === 'debit') await this.checkDebit(c, id, currency, minor);
      const usd = Math.round(Number(fromMinor(minor, cur.decimals)) * Number(cur.usd_rate) * 100) / 100;
      const display = `${fromMinor(minor, cur.decimals)} ${cur.display_code}`;

      if (usd >= this.env.ADJUSTMENT_REVIEW_USD) {
        const req = (await c.query<{ id: string }>(
          `INSERT INTO adjustment_request (user_id, currency_code, direction, amount, usd_value, reason, requested_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`, [id, currency, direction, minor.toString(), usd, reason, actor.id])).rows[0]!;
        await this.audit.log({ actorId: actor.id, action: 'ledger.adjust_requested', targetType: 'user', targetId: id, ip: actor.ip,
          details: { requestId: req.id, currency, direction, amount: minor.toString(), display, usd, reason } }, c);
        return { pending: true, requestId: req.id, usd, threshold: this.env.ADJUSTMENT_REVIEW_USD };
      }
      const tx = await this.postAdjustment(c, actor.id, id, currency, direction, minor, reason);
      await this.audit.log({ actorId: actor.id, action: 'ledger.adjust', targetType: 'user', targetId: id, ip: actor.ip,
        details: { currency, direction, amount: minor.toString(), display, usd, reason, transactionId: tx } }, c);
      const available = await this.ledger.userAccount(c, id, 'user_available', currency);
      return { pending: false, transactionId: tx, balance: (await this.ledger.balance(c, available)).toString() };
    });
  }

  private async checkDebit(c: pg.PoolClient, userId: string, currency: string, minor: bigint) {
    const available = await this.ledger.userAccount(c, userId, 'user_available', currency);
    if ((await this.ledger.balance(c, available)) < minor) {
      throw new BadRequestException({ message: 'The player does not have that much available', field: 'amount' });
    }
  }

  private async postAdjustment(c: pg.PoolClient, createdBy: string, userId: string, currency: string, direction: 'credit' | 'debit', minor: bigint, reason: string) {
    const available = await this.ledger.userAccount(c, userId, 'user_available', currency);
    const house = await this.ledger.houseAccount(c, 'house_bankroll', currency);
    const signed = direction === 'credit' ? minor : -minor;
    return this.ledger.post(c, {
      kind: 'adjustment', legs: [{ accountId: available, amount: signed }, { accountId: house, amount: -signed }],
      referenceType: 'admin_adjustment', referenceId: userId, memo: `Manual adjustment: ${reason}`, createdBy,
    });
  }

  async adjustmentRequests(status?: string, userId?: string) {
    return this.db.query(
      `SELECT r.id, r.user_id AS "userId", u.email, r.currency_code AS currency, c.display_code AS "displayCode", c.decimals, r.direction,
              r.amount::text, r.usd_value::float AS usd, r.reason, r.status, q.email AS "requestedBy", r.requested_by AS "requestedById",
              d.email AS "decidedBy", r.decided_at AS "decidedAt", r.decision_note AS "decisionNote", r.created_at AS "createdAt"
         FROM adjustment_request r JOIN app_user u ON u.id = r.user_id JOIN currency c ON c.code = r.currency_code
         JOIN app_user q ON q.id = r.requested_by LEFT JOIN app_user d ON d.id = r.decided_by
        WHERE ($1::text IS NULL OR r.status = $1) AND ($2::uuid IS NULL OR r.user_id = $2)
        ORDER BY r.created_at DESC LIMIT 100`, [status || null, userId ?? null]);
  }

  async decideAdjustment(actor: Actor, requestId: string, approve: boolean, note?: string) {
    return this.db.tx(async (c) => {
      const r = (await c.query<{ user_id: string; currency_code: string; direction: 'credit' | 'debit'; amount: string; reason: string; requested_by: string; status: string }>(
        'SELECT user_id, currency_code, direction, amount::text, reason, requested_by, status FROM adjustment_request WHERE id = $1 FOR UPDATE', [requestId])).rows[0];
      if (!r) throw new NotFoundException('Adjustment request not found');
      if (r.status !== 'pending') throw new ConflictException(`This request is already ${r.status}`);
      if (r.requested_by === actor.id) throw new ForbiddenException('A second staff member has to decide on your own request');
      if (r.user_id === actor.id) throw new ForbiddenException('You cannot decide on an adjustment to your own balance');
      if (!approve) {
        await c.query("UPDATE adjustment_request SET status = 'rejected', decided_by = $2, decided_at = now(), decision_note = $3 WHERE id = $1", [requestId, actor.id, note ?? null]);
        await this.audit.log({ actorId: actor.id, action: 'ledger.adjust_rejected', targetType: 'user', targetId: r.user_id, ip: actor.ip, details: { requestId, note } }, c);
        return { id: requestId, status: 'rejected' };
      }
      await c.query('SELECT 1 FROM app_user WHERE id = $1 FOR UPDATE', [r.user_id]);
      const minor = BigInt(r.amount);
      if (r.direction === 'debit') await this.checkDebit(c, r.user_id, r.currency_code, minor);
      const tx = await this.postAdjustment(c, actor.id, r.user_id, r.currency_code, r.direction, minor, r.reason);
      await c.query("UPDATE adjustment_request SET status = 'approved', decided_by = $2, decided_at = now(), decision_note = $3, transaction_id = $4 WHERE id = $1",
        [requestId, actor.id, note ?? null, tx]);
      await this.audit.log({ actorId: actor.id, action: 'ledger.adjust', targetType: 'user', targetId: r.user_id, ip: actor.ip,
        details: { requestId, requestedBy: r.requested_by, currency: r.currency_code, direction: r.direction, amount: r.amount, reason: r.reason, transactionId: tx } }, c);
      return { id: requestId, status: 'approved', transactionId: tx };
    });
  }

  // ------------------------------------------------------------------ withdrawals
  async withdrawals(status?: string, userId?: string) {
    return this.db.query(
      `SELECT w.id, w.user_id AS "userId", u.email, w.currency_code AS currency, c.display_code AS "displayCode", c.decimals, w.network_code AS network,
              w.to_address AS "toAddress", w.amount::text, w.fee::text, w.status, w.risk_flags AS "riskFlags", w.review_note AS "reviewNote",
              r.email AS "reviewedBy", w.tx_hash AS "txHash", w.created_at AS "createdAt", w.updated_at AS "updatedAt"
         FROM withdrawal_request w JOIN app_user u ON u.id = w.user_id JOIN currency c ON c.code = w.currency_code
         LEFT JOIN app_user r ON r.id = w.reviewed_by
        WHERE ($1::text IS NULL OR w.status = $1) AND ($2::uuid IS NULL OR w.user_id = $2)
        ORDER BY w.created_at DESC LIMIT 100`, [status || null, userId ?? null],
    );
  }

  async approveWithdrawal(actor: Actor, id: string, note?: string) {
    return this.db.tx(async (c) => {
      const { rows } = await c.query<{ user_id: string; status: string }>('SELECT user_id, status FROM withdrawal_request WHERE id = $1 FOR UPDATE', [id]);
      const w = rows[0];
      if (!w) throw new NotFoundException('Withdrawal not found');
      if (w.user_id === actor.id) throw new ForbiddenException('Another reviewer must approve your own withdrawal');
      if (w.status !== 'review') throw new ConflictException(`A ${w.status} withdrawal cannot be approved`);
      await this.wallet.approveWithdrawal(id, actor.id, note || 'Approved', c);
      await this.audit.log({ actorId: actor.id, action: 'withdrawal.approve', targetType: 'withdrawal', targetId: id, ip: actor.ip, details: { note: note ?? null } }, c);
      return { id, status: 'approved' };
    });
  }

  async rejectWithdrawal(actor: Actor, id: string, note: string) {
    const w = await this.db.one<{ user_id: string; status: string }>('SELECT user_id, status FROM withdrawal_request WHERE id = $1', [id]);
    if (!w) throw new NotFoundException('Withdrawal not found');
    if (w.user_id === actor.id) throw new ForbiddenException('Another reviewer must decide on your own withdrawal');
    if (!['pending', 'review'].includes(w.status)) throw new ConflictException(`A ${w.status} withdrawal cannot be rejected`);
    await this.wallet.cancelWithdrawal(w.user_id, id, actor.id, `Rejected: ${note}`, 'rejected');
    await this.audit.log({ actorId: actor.id, action: 'withdrawal.reject', targetType: 'withdrawal', targetId: id, ip: actor.ip, details: { note } });
    return { id, status: 'rejected' };
  }

  // ------------------------------------------------------------------ risk
  async flags(status?: string, userId?: string) {
    return this.db.query(
      `SELECT f.id::int, f.user_id AS "userId", u.email, f.kind, f.detail, f.status, f.resolution_note AS "resolutionNote",
              r.email AS "resolvedBy", f.created_at AS "createdAt", f.resolved_at AS "resolvedAt"
         FROM fraud_flag f LEFT JOIN app_user u ON u.id = f.user_id LEFT JOIN app_user r ON r.id = f.resolved_by
        WHERE ($1::text IS NULL OR f.status = $1) AND ($2::uuid IS NULL OR f.user_id = $2)
        ORDER BY f.created_at DESC LIMIT 100`, [status || null, userId ?? null],
    );
  }

  async resolveFlag(actor: Actor, id: number, status: 'resolved' | 'dismissed', note: string) {
    return this.db.tx(async (c) => {
      const { rows } = await c.query(
        `UPDATE fraud_flag SET status = $2, resolved_by = $3, resolved_at = now(), resolution_note = $4 WHERE id = $1 AND status = 'open' RETURNING id`,
        [id, status, actor.id, note]);
      if (!rows[0]) throw new ConflictException('This flag is not open');
      await this.audit.log({ actorId: actor.id, action: `risk.flag.${status}`, targetType: 'fraud_flag', targetId: String(id), ip: actor.ip, details: { note } }, c);
      return { id, status };
    });
  }

  // ------------------------------------------------------------------ promotions
  async promotions() {
    return this.db.query(
      `SELECT p.code, p.name, p.kind, p.match_pct::float AS "matchPct", p.amount_usd::float AS "amountUsd", p.min_deposit_usd::float AS "minDepositUsd",
              p.wagering_multiple::float AS "wageringMultiple", p.valid_days AS "validDays", p.terms_version AS "termsVersion", p.terms, p.active, p.family,
              (SELECT count(*)::int FROM bonus_grant g WHERE g.promotion_code = p.code) AS grants,
              (SELECT count(*)::int FROM bonus_grant g WHERE g.promotion_code = p.code AND g.status = 'completed') AS completed
         FROM promotion p ORDER BY p.active DESC, p.code`,
    );
  }

  async createPromotion(actor: Actor, p: { code: string; name: string; kind: string; matchPct: number | null; amountUsd: number; minDepositUsd: number; wageringMultiple: number; validDays: number; terms: string }) {
    return this.db.tx(async (c) => {
      const version = new Date().toISOString().slice(0, 10);
      try {
        await c.query(
          `INSERT INTO promotion (code, name, kind, match_pct, amount_usd, min_deposit_usd, wagering_multiple, valid_days, terms_version, terms, family)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $1)`,
          [p.code, p.name, p.kind, p.matchPct, p.amountUsd, p.minDepositUsd, p.wageringMultiple, p.validDays, version, p.terms]);
      } catch (e) {
        if ((e as { code?: string }).code === '23505') throw new ConflictException({ message: 'That code already exists', field: 'code' });
        throw e;
      }
      await this.audit.log({ actorId: actor.id, action: 'promotion.create', targetType: 'promotion', targetId: p.code, ip: actor.ip, details: { ...p } }, c);
      return { code: p.code };
    });
  }

  async setPromotionActive(actor: Actor, code: string, active: boolean) {
    return this.db.tx(async (c) => {
      const { rows } = await c.query('UPDATE promotion SET active = $2 WHERE code = $1 RETURNING code', [code, active]);
      if (!rows[0]) throw new NotFoundException('Promotion not found');
      await this.audit.log({ actorId: actor.id, action: active ? 'promotion.activate' : 'promotion.deactivate', targetType: 'promotion', targetId: code, ip: actor.ip }, c);
      return { code, active };
    });
  }

  // ------------------------------------------------------------------ games
  async games() {
    const games = await this.db.query(
      `SELECT g.code, g.name, g.kind, g.house_edge::float AS "houseEdge", g.enabled,
              (SELECT count(*)::int FROM game_round r WHERE r.game_code = g.code AND r.created_at > now() - interval '24 hours') AS "rounds24h"
         FROM game g ORDER BY g.sort_order`);
    const limits = await this.db.query(
      `SELECT l.currency_code AS currency, c.display_code AS "displayCode", c.decimals, l.min_bet::text AS "minBet", l.max_bet::text AS "maxBet", l.max_payout::text AS "maxPayout"
         FROM bet_limit l JOIN currency c ON c.code = l.currency_code ORDER BY l.currency_code`);
    return { games, limits };
  }

  async setGameEnabled(actor: Actor, code: string, enabled: boolean) {
    return this.db.tx(async (c) => {
      const { rows } = await c.query('UPDATE game SET enabled = $2 WHERE code = $1 RETURNING code', [code, enabled]);
      if (!rows[0]) throw new NotFoundException('Game not found');
      await this.audit.log({ actorId: actor.id, action: enabled ? 'game.enable' : 'game.disable', targetType: 'game', targetId: code, ip: actor.ip }, c);
      return { code, enabled };
    });
  }

  async setLimits(actor: Actor, currency: string, l: { minBet: string; maxBet: string; maxPayout: string }) {
    const cur = await this.db.one<{ decimals: number }>('SELECT decimals FROM currency WHERE code = $1', [currency]);
    if (!cur) throw new NotFoundException('Currency not found');
    let min: bigint, max: bigint, pay: bigint;
    try { [min, max, pay] = [l.minBet, l.maxBet, l.maxPayout].map((v) => toMinor(v, cur.decimals)) as [bigint, bigint, bigint]; }
    catch { throw new BadRequestException(`Use at most ${cur.decimals} decimals`); }
    if (min <= 0n) throw new BadRequestException({ message: 'Minimum bet must be above zero', field: 'minBet' });
    if (max < min) throw new BadRequestException({ message: 'Maximum bet must be at least the minimum', field: 'maxBet' });
    if (pay < max) throw new BadRequestException({ message: 'Maximum win must be at least the maximum bet', field: 'maxPayout' });
    return this.db.tx(async (c) => {
      const before = (await c.query('SELECT min_bet::text, max_bet::text, max_payout::text FROM bet_limit WHERE currency_code = $1 FOR UPDATE', [currency])).rows[0];
      await c.query(
        `INSERT INTO bet_limit (currency_code, min_bet, max_bet, max_payout) VALUES ($1, $2, $3, $4)
         ON CONFLICT (currency_code) DO UPDATE SET min_bet = $2, max_bet = $3, max_payout = $4`,
        [currency, min.toString(), max.toString(), pay.toString()]);
      await this.audit.log({ actorId: actor.id, action: 'game.limits', targetType: 'currency', targetId: currency, ip: actor.ip,
        details: { before: before ?? null, after: { min_bet: min.toString(), max_bet: max.toString(), max_payout: pay.toString() } } }, c);
      return { currency, minBet: min.toString(), maxBet: max.toString(), maxPayout: pay.toString() };
    });
  }

  // ------------------------------------------------------------------ staff
  async staff() {
    return this.db.query(
      `SELECT u.id, u.email, array_agg(r.role_code ORDER BY r.role_code) AS roles,
              EXISTS (SELECT 1 FROM totp_secret t WHERE t.user_id = u.id AND t.confirmed_at IS NOT NULL) AS "twoFactor",
              (SELECT max(last_used_at) FROM admin_session s WHERE s.user_id = u.id) AS "lastSeenAt"
         FROM user_role r JOIN app_user u ON u.id = r.user_id GROUP BY u.id ORDER BY u.email`);
  }

  async changeRole(actor: Actor, email: string, role: string, grant: boolean) {
    return this.db.tx(async (c) => {
      const u = (await c.query<{ id: string }>('SELECT id FROM app_user WHERE email = $1', [email])).rows[0];
      if (!u) throw new NotFoundException({ message: 'No account with that email', field: 'email' });
      if (!grant && u.id === actor.id && role === 'super_admin') throw new ForbiddenException('You cannot remove your own super admin role');
      if (grant) {
        const r = await c.query('INSERT INTO user_role (user_id, role_code, granted_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING user_id', [u.id, role, actor.id]);
        if (!r.rows[0]) throw new ConflictException('They already have that role');
      } else {
        const r = await c.query('DELETE FROM user_role WHERE user_id = $1 AND role_code = $2 RETURNING user_id', [u.id, role]);
        if (!r.rows[0]) throw new ConflictException('They do not have that role');
        const left = await c.query('SELECT 1 FROM user_role WHERE user_id = $1', [u.id]);
        if (!left.rowCount) await c.query('UPDATE admin_session SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [u.id]);
      }
      await this.audit.log({ actorId: actor.id, action: grant ? 'role.grant' : 'role.revoke', targetType: 'user', targetId: u.id, ip: actor.ip, details: { email, role } }, c);
      return { email, role, granted: grant };
    });
  }
}
