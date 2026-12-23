import { fromMinor, toMinor } from '@nocta/contracts';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import {
  abyss, ABYSS_BUY_PRICE, ABYSS_MAX_WIN, ember, EMBER_BUY_PRICE, EMBER_MAX_WIN, storm, STORM_BUY_PRICE, STORM_MAX_WIN,
  catwalk, CATWALK_MAX_WIN, keno, kenoTable, ladder, ladderReveal, market, MARKET_BUY_PRICE, MARKET_MAX_WIN, wheel, wheelTable, yarn, YARN_BUY_PRICE, YARN_MAX_WIN,
  haul, HAUL_BUY_PRICE, HAUL_MAX_WIN, poker, POKER_HANDS, POKER_MAX_WIN, quick, quickOptions, quickTop, temple, TEMPLE_BUY_PRICE, TEMPLE_MAX_WIN, triple, TRIPLE_MAX_WIN, ways, WAYS_BUY_PRICE, WAYS_MAX_WIN, type QuickGame,
  type KenoRisk, type LadderGame, type LadderLevel, type LadderState, type SeedInput, type WheelRisk,
  baccarat, BACCARAT_PAYOUT, blackjack, coinflip, dice, diceMultiplier, limbo, minesLayout, minesMultiplier, MINES_TILES,
  plinko, plinkoTable, roulette, roulettePayout, type BaccaratSide, type BlackjackAction, type BlackjackRules, type BlackjackState, type CoinSide, type PlinkoRisk,
  type RouletteBet,
} from '@nocta/fair';
import type { Queryable } from '../db/db.service.js';
import { RgService } from '../rg/rg.service.js';
import { applyMultiplier, GameEngine, type Player, type RoundRow } from './engine.service.js';

interface Stake { currency: string; amount: string }

/** Slot rules live in @nocta/fair. `price` is the cost of buying the free spins in bets, 0 when not offered. */
const SLOTS = {
  market: { play: market, price: MARKET_BUY_PRICE, maxWin: MARKET_MAX_WIN },
  yarn: { play: yarn, price: YARN_BUY_PRICE, maxWin: YARN_MAX_WIN },
  catwalk: { play: (input: SeedInput) => catwalk(input), price: 0, maxWin: CATWALK_MAX_WIN },
  triple: { play: (input: SeedInput) => triple(input), price: 0, maxWin: TRIPLE_MAX_WIN },
  haul: { play: haul, price: HAUL_BUY_PRICE, maxWin: HAUL_MAX_WIN },
  ways: { play: ways, price: WAYS_BUY_PRICE, maxWin: WAYS_MAX_WIN },
  temple: { play: temple, price: TEMPLE_BUY_PRICE, maxWin: TEMPLE_MAX_WIN },
  storm: { play: storm, price: STORM_BUY_PRICE, maxWin: STORM_MAX_WIN },
  ember: { play: ember, price: EMBER_BUY_PRICE, maxWin: EMBER_MAX_WIN },
  abyss: { play: abyss, price: ABYSS_BUY_PRICE, maxWin: ABYSS_MAX_WIN },
};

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

  async keno(p: Player, b: Stake & { picks: number[]; risk: KenoRisk }) {
    const { lim, stake } = await this.stake(b);
    const cfg = await this.engine.config('keno');
    this.engine.assertPotential(stake, Math.max(...kenoTable(b.picks.length, b.risk, cfg.edge)), lim);
    return this.engine.playInstant(p, 'keno', b.currency, stake, { picks: b.picks, risk: b.risk }, (input, edge) => {
      const r = keno(input, b.picks, b.risk, edge);
      return { multiplier: r.multiplier, outcome: { drawn: r.drawn, hits: r.hits } };
    });
  }

  async wheel(p: Player, b: Stake & { segments: number; risk: WheelRisk }) {
    const { lim, stake } = await this.stake(b);
    const cfg = await this.engine.config('wheel');
    this.engine.assertPotential(stake, Math.max(...wheelTable(b.segments, b.risk, cfg.edge)), lim);
    return this.engine.playInstant(p, 'wheel', b.currency, stake, { segments: b.segments, risk: b.risk }, (input, edge) => {
      const r = wheel(input, b.segments, b.risk, edge);
      return { multiplier: r.multiplier, outcome: { segment: r.segment } };
    });
  }

  /** Cat Race, Crates, Gems, Lucky Scratch, Cat vs Dog, Sic Bo and Big Six: one option, one result. */
  async quick(p: Player, game: QuickGame, b: Stake & { pick: string }) {
    if (!quickOptions(game).includes(b.pick)) throw new BadRequestException({ message: 'Choose one of the options for this game', field: 'pick' });
    const { lim, stake } = await this.stake(b);
    const cfg = await this.engine.config(game);
    this.engine.assertPotential(stake, quickTop(game, b.pick, cfg.edge), lim);
    return this.engine.playInstant(p, game, b.currency, stake, { pick: b.pick }, (input, edge) => quick(input, game, b.pick, edge));
  }

  // ------------------------------------------------------------ slots
  /**
   * `amount` is the bet per spin. Buying the free spins charges `price` bets as one stake, so balance,
   * responsible-gambling limits and rakeback all see what the player really paid.
   */
  async slot(p: Player, code: keyof typeof SLOTS, b: Stake & { buy?: boolean }) {
    const game = SLOTS[code];
    const lim = await this.engine.limits(b.currency, code);
    const bet = this.engine.parseStake(b.amount, lim);
    const buy = Boolean(b.buy && game.price);
    const stake = buy ? bet * BigInt(game.price) : bet;
    if (stake > lim.maxBet) throw new BadRequestException({ message: `Free spins cost ${game.price} bets, and one round can cost at most ${fromMinor(lim.maxBet, lim.decimals)} ${lim.display}. Lower your bet.`, field: 'amount' });
    this.engine.assertPotential(bet, game.maxWin, lim);
    return this.engine.playInstant(p, code, b.currency, stake, { bet: bet.toString(), buy }, (input) => {
      const { total, ...rest } = game.play(input, buy);
      return { payout: (bet * BigInt(total)) / 100n, outcome: { ...rest, total } };
    });
  }

  // ------------------------------------------------------------ climb and cash out
  private ladderView(round: RoundRow, input: SeedInput, edge: number) {
    const game = round.game_code as LadderGame;
    const level = round.params.level as LadderLevel;
    const actions = (round.state.actions as string[] | undefined) ?? [];
    const s = ladder(input, game, level, actions, edge);
    const settled = round.status === 'settled';
    return {
      id: round.id, game, currency: round.currency_code, stake: round.stake, payout: round.payout, status: round.status, level, actions,
      steps: s.steps, multiplier: settled ? Number(round.multiplier) : s.multiplier, next: settled ? {} : s.next, lost: s.status === 'lost',
      view: settled ? { ...s.view, ...ladderReveal(input, game, level) } : s.view, nonce: round.nonce,
    };
  }

  async ladderStart(p: Player, game: LadderGame, b: Stake & { level: LadderLevel }) {
    const { stake } = await this.stake(b);
    const r = await this.engine.startRound(p, game, b.currency, stake, { level: b.level });
    return { ...this.ladderView(r.round, await this.engine.inputFor(r.round), Number(r.round.house_edge)), balance: r.balance };
  }

  async ladderStep(userId: string, game: LadderGame, roundId: string, action: string, step: number) {
    return this.engine.withRound(userId, roundId, game, async (c, round, input) => {
      const edge = Number(round.house_edge);
      const level = round.params.level as LadderLevel;
      const before = (round.state.actions as string[] | undefined) ?? [];
      if (step !== before.length) throw new ConflictException('That move was already made');
      const lim = await this.engine.limits(round.currency_code);
      const stake = BigInt(round.stake);
      const next = ladder(input, game, level, before, edge).next[action];
      if (next === undefined && action !== 'skip') throw new BadRequestException({ message: 'That move is not available now', field: 'action' });
      if (next !== undefined && applyMultiplier(stake, next) > lim.maxPayout) {
        throw new BadRequestException({ message: `The next step would pass the maximum win of ${fromMinor(lim.maxPayout, lim.decimals)} ${lim.display}. Cash out to collect.`, field: 'action' });
      }
      const actions = [...before, action];
      let s: LadderState;
      try { s = ladder(input, game, level, actions, edge); } catch (e) { throw new BadRequestException({ message: (e as Error).message, field: 'action' }); }
      await c.query('INSERT INTO round_action (round_id, action, payload) VALUES ($1, $2, $3)', [round.id, 'step', { action }]);
      // Reaching the top pays out by itself; a round that only skipped cards gets its stake back.
      const updated = s.status === 'active'
        ? (await c.query<RoundRow>('UPDATE game_round SET state = $2 WHERE id = $1 RETURNING *', [round.id, { actions }])).rows[0]!
        : await this.engine.settle(c, round, applyMultiplier(stake, s.multiplier), { ...s.view, ...ladderReveal(input, game, level), steps: s.steps, lost: s.status === 'lost' }, { actions });
      return { ...this.ladderView(updated, input, edge), balance: await this.engine.availableBalance(c, userId, round.currency_code) };
    });
  }

  async ladderCashout(userId: string, game: LadderGame, roundId: string) {
    return this.engine.withRound(userId, roundId, game, async (c, round, input) => {
      const edge = Number(round.house_edge);
      const level = round.params.level as LadderLevel;
      const actions = (round.state.actions as string[] | undefined) ?? [];
      const s = ladder(input, game, level, actions, edge);
      if (s.steps === 0) throw new BadRequestException('Take at least one step first');
      await c.query('INSERT INTO round_action (round_id, action) VALUES ($1, $2)', [round.id, 'cashout']);
      const settled = await this.engine.settle(c, round, applyMultiplier(BigInt(round.stake), s.multiplier), { ...s.view, ...ladderReveal(input, game, level), steps: s.steps, cashedOut: true }, { actions });
      return { ...this.ladderView(settled, input, edge), balance: await this.engine.availableBalance(c, userId, round.currency_code) };
    });
  }

  async ladderActive(userId: string, game: LadderGame) {
    const round = await this.engine.active(userId, game);
    return round ? this.ladderView(round, await this.engine.inputFor(round), Number(round.house_edge)) : null;
  }

  // ------------------------------------------------------------ video poker
  private pokerView(round: RoundRow, input: SeedInput) {
    const hold = round.state.hold as number[] | undefined;
    const s = poker(input, hold);
    return {
      id: round.id, game: 'poker', currency: round.currency_code, stake: round.stake, payout: round.payout, status: round.status, nonce: round.nonce,
      cards: s.cards, hold: hold ?? [], hand: s.hand, multiplier: round.status === 'settled' ? Number(round.multiplier) : s.multiplier,
    };
  }

  async pokerStart(p: Player, b: Stake) {
    const lim = await this.engine.limits(b.currency, 'poker');
    const stake = this.engine.parseStake(b.amount, lim);
    this.engine.assertPotential(stake, POKER_MAX_WIN, lim);
    const r = await this.engine.startRound(p, 'poker', b.currency, stake, {});
    return { ...this.pokerView(r.round, await this.engine.inputFor(r.round)), balance: r.balance };
  }

  async pokerDraw(userId: string, roundId: string, hold: number[]) {
    return this.engine.withRound(userId, roundId, 'poker', async (c, round, input) => {
      const s = poker(input, hold);
      await c.query('INSERT INTO round_action (round_id, action, payload) VALUES ($1, $2, $3)', [round.id, 'draw', { hold }]);
      const settled = await this.engine.settle(c, round, applyMultiplier(BigInt(round.stake), s.multiplier),
        { cards: s.cards, hand: s.hand === null ? null : POKER_HANDS[s.hand]!.name }, { actions: hold.map(String), hold });
      return { ...this.pokerView(settled, input), balance: await this.engine.availableBalance(c, userId, round.currency_code) };
    });
  }

  async pokerActive(userId: string) {
    const round = await this.engine.active(userId, 'poker');
    return round ? this.pokerView(round, await this.engine.inputFor(round)) : null;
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
  /** Rounds from before split and insurance have no `rules` and keep the rules they started with. */
  private bjReplay(round: RoundRow, input: SeedInput, actions: BlackjackAction[]) {
    return blackjack(input, actions, (round.params.rules as BlackjackRules | undefined) ?? 1);
  }

  private bjView(round: RoundRow, s: BlackjackState, actions: BlackjackAction[]) {
    return {
      id: round.id, game: 'blackjack', currency: round.currency_code, stake: round.stake, payout: round.payout, status: round.status, nonce: round.nonce,
      hands: s.hands, turn: s.turn, dealer: s.dealer, dealerTotal: s.dealerTotal, insured: s.insured, insuranceWon: s.insuranceReturn > 0,
      result: s.result, allowed: s.allowed, step: actions.length, multiplier: round.multiplier === null ? null : Number(round.multiplier),
    };
  }

  private async bjSettleIfDone(c: Queryable, round: RoundRow, s: BlackjackState, actions: BlackjackAction[]) {
    if (s.status !== 'settled') {
      const { rows } = await c.query<RoundRow>('UPDATE game_round SET state = $2 WHERE id = $1 RETURNING *', [round.id, { ...round.state, actions }]);
      return rows[0]!;
    }
    const insurance = BigInt((round.state.insurance as string | undefined) ?? 0);
    const base = (BigInt(round.stake) - insurance) / BigInt(s.staked);
    const payout = applyMultiplier(base, s.returned) + insurance * BigInt(s.insuranceReturn);
    return this.engine.settle(c, round, payout, { hands: s.hands, dealer: s.dealer, dealerTotal: s.dealerTotal, result: s.result, insured: s.insured }, { ...round.state, actions });
  }

  async blackjackStart(p: Player, b: Stake) {
    const { lim, stake } = await this.stake(b);
    // Splitting and doubling both hands returns up to 8 times the first bet; refuse stakes that could exceed the max payout.
    this.engine.assertPotential(stake, 8, lim);
    let view: ReturnType<GamesService['bjView']> | undefined;
    const r = await this.engine.startRound(p, 'blackjack', b.currency, stake, { rules: 2 }, async (c, round, input) => {
      const s = this.bjReplay(round, input, []);
      const updated = await this.bjSettleIfDone(c, round, s, []);
      view = this.bjView(updated, s, []);
      return updated;
    });
    return { ...view!, serverSeedHash: r.serverSeedHash, clientSeed: r.clientSeed, balance: await this.balanceAfter(p.id, b.currency) };
  }

  async blackjackAction(p: Player, roundId: string, action: BlackjackAction, step?: number) {
    return this.engine.withRound(p.id, roundId, 'blackjack', async (c, round, input) => {
      const before = (round.state.actions as BlackjackAction[]) ?? [];
      if (step !== undefined && step !== before.length) throw new ConflictException('That move was already made');
      const actions = [...before, action];
      const was = this.bjReplay(round, input, before);
      let s: BlackjackState;
      try { s = this.bjReplay(round, input, actions); } catch (e) { throw new BadRequestException((e as Error).message); }
      await c.query('INSERT INTO round_action (round_id, action, payload) VALUES ($1, $2, $3)', [round.id, action, {}]);
      const base = (BigInt(round.stake) - BigInt((round.state.insurance as string | undefined) ?? 0)) / BigInt(was.staked);
      const extra = action === 'insure' ? base / 2n : action === 'double' || action === 'split' ? base : 0n;
      if (extra > 0n) {
        await this.rg.assertCanPlay(c, p.id, p.sessionId, round.currency_code, extra);
        await this.engine.debitStake(c, p.id, round.currency_code, extra, round.id, `blackjack ${action === 'insure' ? 'insurance' : action}`, 'blackjack');
        const { rows } = await c.query<RoundRow>('UPDATE game_round SET stake = stake + $2, state = $3 WHERE id = $1 RETURNING *',
          [round.id, extra.toString(), action === 'insure' ? { ...round.state, insurance: extra.toString() } : round.state]);
        round = rows[0]!;
      }
      const updated = await this.bjSettleIfDone(c, round, s, actions);
      return { ...this.bjView(updated, s, actions), balance: await this.engine.availableBalance(c, p.id, round.currency_code) };
    });
  }

  async blackjackActive(userId: string) {
    const r = await this.engine.active(userId, 'blackjack');
    if (!r) return null;
    const seed = await this.engine.seedInfo(r.seed_pair_id!);
    const actions = (r.state.actions as BlackjackAction[]) ?? [];
    return { ...this.bjView(r, this.bjReplay(r, await this.engine.inputFor(r), actions), actions), serverSeedHash: seed?.server_seed_hash, clientSeed: seed?.client_seed };
  }

  private async balanceAfter(userId: string, currency: string) {
    return this.engine.balance(userId, currency);
  }
}
