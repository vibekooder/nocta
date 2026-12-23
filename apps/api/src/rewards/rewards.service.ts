import { fromMinor } from '@nocta/contracts';
import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { DbService, type Queryable } from '../db/db.service.js';
import { LedgerService } from '../ledger/ledger.service.js';

export interface Tier { level: number; name: string; minWagerUsd: number; rakebackPct: number; cashbackPct: number; levelUpUsd: number }
const CASHBACK_WINDOW = '7 days';
const LEVEL_UP_CURRENCY = 'USDT';

/**
 * VIP progress and the rewards it earns. Rakeback returns a share of the house edge on every
 * wager; cashback returns a share of net losses over the last 7 days; level-up rewards are paid
 * once per tier. Amounts are always recomputed on the server from game rounds at claim time.
 */
@Injectable()
export class RewardsService {
  constructor(private readonly db: DbService, private readonly ledger: LedgerService) {}

  async tiers(c: Queryable = this.db.pool): Promise<Tier[]> {
    const rows = await this.db.query<{ level: number; name: string; min_wager_usd: string; rakeback_pct: string; cashback_pct: string; level_up_usd: string }>(
      'SELECT level, name, min_wager_usd::text, rakeback_pct::text, cashback_pct::text, level_up_usd::text FROM vip_tier ORDER BY level', [], c,
    );
    return rows.map((r) => ({ level: r.level, name: r.name, minWagerUsd: Number(r.min_wager_usd), rakebackPct: Number(r.rakeback_pct), cashbackPct: Number(r.cashback_pct), levelUpUsd: Number(r.level_up_usd) }));
  }

  /** Lifetime wagered volume in USD equivalent, using the sandbox reference rates. */
  async wageredUsd(userId: string, c: Queryable = this.db.pool): Promise<number> {
    const r = await this.db.one<{ usd: string }>(
      `SELECT coalesce(sum(r.stake / power(10, cur.decimals) * cur.usd_rate), 0)::text AS usd
         FROM game_round r JOIN currency cur ON cur.code = r.currency_code WHERE r.user_id = $1`, [userId], c,
    );
    return Number(r!.usd);
  }

  async vip(userId: string, c: Queryable = this.db.pool) {
    const tiers = await this.tiers(c);
    const wagered = await this.wageredUsd(userId, c);
    const tier = [...tiers].reverse().find((t) => wagered >= t.minWagerUsd)!;
    const next = tiers.find((t) => t.level === tier.level + 1) ?? null;
    const progress = next ? Math.min(1, (wagered - tier.minWagerUsd) / (next.minWagerUsd - tier.minWagerUsd)) : 1;
    return { tier, next, wageredUsd: Math.floor(wagered * 100) / 100, progress, tiers };
  }

  private async lastEnd(c: Queryable, userId: string, kind: string, currency: string) {
    const r = await this.db.one<{ end: Date }>(
      'SELECT max(period_end) AS end FROM reward_claim WHERE user_id = $1 AND kind = $2 AND currency_code = $3', [userId, kind, currency], c,
    );
    return r?.end ?? null;
  }

  /** What each reward would pay right now, per currency. */
  async claimable(userId: string, c: Queryable = this.db.pool, cutoff = new Date()) {
    const { tier, tiers } = await this.vip(userId, c);
    const currencies = await this.db.query<{ code: string; decimals: number; display_code: string; usd_rate: string }>(
      'SELECT code, decimals, display_code, usd_rate::text FROM currency WHERE enabled ORDER BY code', [], c,
    );
    const out = [];
    for (const cur of currencies) {
      const rbSince = await this.lastEnd(c, userId, 'rakeback', cur.code);
      const theo = await this.db.one<{ v: string }>(
        `SELECT coalesce(floor(sum(stake * house_edge)), 0)::text AS v FROM game_round
          WHERE user_id = $1 AND currency_code = $2 AND created_at <= $3 AND ($4::timestamptz IS NULL OR created_at > $4)`,
        [userId, cur.code, cutoff, rbSince], c,
      );
      const rakeback = (BigInt(theo!.v) * BigInt(Math.round(tier.rakebackPct * 100))) / 10000n;

      const cbSince = await this.lastEnd(c, userId, 'cashback', cur.code);
      const net = await this.db.one<{ v: string }>(
        `SELECT coalesce(sum(stake - payout), 0)::text AS v FROM game_round
          WHERE user_id = $1 AND currency_code = $2 AND status = 'settled' AND created_at <= $3
            AND created_at > greatest(coalesce($4::timestamptz, '-infinity'), $3::timestamptz - $5::interval)`,
        [userId, cur.code, cutoff, cbSince, CASHBACK_WINDOW], c,
      );
      const loss = BigInt(net!.v);
      const cashback = loss > 0n ? (loss * BigInt(Math.round(tier.cashbackPct * 100))) / 10000n : 0n;
      out.push({ currency: cur.code, displayCode: cur.display_code, decimals: cur.decimals, rakeback: rakeback.toString(), cashback: cashback.toString(), netLoss: (loss > 0n ? loss : 0n).toString() });
    }
    const claimed = await this.db.query<{ tier_level: number }>("SELECT tier_level FROM reward_claim WHERE user_id = $1 AND kind = 'level_up'", [userId], c);
    const usdt = currencies.find((x) => x.code === LEVEL_UP_CURRENCY)!;
    const levelUps = tiers.filter((t) => t.level > 0 && t.level <= tier.level && t.levelUpUsd > 0 && !claimed.some((x) => x.tier_level === t.level))
      .map((t) => ({ level: t.level, name: t.name, currency: LEVEL_UP_CURRENCY, amount: this.usdToMinor(t.levelUpUsd, usdt).toString() }));
    return { tier, currencies: out, levelUps };
  }

  usdToMinor(usd: number, cur: { decimals: number; usd_rate: string }) {
    const cents = BigInt(Math.round(usd * 100));
    const rate = BigInt(Math.round(Number(cur.usd_rate) * 1e8));
    return (cents * 10n ** BigInt(cur.decimals) * 1_000_000n) / rate;
  }

  async claim(userId: string, kind: 'rakeback' | 'cashback' | 'level_up', currency?: string, level?: number) {
    return this.db.tx(async (c) => {
      // One claim at a time per player.
      const u = await c.query<{ status: string }>('SELECT status FROM app_user WHERE id = $1 FOR UPDATE', [userId]);
      if (u.rows[0]?.status !== 'active') throw new ForbiddenException('Rewards are not available on this account.');
      const cutoff = new Date();
      const state = await this.claimable(userId, c, cutoff);
      let amount: bigint;
      let cur: string;
      let rate: number | null = null;
      let tierLevel: number | null = state.tier.level;
      let since: Date | null = null;
      if (kind === 'level_up') {
        const lu = state.levelUps.find((x) => x.level === level);
        if (!lu) throw new BadRequestException('That level-up reward is not available');
        amount = BigInt(lu.amount); cur = lu.currency; tierLevel = lu.level;
      } else {
        const row = state.currencies.find((x) => x.currency === currency);
        if (!row) throw new BadRequestException({ message: 'Unknown currency', field: 'currency' });
        amount = BigInt(kind === 'rakeback' ? row.rakeback : row.cashback);
        cur = row.currency;
        rate = kind === 'rakeback' ? state.tier.rakebackPct : state.tier.cashbackPct;
        since = await this.lastEnd(c, userId, kind, cur);
        if (amount <= 0n) {
          throw new ConflictException(kind === 'cashback' && state.tier.cashbackPct === 0
            ? 'Cashback starts at Silver'
            : `Nothing to claim yet. ${kind === 'rakeback' ? 'Rakeback builds up as you play.' : 'Cashback covers net losses over the last 7 days.'}`);
        }
      }
      const user = await this.ledger.userAccount(c, userId, 'user_available', cur);
      const expense = await this.ledger.houseAccount(c, 'promotions_expense', cur);
      const tx = await this.ledger.post(c, {
        kind, legs: [{ accountId: expense, amount: -amount }, { accountId: user, amount }],
        referenceType: 'reward_claim', memo: kind === 'level_up' ? `Level-up reward: tier ${tierLevel}` : `${kind} at ${rate}%`, createdBy: userId,
      });
      const { rows } = await c.query<{ id: string; created_at: Date }>(
        `INSERT INTO reward_claim (user_id, kind, currency_code, amount, period_start, period_end, tier_level, rate_pct, ledger_transaction_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id, created_at`,
        [userId, kind, cur, amount.toString(), since, cutoff, tierLevel, rate, tx],
      );
      return { id: rows[0]!.id, kind, currency: cur, amount: amount.toString(), createdAt: rows[0]!.created_at };
    });
  }

  async history(userId: string) {
    return this.db.query(
      `SELECT r.id, r.kind, r.currency_code AS currency, c.display_code AS "displayCode", c.decimals, r.amount::text, r.rate_pct::float AS "ratePct",
              r.tier_level AS "tierLevel", r.note, r.created_at AS "createdAt"
         FROM reward_claim r JOIN currency c ON c.code = r.currency_code WHERE r.user_id = $1 ORDER BY r.created_at DESC LIMIT 50`, [userId],
    );
  }

  describe(amount: bigint, decimals: number) { return fromMinor(amount, decimals); }
}
