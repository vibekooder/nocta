import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import { DbService, type Queryable } from '../db/db.service.js';
import { LedgerService } from '../ledger/ledger.service.js';
import { RgService } from '../rg/rg.service.js';
import { RewardsService } from './rewards.service.js';

interface Promo {
  code: string; name: string; kind: 'no_deposit' | 'deposit_match'; match_pct: string | null; amount_usd: string; min_deposit_usd: string;
  wagering_multiple: string; valid_days: number; terms_version: string; terms: string;
}
interface Grant {
  id: string; user_id: string; currency_code: string; amount: string; wagering_required: string; wagered: string; status: string;
}
const NO_DEPOSIT_CURRENCY = 'USDT';
const MATCH_WINDOW = '24 hours';

/**
 * Bonuses are credited to the player's bonus balance, which cannot be bet or withdrawn. Real-money
 * wagers in the bonus currency count toward the requirement (weighted per game); once it is met the
 * bonus moves to the available balance. Unmet bonuses expire, or can be forfeited.
 */
@Injectable()
export class BonusService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Bonus');
  private timer?: NodeJS.Timeout;

  constructor(private readonly db: DbService, private readonly ledger: LedgerService, private readonly rewards: RewardsService, private readonly rg: RgService, @Inject(ENV) private readonly env: Env) {}

  onModuleInit() {
    if (this.env.BONUS_SWEEP_MS > 0) this.timer = setInterval(() => void this.expireDue().catch((e) => this.log.error(e)), this.env.BONUS_SWEEP_MS);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async promotions() {
    return (await this.db.query<Promo & { ends_at: Date | null }>(
      `SELECT code, name, kind, match_pct::text, amount_usd::text, min_deposit_usd::text, wagering_multiple::text, valid_days, terms_version, terms, ends_at
         FROM promotion WHERE active AND starts_at <= now() AND (ends_at IS NULL OR ends_at > now()) ORDER BY code`,
    )).map((p) => ({
      code: p.code, name: p.name, kind: p.kind, matchPct: p.match_pct === null ? null : Number(p.match_pct), amountUsd: Number(p.amount_usd),
      minDepositUsd: Number(p.min_deposit_usd), wageringMultiple: Number(p.wagering_multiple), validDays: p.valid_days, termsVersion: p.terms_version, terms: p.terms, endsAt: p.ends_at,
    }));
  }

  async grants(userId: string) {
    await this.expireDue(userId);
    return this.db.query(
      `SELECT g.id, g.promotion_code AS "promotionCode", p.name, g.currency_code AS currency, c.display_code AS "displayCode", c.decimals,
              g.amount::text, g.wagering_required::text AS "wageringRequired", g.wagered::text, g.status, g.terms, g.terms_version AS "termsVersion",
              g.expires_at AS "expiresAt", g.created_at AS "createdAt", g.closed_at AS "closedAt"
         FROM bonus_grant g JOIN promotion p ON p.code = g.promotion_code JOIN currency c ON c.code = g.currency_code
        WHERE g.user_id = $1 ORDER BY g.created_at DESC`, [userId],
    );
  }

  async activate(userId: string, code: string) {
    const promo = await this.db.one<Promo>(
      `SELECT code, name, kind, match_pct::text, amount_usd::text, min_deposit_usd::text, wagering_multiple::text, valid_days, terms_version, terms
         FROM promotion WHERE code = $1 AND active AND starts_at <= now() AND (ends_at IS NULL OR ends_at > now())`, [code.toUpperCase()],
    );
    if (!promo) throw new NotFoundException({ message: 'That promotion code is not valid', field: 'code' });
    const u = await this.db.one<{ status: string; email_verified_at: Date | null }>('SELECT status, email_verified_at FROM app_user WHERE id = $1', [userId]);
    if (u?.status !== 'active') throw new ForbiddenException('Bonuses are not available on this account.');
    if (!u.email_verified_at) throw new ForbiddenException('Verify your email before claiming a bonus.');
    if (await this.rg.exclusion(userId)) throw new ForbiddenException({ message: 'Bonuses are not available during a break or self-exclusion.', code: 'rg_excluded' });

    // One per device: another account that has used one of this player's devices already claimed it.
    const shared = await this.db.one<{ user_id: string }>(
      `SELECT g.user_id FROM bonus_grant g
         JOIN device d2 ON d2.user_id = g.user_id
         JOIN device d1 ON d1.fingerprint_hash = d2.fingerprint_hash AND d1.user_id = $1
         JOIN promotion p ON p.code = g.promotion_code
        WHERE p.family = (SELECT family FROM promotion WHERE code = $2) AND g.user_id <> $1 LIMIT 1`, [userId, promo.code],
    );
    if (shared) {
      await this.db.query(`INSERT INTO fraud_flag (user_id, kind, detail) VALUES ($1, 'bonus_shared_device', $2)`, [userId, { promotion: promo.code, otherUser: shared.user_id }]);
      throw new ForbiddenException({ message: 'This offer was already claimed on this device.', field: 'code' });
    }

    return this.db.tx(async (c) => {
      await c.query('SELECT 1 FROM app_user WHERE id = $1 FOR UPDATE', [userId]);
      const used = await c.query(
        `SELECT 1 FROM bonus_grant g JOIN promotion p ON p.code = g.promotion_code
          WHERE g.user_id = $1 AND p.family = (SELECT family FROM promotion WHERE code = $2)`, [userId, promo.code]);
      if (used.rowCount) throw new ConflictException({ message: 'You have already used this offer', field: 'code' });

      let currency = NO_DEPOSIT_CURRENCY;
      let amount: bigint;
      let depositId: string | null = null;
      if (promo.kind === 'no_deposit') {
        const cur = await this.currency(c, currency);
        amount = this.rewards.usdToMinor(Number(promo.amount_usd), cur);
      } else {
        const dep = await c.query<{ id: string; currency_code: string; amount: string; decimals: number; usd_rate: string }>(
          `SELECT d.id, d.currency_code, d.amount::text, c.decimals, c.usd_rate::text FROM chain_deposit d JOIN currency c ON c.code = d.currency_code
            WHERE d.user_id = $1 AND d.status = 'credited' AND d.credited_at > now() - $2::interval
              AND NOT EXISTS (SELECT 1 FROM bonus_grant g WHERE g.deposit_id = d.id)
            ORDER BY d.credited_at DESC LIMIT 1`, [userId, MATCH_WINDOW],
        );
        const d = dep.rows[0];
        if (!d) throw new BadRequestException({ message: 'This offer matches a deposit credited in the last 24 hours. Make a deposit first.', field: 'code' });
        const minDep = this.rewards.usdToMinor(Number(promo.min_deposit_usd), d);
        if (BigInt(d.amount) < minDep) throw new BadRequestException({ message: `Your last deposit is below the ${promo.min_deposit_usd} USD minimum for this offer.`, field: 'code' });
        const cap = this.rewards.usdToMinor(Number(promo.amount_usd), d);
        const match = (BigInt(d.amount) * BigInt(Math.round(Number(promo.match_pct) * 100))) / 10000n;
        amount = match < cap ? match : cap;
        currency = d.currency_code;
        depositId = d.id;
      }
      const required = (amount * BigInt(Math.round(Number(promo.wagering_multiple) * 100))) / 100n;
      const bonus = await this.ledger.userAccount(c, userId, 'user_bonus', currency);
      const expense = await this.ledger.houseAccount(c, 'promotions_expense', currency);
      const tx = await this.ledger.post(c, {
        kind: 'bonus', legs: [{ accountId: expense, amount: -amount }, { accountId: bonus, amount }],
        referenceType: 'bonus_grant', memo: `${promo.name} (${promo.code})`, createdBy: userId,
      });
      const { rows } = await c.query<Grant & { expires_at: Date }>(
        `INSERT INTO bonus_grant (user_id, promotion_code, currency_code, amount, wagering_required, deposit_id, terms_version, terms, expires_at, grant_transaction_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now() + make_interval(days => $9), $10) RETURNING *`,
        [userId, promo.code, currency, amount.toString(), required.toString(), depositId, promo.terms_version, promo.terms, promo.valid_days, tx],
      );
      const grant = rows[0]!;
      if (required === 0n) await this.close(c, grant, 'completed');
      return { id: grant.id, promotionCode: promo.code, currency, amount: amount.toString(), wageringRequired: required.toString(), expiresAt: grant.expires_at, status: required === 0n ? 'completed' : 'active' };
    });
  }

  private async currency(c: Queryable, code: string) {
    const r = await c.query<{ decimals: number; usd_rate: string }>('SELECT decimals, usd_rate::text FROM currency WHERE code = $1', [code]);
    return r.rows[0]!;
  }

  /** Called by the game engine inside every bet's transaction. */
  async recordWager(c: Queryable, userId: string, currency: string, stake: bigint, game: string) {
    const w = await c.query<{ wagering_weight: string }>('SELECT wagering_weight::text FROM game WHERE code = $1', [game]);
    const counted = (stake * BigInt(Math.round(Number(w.rows[0]?.wagering_weight ?? 1) * 100))) / 100n;
    if (counted <= 0n) return;
    const { rows } = await c.query<Grant>(
      `UPDATE bonus_grant SET wagered = wagered + $4
        WHERE user_id = $1 AND currency_code = $2 AND status = 'active' AND expires_at > $3 RETURNING *`,
      [userId, currency, new Date(), counted.toString()],
    );
    for (const g of rows) if (BigInt(g.wagered) >= BigInt(g.wagering_required)) await this.close(c, g, 'completed');
  }

  private async close(c: Queryable, g: Grant, status: 'completed' | 'forfeited' | 'expired') {
    const bonus = await this.ledger.userAccount(c, g.user_id, 'user_bonus', g.currency_code);
    const target = status === 'completed'
      ? await this.ledger.userAccount(c, g.user_id, 'user_available', g.currency_code)
      : await this.ledger.houseAccount(c, 'promotions_expense', g.currency_code);
    const amount = BigInt(g.amount);
    const tx = await this.ledger.post(c, {
      kind: status === 'completed' ? 'bonus_conversion' : 'bonus_forfeit',
      legs: [{ accountId: bonus, amount: -amount }, { accountId: target, amount }],
      referenceType: 'bonus_grant', referenceId: g.id, memo: `Bonus ${status}`, createdBy: g.user_id,
    });
    await c.query('UPDATE bonus_grant SET status = $2, closed_at = now(), close_transaction_id = $3 WHERE id = $1', [g.id, status, tx]);
  }

  async forfeit(userId: string, id: string) {
    return this.db.tx(async (c) => {
      const { rows } = await c.query<Grant>('SELECT * FROM bonus_grant WHERE id = $1 AND user_id = $2 FOR UPDATE', [id, userId]);
      if (!rows[0]) throw new NotFoundException('Bonus not found');
      if (rows[0].status !== 'active') throw new ConflictException('This bonus is no longer active');
      await this.close(c, rows[0], 'forfeited');
      return { ok: true };
    });
  }

  /** Expires unmet bonuses past their deadline (for one player, or everyone). */
  async expireDue(userId?: string) {
    await this.db.tx(async (c) => {
      const { rows } = await c.query<Grant>(
        `SELECT * FROM bonus_grant WHERE status = 'active' AND expires_at <= now() AND ($1::uuid IS NULL OR user_id = $1) FOR UPDATE SKIP LOCKED`, [userId ?? null],
      );
      for (const g of rows) await this.close(c, g, 'expired');
    });
  }
}
