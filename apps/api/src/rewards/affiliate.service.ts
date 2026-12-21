import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { sha256 } from '../auth/crypto.js';
import { DbService, type Queryable } from '../db/db.service.js';
import { LedgerService } from '../ledger/ledger.service.js';

/**
 * Revenue-share affiliates. Commission is a share of the lifetime net gaming revenue (stakes minus
 * payouts, minus the bonuses, cashback, rakeback and level-up rewards those players received) of the
 * players an affiliate referred, less what was already paid. Negative months therefore carry over.
 */
@Injectable()
export class AffiliateService {
  constructor(private readonly db: DbService, private readonly ledger: LedgerService) {}

  async become(userId: string, code?: string) {
    const u = await this.db.one<{ email_verified_at: Date | null; status: string }>('SELECT email_verified_at, status FROM app_user WHERE id = $1', [userId]);
    if (u?.status !== 'active' || !u.email_verified_at) throw new ForbiddenException('Verify your email to join the affiliate programme.');
    const chosen = code ?? randomBytes(6).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8).padEnd(8, '7');
    try {
      await this.db.query('INSERT INTO affiliate (user_id, code) VALUES ($1, $2)', [userId, chosen]);
    } catch (e) {
      const err = e as { code?: string; constraint?: string };
      if (err.code === '23505' && err.constraint === 'affiliate_pkey') throw new ConflictException('You are already an affiliate');
      if (err.code === '23505') throw new ConflictException({ message: 'That code is taken. Try another.', field: 'code' });
      throw e;
    }
    return this.stats(userId);
  }

  async click(code: string, ip: string | null) {
    const a = await this.db.one<{ user_id: string }>('SELECT user_id FROM affiliate WHERE code = $1', [code.toLowerCase()]);
    if (!a) throw new NotFoundException('Unknown referral code');
    await this.db.query('INSERT INTO referral_click (affiliate_id, ip_hash) VALUES ($1, $2)', [a.user_id, ip ? sha256(`ref:${ip}`) : null]);
    return { ok: true };
  }

  /**
   * Attributes a new player to the affiliate whose code they signed up with. Refused when the new
   * account was created from a browser the affiliate has signed in with (self-referral); a shared
   * IP address is flagged for review but still attributed.
   */
  async attribute(userId: string, code: string, ip: string | null, deviceCookie: string | undefined) {
    const a = await this.db.one<{ user_id: string }>('SELECT user_id FROM affiliate WHERE code = $1', [code.toLowerCase()]);
    if (!a || a.user_id === userId) return { attributed: false };
    if (deviceCookie) {
      const same = await this.db.one('SELECT 1 FROM device WHERE user_id = $1 AND fingerprint_hash = $2', [a.user_id, sha256(deviceCookie)]);
      if (same) {
        await this.db.query(`INSERT INTO fraud_flag (user_id, kind, detail) VALUES ($1, 'self_referral_device', $2)`, [userId, { affiliate: a.user_id }]);
        return { attributed: false };
      }
    }
    if (ip) {
      const sameIp = await this.db.one('SELECT 1 FROM device WHERE user_id = $1 AND last_ip = $2', [a.user_id, ip]);
      if (sameIp) await this.db.query(`INSERT INTO fraud_flag (user_id, kind, detail) VALUES ($1, 'referral_same_ip', $2)`, [userId, { affiliate: a.user_id }]);
    }
    await this.db.query('INSERT INTO referral_attribution (user_id, affiliate_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [userId, a.user_id]);
    return { attributed: true };
  }

  private async earnings(affiliateId: string, pct: number, c: Queryable = this.db.pool) {
    return (await this.db.query<{ currency: string; display_code: string; decimals: number; ggr: string; cost: string; paid: string; players: number }>(
      `WITH refs AS (SELECT user_id FROM referral_attribution WHERE affiliate_id = $1)
       SELECT cur.code AS currency, cur.display_code, cur.decimals,
              coalesce((SELECT sum(stake - payout) FROM game_round r WHERE r.user_id IN (SELECT user_id FROM refs) AND r.currency_code = cur.code AND r.status = 'settled'), 0)::text AS ggr,
              (coalesce((SELECT sum(amount) FROM reward_claim rc WHERE rc.user_id IN (SELECT user_id FROM refs) AND rc.currency_code = cur.code), 0)
               + coalesce((SELECT sum(amount) FROM bonus_grant g WHERE g.user_id IN (SELECT user_id FROM refs) AND g.currency_code = cur.code AND g.status = 'completed'), 0))::text AS cost,
              coalesce((SELECT sum(amount) FROM affiliate_payout p WHERE p.affiliate_id = $1 AND p.currency_code = cur.code), 0)::text AS paid,
              (SELECT count(DISTINCT r.user_id)::int FROM game_round r WHERE r.user_id IN (SELECT user_id FROM refs) AND r.currency_code = cur.code) AS players
         FROM currency cur WHERE cur.enabled ORDER BY cur.code`, [affiliateId], c,
    )).map((r) => {
      const ngr = BigInt(r.ggr) - BigInt(r.cost);
      const earned = ngr > 0n ? (ngr * BigInt(Math.round(pct * 100))) / 10000n : 0n;
      const due = earned - BigInt(r.paid);
      return {
        currency: r.currency, displayCode: r.display_code, decimals: r.decimals, activePlayers: r.players,
        ggr: r.ggr, cost: r.cost, ngr: ngr.toString(), earned: earned.toString(), paid: r.paid, due: (due > 0n ? due : 0n).toString(),
      };
    });
  }

  async stats(userId: string) {
    const a = await this.db.one<{ code: string; commission_pct: string; created_at: Date }>('SELECT code, commission_pct::text, created_at FROM affiliate WHERE user_id = $1', [userId]);
    if (!a) return { affiliate: null };
    const counts = await this.db.one<{ clicks: number; clicks30: number; referrals: number }>(
      `SELECT (SELECT count(*)::int FROM referral_click WHERE affiliate_id = $1) AS clicks,
              (SELECT count(*)::int FROM referral_click WHERE affiliate_id = $1 AND created_at > now() - interval '30 days') AS clicks30,
              (SELECT count(*)::int FROM referral_attribution WHERE affiliate_id = $1) AS referrals`, [userId],
    );
    return {
      affiliate: { code: a.code, commissionPct: Number(a.commission_pct), createdAt: a.created_at, ...counts! },
      earnings: await this.earnings(userId, Number(a.commission_pct)),
    };
  }

  async claim(userId: string, currency: string) {
    return this.db.tx(async (c) => {
      const { rows } = await c.query<{ commission_pct: string }>('SELECT commission_pct::text FROM affiliate WHERE user_id = $1 FOR UPDATE', [userId]);
      if (!rows[0]) throw new NotFoundException('Join the affiliate programme first');
      const row = (await this.earnings(userId, Number(rows[0].commission_pct), c)).find((e) => e.currency === currency);
      if (!row) throw new BadRequestException({ message: 'Unknown currency', field: 'currency' });
      const due = BigInt(row.due);
      if (due <= 0n) throw new ConflictException('No commission is due in this currency yet');
      const house = await this.ledger.houseAccount(c, 'house_bankroll', currency);
      const payable = await this.ledger.houseAccount(c, 'affiliate_payable', currency);
      const user = await this.ledger.userAccount(c, userId, 'user_available', currency);
      await this.ledger.post(c, { kind: 'affiliate_accrual', legs: [{ accountId: house, amount: -due }, { accountId: payable, amount: due }], referenceType: 'affiliate', referenceId: userId, memo: 'Commission accrued', createdBy: userId });
      const tx = await this.ledger.post(c, { kind: 'affiliate_commission', legs: [{ accountId: payable, amount: -due }, { accountId: user, amount: due }], referenceType: 'affiliate', referenceId: userId, memo: 'Commission paid', createdBy: userId });
      await c.query('INSERT INTO affiliate_payout (affiliate_id, currency_code, amount, ngr_basis, ledger_transaction_id) VALUES ($1, $2, $3, $4, $5)',
        [userId, currency, due.toString(), row.ngr, tx]);
      return { currency, amount: due.toString() };
    });
  }
}
