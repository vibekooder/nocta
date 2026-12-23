import { fromMinor, toMinor, type RgLimitInput } from '@nocta/contracts';
import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { AuthService } from '../auth/auth.service.js';
import { MailerService } from '../auth/mailer.service.js';
import { DbService, type Queryable } from '../db/db.service.js';

/** Rolling windows. Rolling (not calendar) windows cannot be reset by waiting for midnight. */
const WINDOW: Record<string, string> = { day: '24 hours', week: '7 days', month: '30 days' };
const INCREASE_DELAY_HOURS = 24;
const BREAK: Record<string, string | null> = {
  '24h': '24 hours', '7d': '7 days', '30d': '30 days', '6m': '6 months', '1y': '1 year', '5y': '5 years', permanent: null,
};

export interface LimitRow { kind: string; period: string; currency_code: string | null; amount: string | null; effective_at: Date }

export class RgBlocked extends ForbiddenException {
  constructor(message: string, code: 'rg_excluded' | 'rg_limit' | 'rg_session') { super({ message, code }); }
}

/**
 * Responsible-gambling controls. Tightening a limit applies at once; loosening or removing one
 * only applies after 24 hours. Breaks (cooling-off, self-exclusion) cannot be shortened.
 */
@Injectable()
export class RgService {
  constructor(private readonly db: DbService, private readonly auth: AuthService, private readonly mailer: MailerService) {}

  private async activeLimits(userId: string, c: Queryable = this.db.pool): Promise<LimitRow[]> {
    return this.db.query<LimitRow>(
      `SELECT DISTINCT ON (kind, period, coalesce(currency_code, '')) kind, period, currency_code, amount::text, effective_at
         FROM rg_limit WHERE user_id = $1 AND superseded_at IS NULL AND effective_at <= now()
        ORDER BY kind, period, coalesce(currency_code, ''), effective_at DESC, created_at DESC`, [userId], c,
    );
  }

  async exclusion(userId: string, c: Queryable = this.db.pool) {
    return this.db.one<{ kind: string; ends_at: Date | null; starts_at: Date }>(
      `SELECT kind, starts_at, ends_at FROM rg_exclusion WHERE user_id = $1 AND starts_at <= now() AND (ends_at IS NULL OR ends_at > now())
        ORDER BY ends_at DESC NULLS FIRST LIMIT 1`, [userId], c,
    );
  }

  private async decimals(currency: string): Promise<{ decimals: number; display: string }> {
    const r = await this.db.one<{ decimals: number; display_code: string }>('SELECT decimals, display_code FROM currency WHERE code = $1', [currency]);
    if (!r) throw new BadRequestException('Unknown currency');
    return { decimals: r.decimals, display: r.display_code };
  }

  async status(userId: string, sessionId: string) {
    const limits = await this.activeLimits(userId);
    const pending = await this.db.query<LimitRow>(
      `SELECT kind, period, currency_code, amount::text, effective_at FROM rg_limit
        WHERE user_id = $1 AND superseded_at IS NULL AND effective_at > now() ORDER BY effective_at`, [userId],
    );
    const usage = await this.db.query<{ currency: string; period: string; wagered: string; lost: string; deposited: string }>(
      `SELECT c.code AS currency, p.period,
              coalesce((SELECT sum(stake) FROM game_round r WHERE r.user_id = $1 AND r.currency_code = c.code AND r.created_at > now() - p.win::interval), 0)::text AS wagered,
              coalesce((SELECT sum(stake - payout) FROM game_round r WHERE r.user_id = $1 AND r.currency_code = c.code AND r.created_at > now() - p.win::interval), 0)::text AS lost,
              coalesce((SELECT sum(amount) FROM chain_deposit d WHERE d.user_id = $1 AND d.currency_code = c.code AND d.status <> 'below_minimum' AND d.detected_at > now() - p.win::interval), 0)::text AS deposited
         FROM currency c CROSS JOIN (VALUES ('day', '24 hours'), ('week', '7 days'), ('month', '30 days')) AS p(period, win)
        WHERE c.enabled`, [userId],
    );
    const ex = await this.exclusion(userId);
    const setting = await this.db.one<{ reality_check_minutes: number | null }>('SELECT reality_check_minutes FROM rg_setting WHERE user_id = $1', [userId]);
    const session = await this.db.one<{ created_at: Date }>('SELECT created_at FROM session WHERE id = $1', [sessionId]);
    const shape = (l: LimitRow) => ({ kind: l.kind, period: l.period, currency: l.currency_code, amount: l.amount, effectiveAt: l.effective_at });
    return {
      limits: limits.filter((l) => l.amount !== null).map(shape),
      pending: pending.map(shape),
      usage,
      exclusion: ex ? { kind: ex.kind, startsAt: ex.starts_at, endsAt: ex.ends_at } : null,
      realityCheckMinutes: setting?.reality_check_minutes ?? null,
      sessionStartedAt: session?.created_at ?? null,
    };
  }

  async setLimit(userId: string, input: RgLimitInput) {
    const currency = input.kind === 'session_minutes' ? null : input.currency;
    let next: bigint | null;
    if (input.kind === 'session_minutes') next = input.minutes === null ? null : BigInt(input.minutes);
    else if (input.amount === null) next = null;
    else {
      const { decimals } = await this.decimals(input.currency);
      try { next = toMinor(input.amount, decimals); } catch (e) { throw new BadRequestException({ message: (e as Error).message, field: 'amount' }); }
      if (next <= 0n) throw new BadRequestException({ message: 'Enter an amount above zero', field: 'amount' });
    }

    return this.db.tx(async (c) => {
      // Serialise changes per user.
      await c.query('SELECT 1 FROM app_user WHERE id = $1 FOR UPDATE', [userId]);
      const current = (await this.activeLimits(userId, c)).find((l) => l.kind === input.kind && l.period === input.period && l.currency_code === currency);
      const currentAmount = current?.amount != null ? BigInt(current.amount) : null;
      const keyWhere = `user_id = $1 AND kind = $2 AND period = $3 AND currency_code IS NOT DISTINCT FROM $4 AND superseded_at IS NULL`;
      const key = [userId, input.kind, input.period, currency];
      // Any scheduled change for this limit is replaced by the new request.
      await c.query(`UPDATE rg_limit SET superseded_at = now() WHERE ${keyWhere} AND effective_at > now()`, key);

      const tighter = next !== null && (currentAmount === null || next <= currentAmount);
      if (tighter) {
        await c.query(`UPDATE rg_limit SET superseded_at = now() WHERE ${keyWhere}`, key);
        await c.query('INSERT INTO rg_limit (user_id, kind, period, currency_code, amount) VALUES ($1, $2, $3, $4, $5)', [...key, next!.toString()]);
        await c.query(`INSERT INTO security_event (user_id, kind) VALUES ($1, 'rg_limit_set')`, [userId]);
        return { applied: 'now' as const, effectiveAt: new Date() };
      }
      if (currentAmount === null && next === null) return { applied: 'now' as const, effectiveAt: new Date() }; // nothing to remove
      const { rows } = await c.query<{ effective_at: Date }>(
        `INSERT INTO rg_limit (user_id, kind, period, currency_code, amount, effective_at)
         VALUES ($1, $2, $3, $4, $5, now() + make_interval(hours => $6)) RETURNING effective_at`,
        [...key, next === null ? null : next.toString(), INCREASE_DELAY_HOURS],
      );
      await c.query(`INSERT INTO security_event (user_id, kind) VALUES ($1, 'rg_limit_increase_requested')`, [userId]);
      return { applied: 'scheduled' as const, effectiveAt: rows[0]!.effective_at };
    });
  }

  async takeBreak(userId: string, email: string, kind: 'cooling_off' | 'self_exclusion', duration: string, password: string) {
    if (!(await this.auth.checkPassword(userId, password))) throw new BadRequestException({ message: 'Password is incorrect.', field: 'password' });
    const interval = BREAK[duration];
    if (interval === undefined) throw new BadRequestException({ message: 'Choose a duration', field: 'duration' });
    const row = await this.db.tx(async (c) => {
      const { rows } = await c.query<{ ends_at: Date | null }>(
        `INSERT INTO rg_exclusion (user_id, kind, ends_at, reason) VALUES ($1, $2, CASE WHEN $3::text IS NULL THEN NULL ELSE now() + $3::interval END, 'user request')
         RETURNING ends_at`, [userId, kind, interval],
      );
      await c.query(`INSERT INTO security_event (user_id, kind) VALUES ($1, $2)`, [userId, kind === 'cooling_off' ? 'rg_cooling_off' : 'rg_self_exclusion']);
      return rows[0]!;
    });
    const until = row.ends_at ? `until ${row.ends_at.toUTCString()}` : 'permanently';
    await this.mailer.send({
      userId, to: email, template: kind, subject: kind === 'cooling_off' ? 'Your break has started' : 'Your self-exclusion has started',
      body: `You can't play or deposit on Raika ${until}. This can't be shortened. You can still sign in and withdraw your balance. If you need support, see the responsible gambling page.`,
      actionPath: '/responsible-gambling',
    });
    return { kind, endsAt: row.ends_at };
  }

  async setRealityCheck(userId: string, minutes: number | null) {
    await this.db.query(
      `INSERT INTO rg_setting (user_id, reality_check_minutes) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET reality_check_minutes = EXCLUDED.reality_check_minutes, updated_at = now()`, [userId, minutes],
    );
    return { realityCheckMinutes: minutes };
  }

  /** Session summary for reality checks: time since sign-in, and wagered/net result per currency in this session. */
  async sessionSummary(userId: string, sessionId: string) {
    const s = await this.db.one<{ created_at: Date }>('SELECT created_at FROM session WHERE id = $1 AND user_id = $2', [sessionId, userId]);
    const totals = await this.db.query<{ currency: string; rounds: number; wagered: string; net: string }>(
      `SELECT currency_code AS currency, count(*)::int AS rounds, sum(stake)::text AS wagered, sum(payout - stake)::text AS net
         FROM game_round WHERE user_id = $1 AND created_at >= $2 GROUP BY currency_code`, [userId, s?.created_at ?? new Date()],
    );
    return { startedAt: s?.created_at ?? null, totals };
  }

  // -------------------------------------------------------------- enforcement

  /**
   * A country can be blocked after players from it signed up (for example when a licence does not
   * cover it). Those players can no longer deposit or play, but can still withdraw their balance.
   */
  async assertJurisdiction(userId: string, c: Queryable = this.db.pool) {
    const r = await this.db.one<{ allowed: boolean | null }>(
      'SELECT j.allowed FROM app_user u LEFT JOIN jurisdiction_rule j ON j.country_code = u.country_code WHERE u.id = $1', [userId], c);
    if (r?.allowed === false) {
      throw new ForbiddenException({ message: 'Raika is no longer available in your country. You can still withdraw your balance.', code: 'jurisdiction_blocked' });
    }
  }

  /**
   * Everything that must be true before money may arrive from outside. Stricter than the faucet: a
   * country needs a rule that allows it (no rule means no), and its identity level must be met.
   * `location` is the country the network edge saw, when that is set up; undefined when it is not.
   */
  async assertOutsideDeposit(userId: string, location?: string | null) {
    const r = await this.db.one<{ status: string; verified: boolean; have: number; allowed: boolean | null; need: number | null }>(
      `SELECT u.status, u.email_verified_at IS NOT NULL AS verified, u.kyc_tier AS have, j.allowed, j.kyc_tier_to_deposit AS need
         FROM app_user u LEFT JOIN jurisdiction_rule j ON j.country_code = u.country_code WHERE u.id = $1`, [userId]);
    if (r?.status !== 'active') throw new ForbiddenException('Deposits are not available on this account.');
    if (!r.verified) throw new ForbiddenException('Verify your email before depositing.');
    if (r.allowed !== true) throw new ForbiddenException({ message: 'Deposits from outside are not available in your country.', code: 'jurisdiction_blocked' });
    if (location !== undefined) {
      const here = location ? await this.db.one<{ allowed: boolean }>('SELECT allowed FROM jurisdiction_rule WHERE country_code = $1', [location]) : undefined;
      if (!here?.allowed) throw new ForbiddenException({ message: 'Deposits from outside are not available where you are right now.', code: 'location_blocked' });
    }
    const ex = await this.exclusion(userId);
    if (ex) throw new RgBlocked(this.breakMessage(ex.ends_at), 'rg_excluded');
    if (r.have < r.need!) {
      throw new ForbiddenException({ message: `Verify your identity (level ${r.need}) before you deposit. You can do it in Settings, under Verification.`, code: 'kyc_required' });
    }
  }

  /**
   * An address stays valid after a player loses the right to deposit, so a confirmed deposit is
   * checked again before it becomes balance. Returns why it has to wait for staff; empty means credit it.
   */
  async depositHoldReasons(c: Queryable, userId: string, currency: string, network: string): Promise<string[]> {
    const r = (await this.db.one<{ status: string; have: number; allowed: boolean | null; need: number | null; paused: boolean }>(
      `SELECT u.status, u.kyc_tier AS have, j.allowed, j.kyc_tier_to_deposit AS need,
              coalesce((SELECT deposits_paused FROM payment_control WHERE network_code = $2), true) AS paused
         FROM app_user u LEFT JOIN jurisdiction_rule j ON j.country_code = u.country_code WHERE u.id = $1`, [userId, network], c))!;
    const reasons: string[] = [];
    if (r.paused) reasons.push('deposits_paused');
    if (r.status !== 'active') reasons.push('account_not_active');
    if (r.allowed !== true) reasons.push('country_not_allowed');
    else if (r.have < r.need!) reasons.push('identity_not_verified');
    if (await this.exclusion(userId, c)) reasons.push('on_a_break');
    for (const l of (await this.activeLimits(userId, c)).filter((x) => x.kind === 'deposit' && x.currency_code === currency && x.amount !== null)) {
      // The deposit being checked is already in the table, so it is part of the sum.
      const used = await this.db.one<{ s: string }>(
        `SELECT coalesce(sum(amount), 0)::text AS s FROM chain_deposit WHERE user_id = $1 AND currency_code = $2
            AND status NOT IN ('below_minimum', 'dropped') AND detected_at > now() - $3::interval`, [userId, currency, WINDOW[l.period]], c);
      if (BigInt(used!.s) > BigInt(l.amount!)) { reasons.push('over_deposit_limit'); break; }
    }
    return reasons;
  }

  async assertCanDeposit(userId: string, currency: string, amount: bigint) {
    await this.assertJurisdiction(userId);
    const ex = await this.exclusion(userId);
    if (ex) throw new RgBlocked(this.breakMessage(ex.ends_at), 'rg_excluded');
    for (const l of (await this.activeLimits(userId)).filter((x) => x.kind === 'deposit' && x.currency_code === currency && x.amount !== null)) {
      const used = await this.db.one<{ s: string }>(
        `SELECT coalesce(sum(amount), 0)::text AS s FROM chain_deposit WHERE user_id = $1 AND currency_code = $2 AND status <> 'below_minimum'
            AND detected_at > now() - $3::interval`, [userId, currency, WINDOW[l.period]],
      );
      if (BigInt(used!.s) + amount > BigInt(l.amount!)) {
        const { decimals, display } = await this.decimals(currency);
        throw new RgBlocked(`This would go over your ${this.periodWord(l.period)} deposit limit of ${fromMinor(l.amount!, decimals)} ${display}.`, 'rg_limit');
      }
    }
  }

  /**
   * Called inside the bet transaction, after the user's seed pair (or user row) is locked, so
   * two concurrent bets cannot both squeeze under the same limit.
   */
  async assertCanPlay(c: Queryable, userId: string, sessionId: string | null, currency: string, stake: bigint) {
    await this.assertJurisdiction(userId, c);
    const ex = await this.exclusion(userId, c);
    if (ex) throw new RgBlocked(this.breakMessage(ex.ends_at), 'rg_excluded');
    const limits = await this.activeLimits(userId, c);
    const session = limits.find((l) => l.kind === 'session_minutes' && l.amount !== null);
    if (session && sessionId) {
      const s = await this.db.one<{ minutes: number }>('SELECT extract(epoch FROM now() - created_at) / 60 AS minutes FROM session WHERE id = $1', [sessionId], c);
      if (s && Number(s.minutes) >= Number(session.amount)) {
        throw new RgBlocked(`You have reached your session limit of ${session.amount} minutes. Sign out and take a break before playing again.`, 'rg_session');
      }
    }
    for (const l of limits.filter((x) => (x.kind === 'wager' || x.kind === 'loss') && x.currency_code === currency && x.amount !== null)) {
      const expr = l.kind === 'wager' ? 'sum(stake)' : 'sum(stake - payout)';
      const used = await this.db.one<{ s: string }>(
        `SELECT coalesce(${expr}, 0)::text AS s FROM game_round WHERE user_id = $1 AND currency_code = $2 AND created_at > now() - $3::interval`,
        [userId, currency, WINDOW[l.period]], c,
      );
      if (BigInt(used!.s) + stake > BigInt(l.amount!)) {
        const { decimals, display } = await this.decimals(currency);
        throw new RgBlocked(`This bet would go over your ${this.periodWord(l.period)} ${l.kind} limit of ${fromMinor(l.amount!, decimals)} ${display}.`, 'rg_limit');
      }
    }
  }

  private periodWord(p: string) { return p === 'day' ? 'daily' : p === 'week' ? 'weekly' : 'monthly'; }
  private breakMessage(endsAt: Date | null) {
    return endsAt ? `You are taking a break until ${endsAt.toUTCString()}. Play and deposits are paused until then.` : 'You have self-excluded. Play and deposits are closed on this account.';
  }
}
