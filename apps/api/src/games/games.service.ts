import { fromMinor, toMinor } from '@nocta/contracts';
import { BadRequestException, Injectable } from '@nestjs/common';
import {
  baccarat, BACCARAT_PAYOUT, blackjack, coinflip, dice, diceMultiplier, limbo, minesLayout, minesMultiplier, MINES_TILES,
  plinko, plinkoTable, roulette, roulettePayout, type BaccaratSide, type BlackjackAction, type BlackjackState, type CoinSide, type PlinkoRisk,
  type RouletteBet,
} from '@nocta/fair';
import type { Queryable } from '../db/db.service.js';
import { RgService } from '../rg/rg.service.js';
import { applyMultiplier, GameEngine, type Player, type RoundRow } from './engine.service.js';

interface Stake { currency: string; amount: string }

@Injectable()
export class GamesService {
  constructor(private readonly engine: GameEngine, private readonly rg: RgService) {}

  private async stake(b: Stake) {
    const lim = await this.engine.limits(b.currency);
    return { lim, stake: this.engine.parseStake(b.amount, lim) };
  }

  // ------------------------------------------------------------ instant games
  async dice(p: Player, b: Stake & { target: number; direction: 'over' | 'under' }) {
    const { lim, stake } = await this.stake(b);
    const cfg = await this.engine.config('dice');
    this.engine.assertPotential(stake, diceMultiplier(b, cfg.edge), lim);
    return this.engine.playInstant(p, 'dice', b.currency, stake, { target: b.target, direction: b.direction }, (input, edge) => {
      const r = dice(input, b, edge);
      return { multiplier: r.multiplier, outcome: { roll: r.roll, win: r.win, winChance: r.winChance } };
    });
  }

  async limbo(p: Player, b: Stake & { target: number }) {
    const { lim, stake } = await this.stake(b);
    const target = Math.floor(b.target * 100) / 100;
    this.engine.assertPotential(stake, target, lim);
    return this.engine.playInstant(p, 'limbo', b.currency, stake, { target }, (input, edge) => {
      const r = limbo(input, target, edge);
      return { multiplier: r.multiplier, outcome: { result: r.result, win: r.win } };
    });
  }

  async coinflip(p: Player, b: Stake & { side: CoinSide }) {
    const { lim, stake } = await this.stake(b);
    const cfg = await this.engine.config('coinflip');
    this.engine.assertPotential(stake, 2 * (1 - cfg.edge), lim);
    return this.engine.playInstant(p, 'coinflip', b.currency, stake, { side: b.side }, (input, edge) => {
      const r = coinflip(input, b.side, edge);
      return { multiplier: r.multiplier, outcome: { side: r.side, win: r.win } };
    });
  }

  async plinko(p: Player, b: Stake & { rows: number; risk: PlinkoRisk }) {
    const { stake } = await this.stake(b);
    // Plinko's top buckets can exceed the max payout on big stakes; those wins are capped (shown on the page).
    return this.engine.playInstant(p, 'plinko', b.currency, stake, { rows: b.rows, risk: b.risk }, (input, edge) => {
      const r = plinko(input, b.rows, b.risk, edge);
      return { multiplier: r.multiplier, outcome: { path: r.path, bucket: r.bucket, table: plinkoTable(b.rows, b.risk, edge) } };
    });
  }

  async baccarat(p: Player, b: Stake & { side: BaccaratSide }) {
    const { lim, stake } = await this.stake(b);
    this.engine.assertPotential(stake, BACCARAT_PAYOUT[b.side], lim);
    return this.engine.playInstant(p, 'baccarat', b.currency, stake, { side: b.side }, (input) => {
      const r = baccarat(input, b.side);
      return { multiplier: r.payoutFactor, outcome: { player: r.player, banker: r.banker, playerTotal: r.playerTotal, bankerTotal: r.bankerTotal, winner: r.winner } };
    });
  }

  async roulette(p: Player, b: { currency: string; bets: (RouletteBet & { amount: string })[] }) {
    const lim = await this.engine.limits(b.currency);
    const chips = b.bets.map((x, i) => {
      let v: bigint;
      try { v = toMinor(x.amount, lim.decimals); } catch (e) { throw new BadRequestException({ message: (e as Error).message, field: `bets.${i}.amount` }); }
      if (v <= 0n) throw new BadRequestException({ message: 'Each chip must be above zero', field: `bets.${i}.amount` });
      return { type: x.type, value: x.value, amount: v };
    });
    const total = chips.reduce((s, x) => s + x.amount, 0n);
    const stake = this.engine.parseStake(fromMinor(total, lim.decimals), lim);
    // Worst case for the house: the pocket that pays the most across all chips.
    const worst = Array.from({ length: 37 }, (_, pocket) => chips.reduce((sum, x) => sum + x.amount * BigInt(roulettePayout(x, pocket)), 0n))
      .reduce((m, v) => (v > m ? v : m), 0n);
    if (worst > lim.maxPayout) {
      throw new BadRequestException({ message: `The most one spin can win is ${fromMinor(lim.maxPayout, lim.decimals)} ${lim.display}. Remove some chips.`, field: 'bets' });
    }
    const params = { bets: chips.map((x) => ({ type: x.type, value: x.value, amount: x.amount.toString() })) };
    return this.engine.playInstant(p, 'roulette', b.currency, stake, params, (input) => {
      const r = roulette(input, chips.map((x) => ({ type: x.type, value: x.value })));
      const payout = chips.reduce((s, x, i) => s + x.amount * BigInt(r.payouts[i]!), 0n);
      return { payout, outcome: { pocket: r.pocket, color: r.color, payouts: r.payouts } };
    });
  }

  // ------------------------------------------------------------ mines
  private minesView(round: RoundRow, edge: number, layout?: number[]) {
    const mines = Number(round.params.mines);
    const revealed = (round.state.revealed as number[] | undefined) ?? [];
    return {
      id: round.id, game: 'mines', currency: round.currency_code, stake: round.stake, payout: round.payout, status: round.status,
      mines, revealed, nonce: round.nonce,
      multiplier: round.status === 'settled' ? Number(round.multiplier) : minesMultiplier(mines, revealed.length, edge),
      nextMultiplier: round.status === 'active' && revealed.length < MINES_TILES - mines ? minesMultiplier(mines, revealed.length + 1, edge) : null,
      outcome: round.status === 'settled' ? round.outcome : null,
      layout: round.status === 'settled' ? layout ?? (round.outcome?.mines as number[] | undefined) : undefined,
    };
  }

  async minesStart(p: Player, b: Stake & { mines: number }) {
    const { stake } = await this.stake(b);
    const cfg = await this.engine.config('mines');
    const r = await this.engine.startRound(p, 'mines', b.currency, stake, { mines: b.mines }, async (c, round) => {
      const { rows } = await c.query<RoundRow>('UPDATE game_round SET state = $2 WHERE id = $1 RETURNING *', [round.id, { revealed: [] }]);
      return rows[0]!;
    });
    return { ...this.minesView(r.round, cfg.edge), serverSeedHash: r.serverSeedHash, clientSeed: r.clientSeed, balance: r.balance };
  }

  async minesReveal(userId: string, roundId: string, tile: number) {
    return this.engine.withRound(userId, roundId, 'mines', async (c, round, input, edge) => {
      const mines = Number(round.params.mines);
      const layout = minesLayout(input, mines);
      const revealed = [...((round.state.revealed as number[]) ?? [])];
      if (revealed.includes(tile)) throw new BadRequestException({ message: 'That tile is already open', field: 'tile' });
      await c.query('INSERT INTO round_action (round_id, action, payload) VALUES ($1, $2, $3)', [round.id, 'reveal', { tile }]);
      if (layout.includes(tile)) {
        const settled = await this.engine.settle(c, round, 0n, { mines: layout, hit: tile, revealed }, { revealed });
        return { ...this.minesView(settled, edge, layout), balance: await this.engine.availableBalance(c, userId, round.currency_code) };
      }
      revealed.push(tile);
      if (revealed.length === MINES_TILES - mines) {
        const payout = applyMultiplier(BigInt(round.stake), minesMultiplier(mines, revealed.length, edge));
        const settled = await this.engine.settle(c, round, payout, { mines: layout, revealed, cashedOut: true }, { revealed });
        return { ...this.minesView(settled, edge, layout), balance: await this.engine.availableBalance(c, userId, round.currency_code) };
      }
      const { rows } = await c.query<RoundRow>('UPDATE game_round SET state = $2 WHERE id = $1 RETURNING *', [round.id, { revealed }]);
      return { ...this.minesView(rows[0]!, edge), balance: await this.engine.availableBalance(c, userId, round.currency_code) };
    });
  }

  async minesCashout(userId: string, roundId: string) {
    return this.engine.withRound(userId, roundId, 'mines', async (c, round, input, edge) => {
      const mines = Number(round.params.mines);
      const revealed = (round.state.revealed as number[]) ?? [];
      if (revealed.length === 0) throw new BadRequestException('Open at least one tile before cashing out');
      await c.query('INSERT INTO round_action (round_id, action, payload) VALUES ($1, $2, $3)', [round.id, 'cashout', {}]);
      const layout = minesLayout(input, mines);
      const payout = applyMultiplier(BigInt(round.stake), minesMultiplier(mines, revealed.length, edge));
      const settled = await this.engine.settle(c, round, payout, { mines: layout, revealed, cashedOut: true });
      return { ...this.minesView(settled, edge, layout), balance: await this.engine.availableBalance(c, userId, round.currency_code) };
    });
  }

  async minesActive(userId: string) {
    const r = await this.engine.active(userId, 'mines');
    if (!r) return null;
    const cfg = await this.engine.config('mines');
    const s = await this.engine.seedInfo(r.seed_pair_id!);
    return { ...this.minesView(r, cfg.edge), serverSeedHash: s?.server_seed_hash, clientSeed: s?.client_seed };
  }

  // ------------------------------------------------------------ blackjack
  private bjView(round: RoundRow, s: BlackjackState) {
    return {
      id: round.id, game: 'blackjack', currency: round.currency_code, stake: round.stake, payout: round.payout, status: round.status, nonce: round.nonce,
      player: s.player, dealer: s.dealer, playerTotal: s.playerTotal, playerSoft: s.playerSoft, dealerTotal: s.dealerTotal,
      doubled: s.doubled, result: s.result, allowed: s.allowed, multiplier: round.multiplier === null ? null : Number(round.multiplier),
    };
  }

  private async bjSettleIfDone(c: Queryable, round: RoundRow, s: BlackjackState, actions: BlackjackAction[]) {
    if (s.status !== 'settled') {
      const { rows } = await c.query<RoundRow>('UPDATE game_round SET state = $2 WHERE id = $1 RETURNING *', [round.id, { actions }]);
      return rows[0]!;
    }
    const payout = applyMultiplier(BigInt(round.stake), s.payoutFactor);
    return this.engine.settle(c, round, payout, { player: s.player, dealer: s.dealer, playerTotal: s.playerTotal, dealerTotal: s.dealerTotal, result: s.result, doubled: s.doubled }, { actions });
  }

  async blackjackStart(p: Player, b: Stake) {
    const { lim, stake } = await this.stake(b);
    // A doubled blackjack-free win returns 4× the base stake; refuse stakes that could exceed the max payout.
    this.engine.assertPotential(stake, 4, lim);
    let view: ReturnType<GamesService['bjView']> | undefined;
    const r = await this.engine.startRound(p, 'blackjack', b.currency, stake, {}, async (c, round, input) => {
      const s = blackjack(input, []);
      const updated = await this.bjSettleIfDone(c, round, s, []);
      view = this.bjView(updated, s);
      return updated;
    });
    return { ...view!, serverSeedHash: r.serverSeedHash, clientSeed: r.clientSeed, balance: await this.balanceAfter(p.id, b.currency) };
  }

  async blackjackAction(p: Player, roundId: string, action: BlackjackAction) {
    return this.engine.withRound(p.id, roundId, 'blackjack', async (c, round, input) => {
      const actions = [...((round.state.actions as BlackjackAction[]) ?? []), action];
      let s: BlackjackState;
      try { s = blackjack(input, actions); } catch (e) { throw new BadRequestException((e as Error).message); }
      await c.query('INSERT INTO round_action (round_id, action, payload) VALUES ($1, $2, $3)', [round.id, action, {}]);
      if (action === 'double') {
        const extra = BigInt(round.stake);
        await this.rg.assertCanPlay(c, p.id, p.sessionId, round.currency_code, extra);
        await this.engine.debitStake(c, p.id, round.currency_code, extra, round.id, 'blackjack double', 'blackjack');
        const { rows } = await c.query<RoundRow>('UPDATE game_round SET stake = stake * 2 WHERE id = $1 RETURNING *', [round.id]);
        round = rows[0]!;
      }
      const updated = await this.bjSettleIfDone(c, round, s, actions);
      return { ...this.bjView(updated, s), balance: await this.engine.availableBalance(c, p.id, round.currency_code) };
    });
  }

  async blackjackActive(userId: string) {
    const r = await this.engine.active(userId, 'blackjack');
    if (!r) return null;
    const seed = await this.engine.seedInfo(r.seed_pair_id!);
    const state = blackjack(await this.engine.inputFor(r), (r.state.actions as BlackjackAction[]) ?? []);
    return { ...this.bjView(r, state), serverSeedHash: seed?.server_seed_hash, clientSeed: seed?.client_seed };
  }

  private async balanceAfter(userId: string, currency: string) {
    return this.engine.balance(userId, currency);
  }
}
