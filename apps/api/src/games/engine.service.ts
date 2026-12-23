import { fromMinor, toMinor } from '@nocta/contracts';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { LADDER_GAMES, type SeedInput } from '@nocta/fair';
import { DbService, type Queryable } from '../db/db.service.js';
import { LedgerService } from '../ledger/ledger.service.js';
import { BonusService } from '../rewards/bonus.service.js';
import { RgService } from '../rg/rg.service.js';
import { SeedsService } from './seeds.service.js';

export interface Player { id: string; sessionId: string | null }
export interface GameConfig { code: string; kind: string; edge: number; enabled: boolean }
export interface StakeLimits { currency: string; decimals: number; display: string; minBet: bigint; maxBet: bigint; maxPayout: bigint }

export interface RoundRow {
  id: string; user_id: string; game_code: string; currency_code: string; seed_pair_id: string | null; nonce: number | null;
  stake: string; payout: string; multiplier: string | null; status: 'active' | 'settled'; params: Record<string, unknown>;
  state: Record<string, unknown>; outcome: Record<string, unknown> | null; house_edge: string; created_at: Date; settled_at: Date | null;
}

const SCALE = 10_000n;
/** stake × multiplier, rounded down to the minor unit. Multipliers carry at most 4 decimals. */
export function applyMultiplier(stake: bigint, multiplier: number): bigint {
  return (stake * BigInt(Math.round(multiplier * Number(SCALE)))) / SCALE;
}

/**
 * The single path every bet takes: validate the stake, lock the player's seed pair (which also
 * serialises their bets), check responsible-gambling limits, compute the outcome on the server,
 * and post the stake and payout to the ledger in the same database transaction as the round.
 */
@Injectable()
export class GameEngine {
  constructor(
    private readonly db: DbService,
    private readonly ledger: LedgerService,
    private readonly seeds: SeedsService,
    private readonly rg: RgService,
    private readonly bonus: BonusService,
  ) {}

  async catalogue() {
    const games = await this.db.query<{ code: string; name: string; kind: string; house_edge: string; enabled: boolean; max_payout_factor: number }>(
      'SELECT code, name, kind, house_edge::text, enabled, max_payout_factor FROM game ORDER BY sort_order',
    );
    const limits = await this.db.query<{ currency: string; decimals: number; display: string; min_bet: string; max_bet: string; max_payout: string }>(
      `SELECT l.currency_code AS currency, c.decimals, c.display_code AS display, l.min_bet::text, l.max_bet::text, l.max_payout::text
         FROM bet_limit l JOIN currency c ON c.code = l.currency_code WHERE c.enabled ORDER BY c.code`,
    );
    return {
      games: games.map((g) => ({ code: g.code, name: g.name, kind: g.kind, houseEdge: Number(g.house_edge), enabled: g.enabled, maxPayoutFactor: g.max_payout_factor })),
      limits: limits.map((l) => ({ currency: l.currency, decimals: l.decimals, displayCode: l.display, minBet: l.min_bet, maxBet: l.max_bet, maxPayout: l.max_payout })),
    };
  }

  async config(code: string): Promise<GameConfig> {
    const g = await this.db.one<{ code: string; kind: string; house_edge: string; enabled: boolean }>('SELECT code, kind, house_edge::text, enabled FROM game WHERE code = $1', [code]);
    if (!g) throw new NotFoundException('Unknown game');
    if (!g.enabled) throw new ForbiddenException('This game is switched off right now');
    return { code: g.code, kind: g.kind, edge: Number(g.house_edge), enabled: g.enabled };
  }

  /** Stake limits in a currency. Slots have a higher maximum win than other games (game.max_payout_factor). */
  async limits(currency: string, game?: string): Promise<StakeLimits> {
    const l = await this.db.one<{ decimals: number; display_code: string; min_bet: string; max_bet: string; max_payout: string }>(
      `SELECT c.decimals, c.display_code, l.min_bet::text, l.max_bet::text,
              (l.max_payout * coalesce((SELECT max_payout_factor FROM game WHERE code = $2), 1))::text AS max_payout
         FROM bet_limit l JOIN currency c ON c.code = l.currency_code WHERE l.currency_code = $1 AND c.enabled`, [currency, game ?? null],
    );
    if (!l) throw new BadRequestException({ message: 'Betting is not available in this currency', field: 'currency' });
    return { currency, decimals: l.decimals, display: l.display_code, minBet: BigInt(l.min_bet), maxBet: BigInt(l.max_bet), maxPayout: BigInt(l.max_payout) };
  }

  /** Parses and bounds-checks a stake given in display units. */
  parseStake(amount: string, lim: StakeLimits, field = 'amount'): bigint {
    let v: bigint;
    try { v = toMinor(amount, lim.decimals); } catch (e) { throw new BadRequestException({ message: (e as Error).message, field }); }
    if (v < lim.minBet) throw new BadRequestException({ message: `Minimum bet is ${fromMinor(lim.minBet, lim.decimals)} ${lim.display}`, field });
    if (v > lim.maxBet) throw new BadRequestException({ message: `Maximum bet is ${fromMinor(lim.maxBet, lim.decimals)} ${lim.display}`, field });
    return v;
  }

  /** Refuses a bet whose fixed potential win is above the per-round maximum payout. */
  assertPotential(stake: bigint, multiplier: number, lim: StakeLimits) {
    if (applyMultiplier(stake, multiplier) > lim.maxPayout) {
      throw new BadRequestException({ message: `The most one bet can win is ${fromMinor(lim.maxPayout, lim.decimals)} ${lim.display}. Lower your stake or target.`, field: 'amount' });
    }
  }

  async assertPlayer(userId: string) {
    const u = await this.db.one<{ status: string; email_verified_at: Date | null }>('SELECT status, email_verified_at FROM app_user WHERE id = $1', [userId]);
    if (!u || u.status !== 'active') throw new ForbiddenException('Play is not available on this account.');
    if (!u.email_verified_at) throw new ForbiddenException('Verify your email before playing.');
  }

  // ---------------------------------------------------------------- ledger helpers
  async debitStake(c: Queryable, userId: string, currency: string, stake: bigint, roundId: string, memo: string, game: string) {
    const available = await this.ledger.userAccount(c, userId, 'user_available', currency);
    const house = await this.ledger.houseAccount(c, 'house_bankroll', currency);
    const tx = await this.ledger.post(c, { kind: 'bet', legs: [{ accountId: available, amount: -stake }, { accountId: house, amount: stake }], referenceType: 'game_round', referenceId: roundId, memo, createdBy: userId });
    await this.bonus.recordWager(c, userId, currency, stake, game); // bonus wagering progress, same transaction
    return tx;
  }

  async creditPayout(c: Queryable, userId: string, currency: string, payout: bigint, roundId: string, memo: string) {
    if (payout <= 0n) return null;
    const available = await this.ledger.userAccount(c, userId, 'user_available', currency);
    const house = await this.ledger.houseAccount(c, 'house_bankroll', currency);
    return this.ledger.post(c, { kind: 'payout', legs: [{ accountId: house, amount: -payout }, { accountId: available, amount: payout }], referenceType: 'game_round', referenceId: roundId, memo, createdBy: userId });
  }

  async balance(userId: string, currency: string) {
    return this.availableBalance(this.db.pool, userId, currency);
  }

  async inputFor(round: RoundRow) {
    return this.seeds.inputFor(this.db.pool, round.seed_pair_id!, round.nonce!);
  }

  async availableBalance(c: Queryable, userId: string, currency: string) {
    return (await this.ledger.balance(c, await this.ledger.userAccount(c, userId, 'user_available', currency))).toString();
  }

  // ---------------------------------------------------------------- instant games
  /**
   * `resolve` computes the outcome from the seed input. It returns either a multiplier (applied to the
   * stake) or an exact payout (roulette, where several chips are settled at once).
   */
  async playInstant(
    player: Player, game: string, currency: string, stake: bigint, params: Record<string, unknown>,
    resolve: (input: SeedInput, edge: number) => { multiplier?: number; payout?: bigint; outcome: Record<string, unknown> },
  ) {
    await this.assertPlayer(player.id);
    const cfg = await this.config(game);
    const lim = await this.limits(currency, game);
    return this.db.tx(async (c) => {
      const seed = await this.seeds.lockActive(c, player.id);
      await this.rg.assertCanPlay(c, player.id, player.sessionId, currency, stake);
      const r = resolve(seed.input, cfg.edge);
      let payout = r.payout ?? applyMultiplier(stake, r.multiplier ?? 0);
      const capped = payout > lim.maxPayout;
      if (capped) payout = lim.maxPayout;
      const multiplier = Number((payout * SCALE) / stake) / Number(SCALE);
      const { rows } = await c.query<RoundRow>(
        `INSERT INTO game_round (user_id, game_code, currency_code, seed_pair_id, nonce, stake, payout, multiplier, status, params, outcome, house_edge, settled_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'settled', $9, $10, $11, now()) RETURNING *`,
        [player.id, game, currency, seed.id, seed.nonce, stake.toString(), payout.toString(), multiplier, params, { ...r.outcome, capped }, cfg.edge],
      );
      const round = rows[0]!;
      await this.debitStake(c, player.id, currency, stake, round.id, `${game} bet`, game);
      await this.creditPayout(c, player.id, currency, payout, round.id, `${game} win`);
      await this.seeds.consumeNonce(c, seed.id);
      return { ...this.view(round, seed.serverSeedHash, seed.input.clientSeed), balance: await this.availableBalance(c, player.id, currency) };
    });
  }

  // ---------------------------------------------------------------- multistep games
  async startRound(player: Player, game: string, currency: string, stake: bigint, params: Record<string, unknown>,
    onDeal?: (c: Queryable, round: RoundRow, input: SeedInput, edge: number) => Promise<RoundRow>) {
    await this.assertPlayer(player.id);
    const cfg = await this.config(game);
    await this.limits(currency, game);
    return this.db.tx(async (c) => {
      const seed = await this.seeds.lockActive(c, player.id);
      await this.rg.assertCanPlay(c, player.id, player.sessionId, currency, stake);
      const open = await c.query('SELECT 1 FROM game_round WHERE user_id = $1 AND game_code = $2 AND status = $3', [player.id, game, 'active']);
      if (open.rowCount) throw new ConflictException('Finish your current game first');
      const { rows } = await c.query<RoundRow>(
        `INSERT INTO game_round (user_id, game_code, currency_code, seed_pair_id, nonce, stake, params, state, house_edge)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
        [player.id, game, currency, seed.id, seed.nonce, stake.toString(), params, { actions: [] }, cfg.edge],
      );
      let round = rows[0]!;
      await this.debitStake(c, player.id, currency, stake, round.id, `${game} bet`, game);
      await this.seeds.consumeNonce(c, seed.id);
      await c.query('INSERT INTO round_action (round_id, action, payload) VALUES ($1, $2, $3)', [round.id, 'start', params]);
      if (onDeal) round = await onDeal(c, round, seed.input, cfg.edge);
      return { round, serverSeedHash: seed.serverSeedHash, clientSeed: seed.input.clientSeed, balance: await this.availableBalance(c, player.id, currency) };
    });
  }

  /** Locks an open round of the player's for one action. */
  async withRound<T>(userId: string, roundId: string, game: string, fn: (c: Queryable, round: RoundRow, input: SeedInput, edge: number) => Promise<T>) {
    return this.db.tx(async (c) => {
      await this.seeds.lockActive(c, userId); // same lock order as new bets: seed pair first, then the round
      const { rows } = await c.query<RoundRow>('SELECT * FROM game_round WHERE id = $1 AND user_id = $2 AND game_code = $3 FOR UPDATE', [roundId, userId, game]);
      const round = rows[0];
      if (!round) throw new NotFoundException('Game not found');
      if (round.status !== 'active') throw new ConflictException('This game has already finished');
      const input = await this.seeds.inputFor(c, round.seed_pair_id!, round.nonce!);
      const cfg = await this.config(game);
      return fn(c, round, input, cfg.edge);
    });
  }

  async settle(c: Queryable, round: RoundRow, payout: bigint, outcome: Record<string, unknown>, state?: Record<string, unknown>) {
    const lim = await this.limits(round.currency_code, round.game_code);
    const stake = BigInt(round.stake);
    const capped = payout > lim.maxPayout;
    if (capped) payout = lim.maxPayout;
    const multiplier = Number((payout * SCALE) / stake) / Number(SCALE);
    const { rows } = await c.query<RoundRow>(
      `UPDATE game_round SET status = 'settled', settled_at = now(), payout = $2, multiplier = $3, outcome = $4, state = coalesce($5, state)
        WHERE id = $1 RETURNING *`, [round.id, payout.toString(), multiplier, { ...outcome, capped }, state ?? null],
    );
    await this.creditPayout(c, round.user_id, round.currency_code, payout, round.id, `${round.game_code} win`);
    return rows[0]!;
  }

  async active(userId: string, game: string) {
    return this.db.one<RoundRow>('SELECT * FROM game_round WHERE user_id = $1 AND game_code = $2 AND status = $3', [userId, game, 'active']);
  }

  async seedInfo(seedPairId: string) {
    return this.db.one<{ server_seed_hash: string; client_seed: string; revealed_seed: string | null }>(
      'SELECT server_seed_hash, client_seed, revealed_seed FROM seed_pair WHERE id = $1', [seedPairId],
    );
  }

  // ---------------------------------------------------------------- history
  view(r: RoundRow, serverSeedHash?: string, clientSeed?: string) {
    return {
      id: r.id, game: r.game_code, currency: r.currency_code, stake: r.stake, payout: r.payout,
      multiplier: r.multiplier === null ? null : Number(r.multiplier), status: r.status, params: r.params, outcome: r.outcome,
      nonce: r.nonce, serverSeedHash, clientSeed, createdAt: r.created_at, settledAt: r.settled_at,
    };
  }

  /** A player's own totals in US dollar equivalents, overall and per game. */
  async stats(userId: string) {
    const games = await this.db.query<{ game: string; rounds: number; wageredUsd: number; netUsd: number; best: number }>(
      `SELECT r.game_code AS game, count(*)::int AS rounds, sum(r.stake / power(10::numeric, c.decimals) * c.usd_rate)::float AS "wageredUsd",
              sum((r.payout - r.stake) / power(10::numeric, c.decimals) * c.usd_rate)::float AS "netUsd", coalesce(max(r.multiplier), 0)::float AS best
         FROM game_round r JOIN currency c ON c.code = r.currency_code WHERE r.user_id = $1 AND r.status = 'settled' GROUP BY r.game_code ORDER BY 2 DESC, 1`, [userId]);
    const sum = (k: 'rounds' | 'wageredUsd' | 'netUsd') => games.reduce((s, g) => s + g[k], 0);
    const best = games.reduce<{ game: string; multiplier: number } | null>((b, g) => (g.best > (b?.multiplier ?? 0) ? { game: g.game, multiplier: g.best } : b), null);
    return { rounds: sum('rounds'), wageredUsd: sum('wageredUsd'), netUsd: sum('netUsd'), best, games };
  }

  async history(userId: string, opts: { game?: string; before?: string; limit?: number }) {
    const rows = await this.db.query<RoundRow & { server_seed_hash: string | null; client_seed: string | null; revealed_seed: string | null; display_code: string; decimals: number }>(
      `SELECT r.*, s.server_seed_hash, s.client_seed, s.revealed_seed, c.display_code, c.decimals
         FROM game_round r LEFT JOIN seed_pair s ON s.id = r.seed_pair_id JOIN currency c ON c.code = r.currency_code
        WHERE r.user_id = $1 AND ($2::text IS NULL OR r.game_code = $2) AND ($3::timestamptz IS NULL OR r.created_at < $3)
        ORDER BY r.created_at DESC LIMIT $4`, [userId, opts.game ?? null, opts.before ?? null, Math.min(opts.limit ?? 50, 100)],
    );
    return rows.map((r) => ({
      ...this.view(r, r.server_seed_hash ?? undefined, r.client_seed ?? undefined),
      // Outcome details of open rounds stay hidden; settled rounds show them.
      outcome: r.status === 'settled' ? r.outcome : null,
      actions: r.status === 'settled' && ['blackjack', 'poker', ...LADDER_GAMES].includes(r.game_code) ? (r.state.actions ?? []) : undefined,
      displayCode: r.display_code, decimals: r.decimals,
      serverSeed: r.revealed_seed, // present once the player has rotated this pair
    }));
  }
}
