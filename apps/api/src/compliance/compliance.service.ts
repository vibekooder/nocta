import { fromMinor } from '@nocta/contracts';
import { ENV, type Env } from '../config/env.js';
import { realMoneyBlockers } from '../config/real-money.js';
import { SepoliaWatcherService } from '../chain/sepolia-watcher.service.js';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../admin/audit.service.js';
import { DbService } from '../db/db.service.js';

interface Actor { id: string; ip: string | null }

/** RFC 4180 CSV. Cells that start with = + - @ are prefixed so spreadsheets do not run them as formulas. */
export function toCsv(header: string[], rows: unknown[][]): string {
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? '' : v instanceof Date ? v.toISOString() : String(v);
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

const DAY = 86_400_000;

/**
 * Real-money readiness without real money: the outside approvals a launch would need, the
 * jurisdiction rules, and the reports a regulator usually asks for.
 */
@Injectable()
export class ComplianceService {
  constructor(private readonly db: DbService, private readonly audit: AuditService, private readonly sepolia: SepoliaWatcherService, @Inject(ENV) private readonly env: Env) {}

  async readiness() {
    const gates = await this.db.query<{ code: string; title: string; status: string }>(
      `SELECT g.code, g.title, g.description, g.owner, g.status, g.evidence, g.updated_at AS "updatedAt", u.email AS "updatedBy"
         FROM compliance_gate g LEFT JOIN app_user u ON u.id = g.updated_by ORDER BY g.sort`);
    const met = gates.filter((g) => g.status === 'met').length;
    // Even with every gate met this build stays a sandbox: PLATFORM_MODE only accepts "sandbox"
    // and mainnet networks cannot be stored. Going live needs a separate, reviewed release.
    return { mode: 'sandbox', realMoney: false, met, total: gates.length, gates, blockers: realMoneyBlockers(this.env, gates), testnets: [await this.sepolia.status()] };
  }

  async setGate(actor: Actor, code: string, status: string, evidence?: string) {
    return this.db.tx(async (c) => {
      const before = (await c.query<{ status: string }>('SELECT status FROM compliance_gate WHERE code = $1 FOR UPDATE', [code])).rows[0];
      if (!before) throw new NotFoundException('Gate not found');
      await c.query('UPDATE compliance_gate SET status = $2, evidence = $3, updated_by = $4, updated_at = now() WHERE code = $1',
        [code, status, evidence?.trim() || null, actor.id]);
      await this.audit.log({ actorId: actor.id, action: 'compliance.gate', targetType: 'compliance_gate', targetId: code, ip: actor.ip,
        details: { from: before.status, to: status, evidence: evidence ?? null } }, c);
      return { code, status };
    });
  }

  async jurisdictions() {
    return this.db.query(
      `SELECT j.country_code AS country, j.allowed, j.min_age AS "minAge", j.kyc_tier_to_deposit AS "kycTierToDeposit",
              j.kyc_tier_to_withdraw AS "kycTierToWithdraw", j.note,
              (SELECT count(*)::int FROM app_user u WHERE u.country_code = j.country_code) AS players
         FROM jurisdiction_rule j ORDER BY j.allowed, j.country_code`);
  }

  async setJurisdiction(actor: Actor, country: string, r: { allowed: boolean; minAge: number; kycTierToDeposit: number; kycTierToWithdraw: number; note?: string }) {
    if (!/^[A-Z]{2}$/.test(country)) throw new BadRequestException({ message: 'Use a two-letter country code', field: 'country' });
    return this.db.tx(async (c) => {
      const before = (await c.query('SELECT allowed, min_age, kyc_tier_to_deposit, kyc_tier_to_withdraw, note FROM jurisdiction_rule WHERE country_code = $1 FOR UPDATE', [country])).rows[0] ?? null;
      await c.query(
        `INSERT INTO jurisdiction_rule (country_code, allowed, min_age, kyc_tier_to_deposit, kyc_tier_to_withdraw, note) VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (country_code) DO UPDATE SET allowed = $2, min_age = $3, kyc_tier_to_deposit = $4, kyc_tier_to_withdraw = $5, note = $6`,
        [country, r.allowed, r.minAge, r.kycTierToDeposit, r.kycTierToWithdraw, r.note?.trim() || null]);
      const players = (await c.query<{ n: number }>('SELECT count(*)::int AS n FROM app_user WHERE country_code = $1', [country])).rows[0]!.n;
      await this.audit.log({ actorId: actor.id, action: 'compliance.jurisdiction', targetType: 'country', targetId: country, ip: actor.ip,
        details: { before, after: r, playersAffected: players } }, c);
      return { country, ...r, players };
    });
  }

  /** Report as CSV. Dates are UTC days; the range is capped at 366 days. */
  async report(kind: string, fromIso?: string, toIso?: string, thresholdUsd = 1000): Promise<{ filename: string; csv: string }> {
    const to = toIso ? new Date(`${toIso}T00:00:00Z`) : new Date(Math.ceil(Date.now() / DAY) * DAY);
    const from = fromIso ? new Date(`${fromIso}T00:00:00Z`) : new Date(to.getTime() - 30 * DAY);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) throw new BadRequestException('Use from and to as YYYY-MM-DD, with from before to');
    if (to.getTime() - from.getTime() > 366 * DAY) throw new BadRequestException('Reports cover at most 366 days');
    const range = `${from.toISOString().slice(0, 10)}_${to.toISOString().slice(0, 10)}`;

    if (kind === 'daily-ggr') {
      const rows = await this.db.query<{ day: string; currency: string; decimals: number; rounds: number; players: number; staked: string; paid: string; rewards: string }>(
        `WITH days AS (SELECT d::date AS day FROM generate_series($1::timestamptz, $2::timestamptz - interval '1 day', interval '1 day') d)
         SELECT to_char(days.day, 'YYYY-MM-DD') AS day, c.display_code AS currency, c.decimals,
                count(g.id)::int AS rounds, count(DISTINCT g.user_id)::int AS players,
                coalesce(sum(g.stake), 0)::text AS staked, coalesce(sum(g.payout), 0)::text AS paid,
                coalesce((SELECT sum(rc.amount) FROM reward_claim rc WHERE rc.currency_code = c.code AND rc.created_at >= days.day AND rc.created_at < days.day + 1), 0)::text AS rewards
           FROM days CROSS JOIN currency c
           LEFT JOIN game_round g ON g.currency_code = c.code AND g.status = 'settled' AND g.settled_at >= days.day AND g.settled_at < days.day + 1
          WHERE c.enabled GROUP BY days.day, c.code ORDER BY days.day, c.code`, [from, to]);
      return {
        filename: `raika-daily-ggr_${range}.csv`,
        csv: toCsv(['date_utc', 'currency', 'rounds', 'players', 'staked', 'paid_out', 'ggr', 'rewards_paid', 'ngr_after_rewards'],
          rows.map((r) => {
            const ggr = BigInt(r.staked) - BigInt(r.paid);
            return [r.day, r.currency, r.rounds, r.players, fromMinor(r.staked, r.decimals), fromMinor(r.paid, r.decimals), fromMinor(ggr, r.decimals),
              fromMinor(r.rewards, r.decimals), fromMinor(ggr - BigInt(r.rewards), r.decimals)];
          })),
      };
    }
    if (kind === 'large-transactions') {
      const rows = await this.db.query<{ at: Date; kind: string; id: string; email: string; country: string; kyc: number; currency: string; decimals: number; amount: string; usd: string; status: string; address: string | null }>(
        `SELECT * FROM (
           SELECT d.detected_at AS at, 'deposit' AS kind, d.id::text, u.email, u.country_code AS country, u.kyc_tier AS kyc, c.display_code AS currency, c.decimals,
                  d.amount::text, round((d.amount / power(10::numeric, c.decimals) * c.usd_rate)::numeric, 2)::text AS usd, d.status, NULL AS address
             FROM chain_deposit d JOIN app_user u ON u.id = d.user_id JOIN currency c ON c.code = d.currency_code
            WHERE d.detected_at >= $1 AND d.detected_at < $2
           UNION ALL
           SELECT w.created_at, 'withdrawal', w.id::text, u.email, u.country_code, u.kyc_tier, c.display_code, c.decimals,
                  w.amount::text, round((w.amount / power(10::numeric, c.decimals) * c.usd_rate)::numeric, 2)::text, w.status, w.to_address
             FROM withdrawal_request w JOIN app_user u ON u.id = w.user_id JOIN currency c ON c.code = w.currency_code
            WHERE w.created_at >= $1 AND w.created_at < $2
         ) t WHERE t.usd::numeric >= $3 ORDER BY t.at`, [from, to, thresholdUsd]);
      return {
        filename: `raika-large-transactions-${thresholdUsd}usd_${range}.csv`,
        csv: toCsv(['time_utc', 'type', 'id', 'player_email', 'country', 'kyc_tier', 'currency', 'amount', 'usd_value', 'status', 'destination_address'],
          rows.map((r) => [r.at, r.kind, r.id, r.email, r.country, r.kyc, r.currency, fromMinor(r.amount, r.decimals), r.usd, r.status, r.address])),
      };
    }
    if (kind === 'self-exclusions') {
      const rows = await this.db.query<{ email: string; country: string; kind: string; starts_at: Date; ends_at: Date | null; reason: string | null }>(
        `SELECT u.email, u.country_code AS country, x.kind, x.starts_at, x.ends_at, x.reason
           FROM rg_exclusion x JOIN app_user u ON u.id = x.user_id
          WHERE x.starts_at < $2 AND (x.ends_at IS NULL OR x.ends_at >= $1) ORDER BY x.starts_at`, [from, to]);
      return {
        filename: `raika-self-exclusions_${range}.csv`,
        csv: toCsv(['player_email', 'country', 'type', 'starts_utc', 'ends_utc', 'reason'],
          rows.map((r) => [r.email, r.country, r.kind, r.starts_at, r.ends_at ?? 'permanent', r.reason])),
      };
    }
    if (kind === 'rg-limits') {
      const rows = await this.db.query<{ email: string; kind: string; period: string; currency: string | null; decimals: number | null; amount: string; created_at: Date; effective_at: Date; superseded_at: Date | null }>(
        `SELECT u.email, l.kind, l.period, c.display_code AS currency, c.decimals, l.amount::text, l.created_at, l.effective_at, l.superseded_at
           FROM rg_limit l JOIN app_user u ON u.id = l.user_id LEFT JOIN currency c ON c.code = l.currency_code
          WHERE l.created_at >= $1 AND l.created_at < $2 ORDER BY l.created_at`, [from, to]);
      return {
        filename: `raika-rg-limits_${range}.csv`,
        csv: toCsv(['player_email', 'limit', 'period', 'currency', 'amount', 'set_utc', 'effective_utc', 'replaced_utc'],
          rows.map((r) => [r.email, r.kind, r.period, r.currency, r.decimals === null ? r.amount : fromMinor(r.amount, r.decimals), r.created_at, r.effective_at, r.superseded_at])),
      };
    }
    throw new NotFoundException('Unknown report');
  }
}
