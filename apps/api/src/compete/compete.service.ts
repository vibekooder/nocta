import type { ChallengeView, CompeteMe, CompeteView, RaceLeader, RaceView } from '@nocta/contracts';
import { generateServerSeed, hashServerSeed, raffleTickets } from '@nocta/fair';
import { Inject, Injectable, Logger, NotFoundException, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { AuditService } from '../admin/audit.service.js';
import { decrypt, encrypt } from '../auth/crypto.js';
import { ENV, type Env } from '../config/env.js';
import { DbService, type Queryable } from '../db/db.service.js';
import { LedgerService } from '../ledger/ledger.service.js';
import { maskName } from '../live/feed.service.js';
import { RewardsService } from '../rewards/rewards.service.js';
import { RgService } from '../rg/rg.service.js';

type PrizeKind = 'race' | 'challenge' | 'raffle';
interface Prize { userId: string; usd: number; note: string }
interface RaceRow { id: string; kind: 'daily' | 'weekly'; starts_at: Date; ends_at: Date; prizes: number[] }
interface Actor { id: string; ip: string | null }

const DAY = 86_400_000;
/** A round that settles at the last moment may commit a little later, so results wait this long. */
const GRACE_MS = 15_000;
const CACHE_MS = 4_000;
const PRIZE_CURRENCY = 'USDT';
const LOCK = 7_301_017;

/** The UTC day, or the UTC week starting on Monday, that `now` falls in. */
export function period(kind: 'daily' | 'weekly', now: Date): { start: Date; end: Date } {
  const day = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (kind === 'daily') return { start: new Date(day), end: new Date(day + DAY) };
  const monday = day - ((now.getUTCDay() + 6) % 7) * DAY;
  return { start: new Date(monday), end: new Date(monday + 7 * DAY) };
}

/** Wagered volume per player in a window, in US dollar equivalents. $1 = from, $2 = to. */
const WAGERED = `SELECT r.user_id, sum(r.stake / power(10::numeric, c.decimals) * c.usd_rate) AS usd, min(r.settled_at) AS first_at
  FROM game_round r JOIN currency c ON c.code = r.currency_code JOIN app_user u ON u.id = r.user_id
 WHERE r.status = 'settled' AND r.settled_at >= $1 AND r.settled_at < $2 AND u.status = 'active'
 GROUP BY r.user_id`;

/**
 * Races, challenges and the raffle. A timer opens each period, pays the finished ones and looks for
 * challenge winners. Places come from settled rounds in the database and are never entered by hand.
 */
@Injectable()
export class CompeteService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Compete');
  private timer?: NodeJS.Timeout;
  private running = false;
  private cache?: { at: number; view: Promise<CompeteView> };

  constructor(
    private readonly db: DbService,
    private readonly ledger: LedgerService,
    private readonly rewards: RewardsService,
    private readonly rg: RgService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit() {
    if (this.env.COMPETE_TICK_MS <= 0) return;
    this.timer = setInterval(() => void this.tick().catch((e) => this.log.error(e)), this.env.COMPETE_TICK_MS);
    this.timer.unref();
    void this.tick().catch((e) => this.log.error(e));
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async tick(now = new Date()) {
    if (this.running) return;
    this.running = true;
    try {
      await this.settleRaces(now);
      await this.drawRaffles(now);
      await this.settleChallenges(now);
      await this.open(now);
    } finally {
      this.running = false;
    }
  }

  /** Runs `fn` in a transaction that only one API instance can be in at a time. */
  private exclusive<T>(fn: (c: Queryable) => Promise<T>) {
    return this.db.tx(async (c) => {
      await c.query('SELECT pg_advisory_xact_lock($1)', [LOCK]);
      return fn(c);
    });
  }

  private async open(now: Date) {
    const week = period('weekly', now);
    const have = await this.db.one<{ n: number }>(
      `SELECT (SELECT count(*) FROM race WHERE status = 'open' AND starts_at <= $1 AND ends_at > $1)::int
            + (SELECT count(*) FROM raffle WHERE status = 'open' AND starts_at <= $1 AND ends_at > $1)::int AS n`, [now]);
    const want = await this.db.one<{ n: number; missing: number }>(
      `SELECT (SELECT count(*)::int FROM competition_config WHERE enabled) AS n,
              (SELECT count(*)::int FROM challenge_template t WHERE t.active AND NOT EXISTS (SELECT 1 FROM challenge x WHERE x.template_id = t.id AND x.ends_at = $1)) AS missing`, [week.end]);
    if (have!.n >= want!.n && want!.missing === 0) return;
    await this.exclusive(async (c) => {
      for (const kind of ['daily', 'weekly'] as const) {
        const p = period(kind, now);
        await c.query(
          `INSERT INTO race (kind, starts_at, ends_at, prizes_usd) SELECT kind, $2, $3, prizes_usd FROM competition_config WHERE kind = $1 AND enabled
           ON CONFLICT (kind, starts_at) DO NOTHING`, [kind, p.start, p.end]);
      }
      const seed = generateServerSeed();
      await c.query(
        `INSERT INTO raffle (starts_at, ends_at, prizes_usd, ticket_usd, server_seed_enc, server_seed_hash)
         SELECT $1, $2, prizes_usd, ticket_usd, $3, $4 FROM competition_config WHERE kind = 'raffle' AND enabled ON CONFLICT (starts_at) DO NOTHING`,
        [week.start, week.end, encrypt(seed, this.env.APP_ENCRYPTION_KEY), hashServerSeed(seed)]);
      // A challenge counts rounds from the moment it is announced, never earlier ones.
      await c.query(
        `INSERT INTO challenge (template_id, game_code, min_multiplier, min_stake_usd, prize_usd, starts_at, ends_at)
         SELECT id, game_code, min_multiplier, min_stake_usd, prize_usd, $1, $2 FROM challenge_template WHERE active ON CONFLICT (template_id, ends_at) DO NOTHING`,
        [now, week.end]);
    });
    this.cache = undefined;
  }

  /** Pays every prize in one posting, so all balances lock in one fixed order. Returns the claim ids. */
  private async pay(c: Queryable, kind: PrizeKind, referenceId: string, prizes: Prize[]): Promise<string[]> {
    if (!prizes.length) return [];
    const { rows } = await c.query<{ decimals: number; usd_rate: string }>('SELECT decimals, usd_rate::text FROM currency WHERE code = $1', [PRIZE_CURRENCY]);
    const amounts = prizes.map((p) => this.rewards.usdToMinor(p.usd, rows[0]!));
    const perUser = new Map<string, bigint>();
    prizes.forEach((p, i) => perUser.set(p.userId, (perUser.get(p.userId) ?? 0n) + amounts[i]!));
    const legs = [{ accountId: await this.ledger.houseAccount(c, 'promotions_expense', PRIZE_CURRENCY), amount: -amounts.reduce((s, a) => s + a, 0n) }];
    for (const [userId, amount] of perUser) legs.push({ accountId: await this.ledger.userAccount(c, userId, 'user_available', PRIZE_CURRENCY), amount });
    const tx = await this.ledger.post(c, { kind, legs, referenceType: kind, referenceId, memo: `${kind} prizes` });
    const ids: string[] = [];
    for (const [i, p] of prizes.entries()) {
      const r = await c.query<{ id: string }>(
        `INSERT INTO reward_claim (user_id, kind, currency_code, amount, period_end, ledger_transaction_id, note) VALUES ($1, $2, $3, $4, now(), $5, $6) RETURNING id`,
        [p.userId, kind, PRIZE_CURRENCY, amounts[i]!.toString(), tx, p.note]);
      ids.push(r.rows[0]!.id);
    }
    return ids;
  }

  private async due(table: 'race' | 'raffle', now: Date) {
    return this.db.query<{ id: string }>(`SELECT id FROM ${table} WHERE status = 'open' AND ends_at <= $1 ORDER BY ends_at`, [new Date(now.getTime() - GRACE_MS)]);
  }

  private async settleRaces(now: Date) {
    for (const { id } of await this.due('race', now)) {
      await this.exclusive(async (c) => {
        const { rows } = await c.query<RaceRow>(
          `SELECT id, kind, starts_at, ends_at, prizes_usd::float[] AS prizes FROM race WHERE id = $1 AND status = 'open' FOR UPDATE`, [id]);
        const race = rows[0];
        if (!race) return;
        const top = await this.standings(c, race.starts_at, race.ends_at, race.prizes.length);
        const claims = await this.pay(c, 'race', race.id, top.map((t, i) => ({
          userId: t.user_id, usd: race.prizes[i]!, note: `${race.kind === 'daily' ? 'Daily' : 'Weekly'} race, place ${i + 1}`,
        })));
        for (const [i, t] of top.entries()) {
          await c.query('INSERT INTO race_result (race_id, place, user_id, wagered_usd, prize_usd, reward_claim_id) VALUES ($1, $2, $3, $4, $5, $6)',
            [race.id, i + 1, t.user_id, t.usd.toFixed(2), race.prizes[i], claims[i]]);
        }
        await c.query("UPDATE race SET status = 'settled', settled_at = now() WHERE id = $1", [race.id]);
      });
      this.cache = undefined;
    }
  }

  private async standings(c: Queryable, from: Date, to: Date, limit: number) {
    return this.db.query<{ user_id: string; username: string | null; usd: number }>(
      `SELECT w.user_id, u.username, w.usd::float AS usd FROM (${WAGERED}) w JOIN app_user u ON u.id = w.user_id
        WHERE w.usd >= 0.01 ORDER BY w.usd DESC, w.first_at, w.user_id LIMIT $3`, [from, to, limit], c);
  }

  private async drawRaffles(now: Date) {
    for (const { id } of await this.due('raffle', now)) {
      await this.exclusive(async (c) => {
        const { rows } = await c.query<{ id: string; starts_at: Date; ends_at: Date; prizes: number[]; ticket_usd: string; server_seed_enc: Buffer }>(
          `SELECT id, starts_at, ends_at, prizes_usd::float[] AS prizes, ticket_usd::text, server_seed_enc FROM raffle WHERE id = $1 AND status = 'open' FOR UPDATE`, [id]);
        const r = rows[0];
        if (!r) return;
        await c.query(
          `INSERT INTO raffle_entry (raffle_id, user_id, first_ticket, tickets)
           SELECT $3, user_id, 1 + coalesce(sum(n) OVER (ORDER BY user_id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0), n
             FROM (SELECT user_id, floor(usd / $4::numeric)::int AS n FROM (${WAGERED}) w) t WHERE n > 0`, [r.starts_at, r.ends_at, r.id, r.ticket_usd]);
        const total = (await c.query<{ n: number }>('SELECT coalesce(sum(tickets), 0)::int AS n FROM raffle_entry WHERE raffle_id = $1', [r.id])).rows[0]!.n;
        const seed = decrypt(r.server_seed_enc, this.env.APP_ENCRYPTION_KEY);
        const tickets = raffleTickets(seed, r.id, total, r.prizes.length);
        const holders = (await c.query<{ ticket: number; user_id: string }>(
          `SELECT t.ticket, e.user_id FROM unnest($2::int[]) AS t(ticket)
             JOIN raffle_entry e ON e.raffle_id = $1 AND t.ticket >= e.first_ticket AND t.ticket < e.first_ticket + e.tickets`, [r.id, tickets])).rows;
        const wins = tickets.map((ticket, i) => ({ ticket, usd: r.prizes[i]!, userId: holders.find((h) => h.ticket === ticket)!.user_id, note: `Weekly raffle, ticket ${ticket}` }));
        const claims = await this.pay(c, 'raffle', r.id, wins);
        for (const [i, w] of wins.entries()) {
          await c.query('INSERT INTO raffle_win (raffle_id, place, ticket, user_id, prize_usd, reward_claim_id) VALUES ($1, $2, $3, $4, $5, $6)', [r.id, i + 1, w.ticket, w.userId, w.usd, claims[i]]);
        }
        await c.query("UPDATE raffle SET status = 'drawn', drawn_at = now(), revealed_seed = $2, total_tickets = $3 WHERE id = $1", [r.id, seed, total]);
      });
      this.cache = undefined;
    }
  }

  private async settleChallenges(now: Date) {
    const hits = await this.db.query<{ id: string }>(
      `SELECT ch.id FROM challenge ch WHERE ch.status = 'open' AND EXISTS (${this.hitSql('ch')})`);
    for (const { id } of hits) {
      await this.exclusive(async (c) => {
        const { rows } = await c.query<{ id: string; prize_usd: number; name: string; round_id: string; user_id: string; multiplier: string }>(
          `SELECT ch.id, ch.prize_usd::float, g.name, h.round_id, h.user_id, h.multiplier::text
             FROM challenge ch JOIN game g ON g.code = ch.game_code
             CROSS JOIN LATERAL (${this.hitSql('ch')} ORDER BY r.settled_at, r.id LIMIT 1) h
            WHERE ch.id = $1 AND ch.status = 'open' FOR UPDATE OF ch`, [id]);
        const w = rows[0];
        if (!w) return;
        const [claim] = await this.pay(c, 'challenge', w.id, [{ userId: w.user_id, usd: w.prize_usd, note: `${w.name} challenge, ${Number(w.multiplier)}×` }]);
        await c.query("UPDATE challenge SET status = 'won', winner_id = $2, round_id = $3, reward_claim_id = $4, won_at = now() WHERE id = $1", [w.id, w.user_id, w.round_id, claim]);
      });
      this.cache = undefined;
    }
    await this.db.query("UPDATE challenge SET status = 'expired' WHERE status = 'open' AND ends_at <= $1", [new Date(now.getTime() - GRACE_MS)]);
  }

  /** Rounds that meet the challenge row `ch`. The literal 20 lets PostgreSQL use the partial index. */
  private hitSql(ch: string) {
    return `SELECT r.id AS round_id, r.user_id, r.multiplier FROM game_round r JOIN currency cu ON cu.code = r.currency_code JOIN app_user u ON u.id = r.user_id
      WHERE r.status = 'settled' AND r.multiplier >= 20 AND r.game_code = ${ch}.game_code AND r.multiplier >= ${ch}.min_multiplier
        AND r.created_at >= ${ch}.starts_at AND r.settled_at >= ${ch}.starts_at AND r.settled_at < ${ch}.ends_at AND u.status = 'active'
        AND r.stake / power(10::numeric, cu.decimals) * cu.usd_rate >= ${ch}.min_stake_usd`;
  }

  // ------------------------------------------------------------------ player views
  view(): Promise<CompeteView> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache.view;
    const view = this.build();
    this.cache = { at: Date.now(), view };
    view.catch(() => { this.cache = undefined; });
    return view;
  }

  private async build(): Promise<CompeteView> {
    const now = new Date();
    const [open, last, challenges, raffle, drawn] = await Promise.all([
      this.db.query<RaceRow>(`SELECT id, kind, starts_at, ends_at, prizes_usd::float[] AS prizes FROM race WHERE status = 'open' AND starts_at <= $1 AND ends_at > $1 ORDER BY kind`, [now]),
      this.db.query<RaceRow & { leaders: { place: number; username: string | null; wagered: number; prize: number }[] }>(
        `SELECT DISTINCT ON (r.kind) r.id, r.kind, r.starts_at, r.ends_at, r.prizes_usd::float[] AS prizes,
                coalesce((SELECT json_agg(json_build_object('place', x.place, 'username', u.username, 'wagered', x.wagered_usd, 'prize', x.prize_usd) ORDER BY x.place)
                   FROM race_result x JOIN app_user u ON u.id = x.user_id WHERE x.race_id = r.id), '[]') AS leaders
           FROM race r WHERE r.status = 'settled' ORDER BY r.kind, r.ends_at DESC`),
      this.challenges(period('weekly', now).end),
      this.db.one<{ id: string; starts_at: Date; ends_at: Date; prizes: number[]; ticket_usd: number; hash: string }>(
        `SELECT id, starts_at, ends_at, prizes_usd::float[] AS prizes, ticket_usd::float, server_seed_hash AS hash FROM raffle WHERE status = 'open' AND starts_at <= $1 AND ends_at > $1 ORDER BY ends_at LIMIT 1`, [now]),
      this.db.one<{ id: string; ends_at: Date; total: number; hash: string; seed: string; prizes: number; winners: { place: number; ticket: number; username: string | null; prize: number }[] }>(
        `SELECT r.id, r.ends_at, r.total_tickets AS total, r.server_seed_hash AS hash, r.revealed_seed AS seed, cardinality(r.prizes_usd) AS prizes,
                coalesce((SELECT json_agg(json_build_object('place', x.place, 'ticket', x.ticket, 'username', u.username, 'prize', x.prize_usd) ORDER BY x.place)
                   FROM raffle_win x JOIN app_user u ON u.id = x.user_id WHERE x.raffle_id = r.id), '[]') AS winners
           FROM raffle r WHERE r.status = 'drawn' ORDER BY r.ends_at DESC LIMIT 1`),
    ]);
    const head = (r: RaceRow) => ({ id: r.id, kind: r.kind, startsAt: r.starts_at.toISOString(), endsAt: r.ends_at.toISOString(), prizesUsd: r.prizes });
    const races: RaceView[] = await Promise.all(open.map(async (r) => ({
      ...head(r),
      leaders: (await this.standings(this.db.pool, r.starts_at, r.ends_at, r.prizes.length)).map((t, i): RaceLeader => ({
        place: i + 1, player: maskName(t.username), wageredUsd: cents(t.usd), prizeUsd: r.prizes[i]!,
      })),
    })));
    const total = raffle && await this.db.one<{ n: number }>(`SELECT coalesce(sum(floor(usd / $3::numeric)), 0)::int AS n FROM (${WAGERED}) w`, [raffle.starts_at, raffle.ends_at, raffle.ticket_usd]);
    return {
      races,
      lastRaces: last.map((r) => ({ ...head(r), leaders: r.leaders.map((l) => ({ place: l.place, player: maskName(l.username), wageredUsd: l.wagered, prizeUsd: l.prize })) })),
      challenges,
      raffle: raffle ? { id: raffle.id, endsAt: raffle.ends_at.toISOString(), prizesUsd: raffle.prizes, ticketUsd: raffle.ticket_usd, totalTickets: total!.n, serverSeedHash: raffle.hash } : null,
      lastRaffle: drawn ? {
        id: drawn.id, endsAt: drawn.ends_at.toISOString(), totalTickets: drawn.total, serverSeedHash: drawn.hash, serverSeed: drawn.seed, prizeCount: drawn.prizes,
        winners: drawn.winners.map((w) => ({ place: w.place, ticket: w.ticket, player: maskName(w.username), prizeUsd: w.prize })),
      } : null,
    };
  }

  private async challenges(endsAt: Date): Promise<ChallengeView[]> {
    const rows = await this.db.query<Omit<ChallengeView, 'winner'> & { username: string | null }>(
      `SELECT ch.id, ch.game_code AS game, g.name AS "gameName", ch.min_multiplier::float AS "minMultiplier", ch.min_stake_usd::float AS "minStakeUsd", ch.prize_usd::float AS "prizeUsd",
              ch.ends_at AS "endsAt", ch.status, ch.won_at AS "wonAt", ch.round_id AS "roundId", r.multiplier::float AS multiplier, u.username
         FROM challenge ch JOIN game g ON g.code = ch.game_code LEFT JOIN app_user u ON u.id = ch.winner_id LEFT JOIN game_round r ON r.id = ch.round_id
        WHERE ch.ends_at = $1 AND g.enabled ORDER BY (ch.status <> 'open'), ch.prize_usd DESC, ch.template_id`, [endsAt]);
    return rows.map(({ username, ...ch }) => ({ ...ch, winner: ch.status === 'won' ? maskName(username) : null }));
  }

  async me(userId: string): Promise<CompeteMe> {
    const now = new Date();
    const [ex, races, raffle, prizes] = await Promise.all([
      this.rg.exclusion(userId),
      this.db.query<RaceRow>(`SELECT id, kind, starts_at, ends_at, prizes_usd::float[] AS prizes FROM race WHERE status = 'open' AND starts_at <= $1 AND ends_at > $1 ORDER BY kind`, [now]),
      this.db.one<{ starts_at: Date; ends_at: Date; ticket_usd: number }>(`SELECT starts_at, ends_at, ticket_usd::float FROM raffle WHERE status = 'open' AND starts_at <= $1 AND ends_at > $1 ORDER BY ends_at LIMIT 1`, [now]),
      this.db.query<CompeteMe['prizes'][number]>(
        `SELECT r.id, r.kind, coalesce(r.note, r.kind) AS note, r.amount::text, c.decimals, c.display_code AS "displayCode", r.created_at AS "createdAt"
           FROM reward_claim r JOIN currency c ON c.code = r.currency_code WHERE r.user_id = $1 AND r.kind IN ('race', 'challenge', 'raffle') ORDER BY r.created_at DESC, r.amount DESC LIMIT 20`, [userId]),
    ]);
    const mine = async (from: Date, to: Date) => (await this.db.one<{ usd: number; place: number; ahead: number | null }>(
      `WITH w AS (SELECT user_id, usd, row_number() OVER (ORDER BY usd DESC, first_at, user_id) AS place, lag(usd) OVER (ORDER BY usd DESC, first_at, user_id) AS ahead FROM (${WAGERED}) x WHERE usd >= 0.01)
       SELECT usd::float, place::int, ahead::float FROM w WHERE user_id = $3`, [from, to, userId]));
    const tickets = raffle && ((await mine(raffle.starts_at, raffle.ends_at))?.usd ?? 0);
    return {
      onBreak: Boolean(ex),
      races: await Promise.all(races.map(async (r) => {
        const m = await mine(r.starts_at, r.ends_at);
        return { id: r.id, kind: r.kind, place: m?.place ?? null, wageredUsd: cents(m?.usd ?? 0), toNextUsd: m?.ahead != null ? cents(m.ahead - m.usd) + 0.01 : null };
      })),
      raffle: raffle ? { tickets: Math.floor(tickets! / raffle.ticket_usd), toNextTicketUsd: cents(raffle.ticket_usd - (tickets! % raffle.ticket_usd)) } : null,
      prizes,
    };
  }

  // ------------------------------------------------------------------ staff
  async adminOverview() {
    const [config, templates, races, raffles, cost] = await Promise.all([
      this.db.query(`SELECT kind, enabled, prizes_usd::float[] AS "prizesUsd", ticket_usd::float AS "ticketUsd" FROM competition_config ORDER BY array_position('{daily,weekly,raffle}', kind)`),
      this.db.query(
        `SELECT t.id, t.game_code AS "gameCode", g.name AS "gameName", t.min_multiplier::float AS "minMultiplier", t.min_stake_usd::float AS "minStakeUsd", t.prize_usd::float AS "prizeUsd", t.active,
                (SELECT count(*)::int FROM challenge c WHERE c.template_id = t.id AND c.status = 'won') AS won
           FROM challenge_template t JOIN game g ON g.code = t.game_code ORDER BY t.active DESC, t.id`),
      this.db.query(
        `SELECT r.id, r.kind, r.starts_at AS "startsAt", r.ends_at AS "endsAt", r.status,
                coalesce((SELECT json_agg(json_build_object('place', x.place, 'userId', x.user_id, 'email', u.email, 'wageredUsd', x.wagered_usd, 'prizeUsd', x.prize_usd) ORDER BY x.place)
                   FROM race_result x JOIN app_user u ON u.id = x.user_id WHERE x.race_id = r.id), '[]') AS results
           FROM race r ORDER BY r.ends_at DESC, r.kind LIMIT 12`),
      this.db.query(
        `SELECT r.id, r.ends_at AS "endsAt", r.status, r.total_tickets AS "totalTickets", r.server_seed_hash AS "serverSeedHash",
                (SELECT count(*)::int FROM raffle_win w WHERE w.raffle_id = r.id) AS winners FROM raffle r ORDER BY r.ends_at DESC LIMIT 6`),
      this.db.one<{ usd: number }>(
        `SELECT coalesce(sum(r.amount / power(10::numeric, c.decimals) * c.usd_rate), 0)::float AS usd FROM reward_claim r JOIN currency c ON c.code = r.currency_code
          WHERE r.kind IN ('race', 'challenge', 'raffle') AND r.created_at > now() - interval '30 days'`),
    ]);
    return { config, templates, races, raffles, paidUsd30d: cost!.usd };
  }

  async updateConfig(actor: Actor, kind: string, v: { enabled: boolean; prizesUsd: number[]; ticketUsd: number | null }) {
    return this.db.tx(async (c) => {
      const { rows } = await c.query(
        `UPDATE competition_config SET enabled = $2, prizes_usd = $3::numeric[], ticket_usd = CASE WHEN kind = 'raffle' THEN coalesce($4::numeric, ticket_usd) END WHERE kind = $1 RETURNING kind`,
        [kind, v.enabled, v.prizesUsd, v.ticketUsd]);
      if (!rows[0]) throw new NotFoundException('Unknown competition');
      await this.audit.log({ actorId: actor.id, action: 'competition.configure', targetType: 'competition', targetId: kind, ip: actor.ip, details: { ...v } }, c);
      return { kind };
    });
  }

  async createTemplate(actor: Actor, v: { gameCode: string; minMultiplier: number; minStakeUsd: number; prizeUsd: number }) {
    return this.db.tx(async (c) => {
      const game = await c.query('SELECT 1 FROM game WHERE code = $1', [v.gameCode]);
      if (!game.rowCount) throw new NotFoundException({ message: 'Unknown game', field: 'gameCode' });
      const { rows } = await c.query<{ id: number }>(
        'INSERT INTO challenge_template (game_code, min_multiplier, min_stake_usd, prize_usd) VALUES ($1, $2, $3, $4) RETURNING id', [v.gameCode, v.minMultiplier, v.minStakeUsd, v.prizeUsd]);
      await this.audit.log({ actorId: actor.id, action: 'challenge.create', targetType: 'challenge_template', targetId: String(rows[0]!.id), ip: actor.ip, details: { ...v } }, c);
      return rows[0]!;
    });
  }

  async setTemplateActive(actor: Actor, id: number, active: boolean) {
    return this.db.tx(async (c) => {
      const { rows } = await c.query('UPDATE challenge_template SET active = $2 WHERE id = $1 RETURNING id', [id, active]);
      if (!rows[0]) throw new NotFoundException('Challenge not found');
      await this.audit.log({ actorId: actor.id, action: active ? 'challenge.activate' : 'challenge.deactivate', targetType: 'challenge_template', targetId: String(id), ip: actor.ip }, c);
      return { id, active };
    });
  }
}

const cents = (n: number) => Math.floor(n * 100 + 1e-6) / 100;
