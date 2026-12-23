import type { CrashBetView, CrashRoomState, CrashRoundView } from '@nocta/contracts';
import { BadRequestException, ConflictException, Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { buildChain, crashMultiplierAt, crashPoint, crashTimeFor, generateServerSeed, nextChainHash } from '@nocta/fair';
import { randomBytes } from 'node:crypto';
import { decrypt, encrypt } from '../auth/crypto.js';
import { ENV, type Env } from '../config/env.js';
import { maskName } from '../live/feed.service.js';
import { LiveBus } from '../live/live-bus.service.js';
import { DbService, type Queryable } from '../db/db.service.js';
import { RgService } from '../rg/rg.service.js';
import { applyMultiplier, GameEngine, type Player, type RoundRow } from './engine.service.js';
import { SeedsService } from './seeds.service.js';

export const CRASH_BETTING_MS = 7000;
export const CRASH_PAUSE_MS = 3000;
const CHAIN_LENGTH = 20_000;

interface CrashRound {
  id: string; chain_id: string; round_index: number; status: 'betting' | 'running' | 'crashed'; crash_point: string;
  seed_enc: Buffer; revealed_seed: string | null; betting_ends_at: Date; started_at: Date | null; crashed_at: Date | null;
}

/**
 * One shared Crash room. Round seeds come from a hash chain generated backwards and committed in
 * advance (the commitment is sha256 of the first round's seed), so each revealed seed can be hashed
 * forward to the commitment. Cash-outs are priced from server time, never from the client.
 */
@Injectable()
export class CrashService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Crash');
  private timer?: NodeJS.Timeout;
  private busy = false;
  private chainCache?: { id: string; seeds: string[] };
  /** Replaceable clock, so tests can move time forward deterministically. */
  clock: () => number = () => Date.now();

  constructor(
    private readonly db: DbService,
    private readonly engine: GameEngine,
    private readonly seeds: SeedsService,
    private readonly rg: RgService,
    private readonly bus: LiveBus,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit() {
    if (this.env.CRASH_TICK_MS > 0) {
      this.timer = setInterval(() => {
        if (this.busy) return;
        this.busy = true;
        this.tick().catch((e) => this.log.error(e)).finally(() => { this.busy = false; });
      }, this.env.CRASH_TICK_MS);
    }
  }

  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  multiplierAt(round: Pick<CrashRound, 'started_at'>, now = this.clock()) {
    return round.started_at ? crashMultiplierAt(now - round.started_at.getTime()) : 1;
  }

  private crashAtMs(round: CrashRound) {
    return round.started_at!.getTime() + crashTimeFor(Number(round.crash_point));
  }

  // ------------------------------------------------------------ chain
  private async chain(c: Queryable) {
    if (this.chainCache) {
      const used = await c.query<{ n: number }>('SELECT coalesce(max(round_index) + 1, 0)::int AS n FROM crash_round WHERE chain_id = $1', [this.chainCache.id]);
      if (used.rows[0]!.n < this.chainCache.seeds.length) return { ...this.chainCache, next: used.rows[0]!.n };
    }
    const { rows } = await c.query<{ id: string; terminal_seed_enc: Buffer; length: number; next: number }>(
      `SELECT ch.id, ch.terminal_seed_enc, ch.length, coalesce((SELECT max(round_index) + 1 FROM crash_round r WHERE r.chain_id = ch.id), 0)::int AS next
         FROM crash_chain ch ORDER BY ch.created_at DESC LIMIT 1`,
    );
    let row = rows[0];
    if (!row || row.next >= row.length) {
      const terminal = generateServerSeed();
      const seeds = buildChain(terminal, CHAIN_LENGTH);
      const ins = await c.query<{ id: string }>(
        'INSERT INTO crash_chain (terminal_seed_enc, commitment, salt, length) VALUES ($1, $2, $3, $4) RETURNING id',
        [encrypt(terminal, this.env.APP_ENCRYPTION_KEY), nextChainHash(seeds[0]!), randomBytes(16).toString('hex'), CHAIN_LENGTH],
      );
      this.chainCache = { id: ins.rows[0]!.id, seeds };
      return { ...this.chainCache, next: 0 };
    }
    if (this.chainCache?.id !== row.id) {
      this.chainCache = { id: row.id, seeds: buildChain(decrypt(row.terminal_seed_enc, this.env.APP_ENCRYPTION_KEY), row.length) };
    }
    return { ...this.chainCache, next: row.next };
  }

  // ------------------------------------------------------------ round lifecycle
  /** Advances the room: open betting, start the round, pay auto cash-outs, crash and settle. */
  async tick() {
    const now = this.clock();
    const changed = await this.db.tx(async (c): Promise<boolean> => {
      const got = await c.query<{ ok: boolean }>("SELECT pg_try_advisory_xact_lock(hashtext('nocta_crash_tick')) AS ok");
      if (!got.rows[0]!.ok) return false;
      const { rows } = await c.query<CrashRound>("SELECT * FROM crash_round WHERE status <> 'crashed' FOR UPDATE");
      const round = rows[0];
      if (!round) {
        const last = await c.query<{ crashed_at: Date }>("SELECT crashed_at FROM crash_round WHERE status = 'crashed' ORDER BY crashed_at DESC LIMIT 1");
        if (last.rows[0] && now - last.rows[0].crashed_at.getTime() < CRASH_PAUSE_MS) return false;
        await this.openRound(c, now);
        return true;
      }
      if (round.status === 'betting') {
        if (now < round.betting_ends_at.getTime()) return false;
        await c.query("UPDATE crash_round SET status = 'running', started_at = betting_ends_at WHERE id = $1", [round.id]);
        return true;
      }
      const crashAt = this.crashAtMs(round);
      const cp = Number(round.crash_point);
      const m = now >= crashAt ? cp : this.multiplierAt(round, now);
      // Auto cash-outs at or below the current multiplier are paid at exactly their target.
      const auto = await c.query<RoundRow>(
        `SELECT * FROM game_round WHERE crash_round_id = $1 AND status = 'active' AND (params->>'autoCashout')::numeric <= $2 FOR UPDATE`, [round.id, Math.min(m, cp)],
      );
      for (const bet of auto.rows) await this.payOut(c, bet, Number(bet.params.autoCashout));
      if (now >= crashAt) {
        const lost = await c.query<RoundRow>("SELECT * FROM game_round WHERE crash_round_id = $1 AND status = 'active' FOR UPDATE", [round.id]);
        for (const bet of lost.rows) await this.engine.settle(c, bet, 0n, { crashPoint: cp, cashedOutAt: null });
        await c.query(
          "UPDATE crash_round SET status = 'crashed', crashed_at = $2, revealed_seed = $3 WHERE id = $1",
          [round.id, new Date(crashAt), decrypt(round.seed_enc, this.env.APP_ENCRYPTION_KEY)],
        );
        return true;
      }
      return auto.rows.length > 0;
    });
    if (changed) await this.announce();
  }

  private async openRound(c: Queryable, now: number) {
    const chain = await this.chain(c);
    const seed = chain.seeds[chain.next]!;
    const salt = (await c.query<{ salt: string }>('SELECT salt FROM crash_chain WHERE id = $1', [chain.id])).rows[0]!.salt;
    const edge = (await this.engine.config('crash')).edge;
    await c.query(
      `INSERT INTO crash_round (chain_id, round_index, crash_point, seed_enc, betting_ends_at) VALUES ($1, $2, $3, $4, $5)`,
      [chain.id, chain.next, crashPoint(seed, salt, edge), encrypt(seed, this.env.APP_ENCRYPTION_KEY), new Date(now + CRASH_BETTING_MS)],
    );
  }

  /** Sends the room to every open page. A page that misses one catches up from the state endpoint. */
  private async announce() {
    try {
      const { serverTime, round, bets } = await this.room();
      if (round) await this.bus.publish({ type: 'crash', data: { serverTime, round, bets } });
    } catch (e) { this.log.warn(e); }
  }

  private async payOut(c: Queryable, bet: RoundRow, at: number) {
    const payout = applyMultiplier(BigInt(bet.stake), at);
    return this.engine.settle(c, bet, payout, { cashedOutAt: at, auto: bet.params.autoCashout != null && Number(bet.params.autoCashout) === at });
  }

  // ------------------------------------------------------------ player actions
  async bet(p: Player, currency: string, amount: string, autoCashout?: number) {
    await this.engine.assertPlayer(p.id);
    const cfg = await this.engine.config('crash');
    const lim = await this.engine.limits(currency);
    const stake = this.engine.parseStake(amount, lim);
    const auto = autoCashout === undefined ? null : Math.floor(autoCashout * 100) / 100;
    if (auto !== null) this.engine.assertPotential(stake, auto, lim);
    const now = this.clock();
    const placed = await this.db.tx(async (c) => {
      await this.seeds.lockActive(c, p.id); // serialises this player's bets for the limit checks
      const { rows } = await c.query<CrashRound>("SELECT * FROM crash_round WHERE status = 'betting' FOR SHARE");
      const round = rows[0];
      if (!round || now >= round.betting_ends_at.getTime()) throw new ConflictException('Betting is closed. Wait for the next round.');
      await this.rg.assertCanPlay(c, p.id, p.sessionId, currency, stake);
      const exists = await c.query('SELECT 1 FROM game_round WHERE crash_round_id = $1 AND user_id = $2', [round.id, p.id]);
      if (exists.rowCount) throw new ConflictException('You already have a bet in this round');
      const ins = await c.query<RoundRow>(
        `INSERT INTO game_round (user_id, game_code, currency_code, crash_round_id, stake, params, house_edge)
         VALUES ($1, 'crash', $2, $3, $4, $5, $6) RETURNING *`,
        [p.id, currency, round.id, stake.toString(), { autoCashout: auto, roundIndex: round.round_index }, cfg.edge],
      );
      await this.engine.debitStake(c, p.id, currency, stake, ins.rows[0]!.id, 'crash bet', 'crash');
      return { ...this.engine.view(ins.rows[0]!), balance: await this.engine.availableBalance(c, p.id, currency) };
    });
    await this.announce();
    return placed;
  }

  async cashout(userId: string) {
    const now = this.clock();
    const paid = await this.db.tx(async (c) => {
      const { rows } = await c.query<CrashRound>("SELECT * FROM crash_round WHERE status <> 'crashed' FOR UPDATE");
      const round = rows[0];
      if (!round || round.status !== 'running' || now < round.started_at!.getTime()) throw new ConflictException('The round has not started yet');
      const bets = await c.query<RoundRow>("SELECT * FROM game_round WHERE crash_round_id = $1 AND user_id = $2 FOR UPDATE", [round.id, userId]);
      const bet = bets.rows[0];
      if (!bet) throw new BadRequestException('You have no bet in this round');
      if (bet.status !== 'active') throw new ConflictException('This bet is already settled');
      const cp = Number(round.crash_point);
      if (now >= this.crashAtMs(round)) throw new ConflictException('Too late, the round has crashed');
      const m = this.multiplierAt(round, now);
      const auto = bet.params.autoCashout == null ? null : Number(bet.params.autoCashout);
      const settled = await this.payOut(c, bet, auto !== null && auto <= m ? auto : m);
      return { ...this.engine.view(settled), balance: await this.engine.availableBalance(c, userId, bet.currency_code) };
    });
    await this.announce();
    return paid;
  }

  // ------------------------------------------------------------ public state
  /** The round now on, with its bets. */
  private async room(): Promise<Pick<CrashRoomState, 'serverTime' | 'round' | 'bets'>> {
    const now = this.clock();
    const round = await this.db.one<CrashRound>('SELECT * FROM crash_round ORDER BY created_at DESC LIMIT 1');
    if (!round) return { serverTime: now, round: null, bets: [] };
    const rows = await this.db.query<{ id: string; username: string | null; stake: string; payout: string; status: CrashBetView['status']; display: string; decimals: number; multiplier: string | null }>(
      `SELECT r.id, u.username, r.stake::text, r.payout::text, r.status, c.display_code AS display, c.decimals, r.multiplier::text
         FROM game_round r JOIN app_user u ON u.id = r.user_id JOIN currency c ON c.code = r.currency_code
        WHERE r.crash_round_id = $1 ORDER BY r.stake / power(10::numeric, c.decimals) * c.usd_rate DESC LIMIT 50`, [round.id],
    );
    const crashed = round.status === 'crashed';
    const view: CrashRoundView = {
      id: round.id, index: round.round_index, status: round.status, bettingEndsAt: round.betting_ends_at.toISOString(),
      startedAt: round.started_at?.toISOString() ?? null, crashedAt: round.crashed_at?.toISOString() ?? null,
      multiplier: round.status === 'running' ? this.multiplierAt(round, Math.min(now, this.crashAtMs(round))) : crashed ? Number(round.crash_point) : 1,
      crashPoint: crashed ? Number(round.crash_point) : null, seed: crashed ? round.revealed_seed : null,
    };
    return {
      serverTime: now, round: view,
      bets: rows.map((b) => ({
        id: b.id, player: maskName(b.username), displayCode: b.display, decimals: b.decimals, stake: b.stake, payout: b.payout,
        status: b.status, cashedOutAt: b.status === 'settled' && BigInt(b.payout) > 0n ? Number(b.multiplier) : null,
      })),
    };
  }

  async state(userId?: string) {
    const room = await this.room();
    const chain = await this.db.one<{ commitment: string; salt: string }>('SELECT commitment, salt FROM crash_chain ORDER BY created_at DESC LIMIT 1');
    const history = await this.db.query<{ round_index: number; crash_point: string; revealed_seed: string; id: string }>(
      "SELECT id, round_index, crash_point::text, revealed_seed FROM crash_round WHERE status = 'crashed' ORDER BY crashed_at DESC LIMIT 20",
    );
    const mine = userId && room.round ? await this.db.one<RoundRow>('SELECT * FROM game_round WHERE crash_round_id = $1 AND user_id = $2', [room.round.id, userId]) : undefined;
    return {
      ...room,
      myBet: mine ? this.engine.view(mine) : null,
      history: history.map((h) => ({ id: h.id, index: h.round_index, crashPoint: Number(h.crash_point), seed: h.revealed_seed })),
      chain: chain ?? null,
    };
  }
}
