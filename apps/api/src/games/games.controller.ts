import {
  BaccaratBetSchema, CatwalkBetSchema, KenoBetSchema, LadderGameSchema, LadderStartSchema, LadderStepSchema, MarketBetSchema, PokerDrawSchema, PokerStartSchema, QuickBetSchema, QuickGameSchema, SlotBetSchema, SlotGameSchema, WheelBetSchema, YarnBetSchema, BlackjackActionSchema, BlackjackStartSchema, ClientSeedSchema, CoinflipBetSchema, CrashBetSchema, DiceBetSchema,
  LimboBetSchema, MinesRevealSchema, MinesStartSchema, PlinkoBetSchema, RouletteBetSchema,
} from '@nocta/contracts';
import { Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { LadderGame, QuickGame } from '@nocta/fair';
import type { Request } from 'express';
import type { z } from 'zod';
import type { AuthedRequest } from '../auth/request-context.js';
import { SessionGuard } from '../auth/session.guard.js';
import { IdempotencyService } from '../common/idempotency.service.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { FeedService } from '../live/feed.service.js';
import { CrashService } from './crash.service.js';
import { GameEngine, type Player } from './engine.service.js';
import { GamesService } from './games.service.js';
import { SeedsService } from './seeds.service.js';

const player = (req: AuthedRequest): Player => ({ id: req.user.id, sessionId: req.user.sessionId });
type In<S extends z.ZodType> = z.infer<S>;

/** Public game information: catalogue, limits and the crash room state. */
@ApiTags('games')
@Controller('v1/games')
export class GamesPublicController {
  constructor(private readonly engine: GameEngine, private readonly crash: CrashService, private readonly feed: FeedService) {}

  @Get('feed')
  @ApiOperation({ summary: 'Latest settled bets across the site, for the live feed. Player names are masked; "big" keeps wins of 2x or more.' })
  feedRows(@Query('kind') kind?: string) {
    return this.feed.latest({ big: kind === 'big' });
  }

  @Get()
  @ApiOperation({ summary: 'Games with their house edge, and per-currency min bet, max bet and max payout (minor units).' })
  catalogue() {
    return this.engine.catalogue();
  }

  @Get('crash/state')
  @ApiOperation({ summary: 'Crash room: current round (crash point and seed only after it crashes), bets, last 20 rounds, chain commitment.' })
  crashState(@Req() req: Request) {
    return this.crash.state((req as Partial<AuthedRequest>).user?.id);
  }
}

/**
 * Every bet endpoint takes an Idempotency-Key, so a retried request returns the original round
 * instead of placing a second bet. Outcomes are computed on the server from the player's seed pair.
 */
@ApiTags('games')
@Controller('v1/games')
@UseGuards(SessionGuard)
export class GamesController {
  constructor(
    private readonly games: GamesService,
    private readonly engine: GameEngine,
    private readonly crash: CrashService,
    private readonly seeds: SeedsService,
    private readonly idem: IdempotencyService,
  ) {}

  private once<T>(req: AuthedRequest, key: string | undefined, scope: string, body: unknown, fn: () => Promise<T>) {
    return this.idem.run(req.user.id, key, { scope, body }, fn);
  }

  @Post('dice/bet') @HttpCode(201) @ApiHeader({ name: 'Idempotency-Key', required: true })
  dice(@Req() req: AuthedRequest, @Headers('idempotency-key') k: string | undefined, @Body(new ZodPipe(DiceBetSchema)) b: In<typeof DiceBetSchema>) {
    return this.once(req, k, 'dice', b, () => this.games.dice(player(req), b));
  }

  @Post('limbo/bet') @HttpCode(201) @ApiHeader({ name: 'Idempotency-Key', required: true })
  limbo(@Req() req: AuthedRequest, @Headers('idempotency-key') k: string | undefined, @Body(new ZodPipe(LimboBetSchema)) b: In<typeof LimboBetSchema>) {
    return this.once(req, k, 'limbo', b, () => this.games.limbo(player(req), b));
  }

  @Post('coinflip/bet') @HttpCode(201) @ApiHeader({ name: 'Idempotency-Key', required: true })
  coinflip(@Req() req: AuthedRequest, @Headers('idempotency-key') k: string | undefined, @Body(new ZodPipe(CoinflipBetSchema)) b: In<typeof CoinflipBetSchema>) {
    return this.once(req, k, 'coinflip', b, () => this.games.coinflip(player(req), b));
  }

  @Post('plinko/bet') @HttpCode(201) @ApiHeader({ name: 'Idempotency-Key', required: true })
  plinko(@Req() req: AuthedRequest, @Headers('idempotency-key') k: string | undefined, @Body(new ZodPipe(PlinkoBetSchema)) b: In<typeof PlinkoBetSchema>) {
    return this.once(req, k, 'plinko', b, () => this.games.plinko(player(req), b));
  }

  @Post('baccarat/bet') @HttpCode(201) @ApiHeader({ name: 'Idempotency-Key', required: true })
  baccarat(@Req() req: AuthedRequest, @Headers('idempotency-key') k: string | undefined, @Body(new ZodPipe(BaccaratBetSchema)) b: In<typeof BaccaratBetSchema>) {
    return this.once(req, k, 'baccarat', b, () => this.games.baccarat(player(req), b));
  }

  @Post('roulette/bet') @HttpCode(201) @ApiHeader({ name: 'Idempotency-Key', required: true })
  roulette(@Req() req: AuthedRequest, @Headers('idempotency-key') k: string | undefined, @Body(new ZodPipe(RouletteBetSchema)) b: In<typeof RouletteBetSchema>) {
    return this.once(req, k, 'roulette', b, () => this.games.roulette(player(req), b));
  }

  @Post('keno/bet') @HttpCode(201) @ApiHeader({ name: 'Idempotency-Key', required: true })
  keno(@Req() req: AuthedRequest, @Headers('idempotency-key') k: string | undefined, @Body(new ZodPipe(KenoBetSchema)) b: In<typeof KenoBetSchema>) {
    return this.once(req, k, 'keno', b, () => this.games.keno(player(req), b));
  }

  @Post('wheel/bet') @HttpCode(201) @ApiHeader({ name: 'Idempotency-Key', required: true })
  wheel(@Req() req: AuthedRequest, @Headers('idempotency-key') k: string | undefined, @Body(new ZodPipe(WheelBetSchema)) b: In<typeof WheelBetSchema>) {
    return this.once(req, k, 'wheel', b, () => this.games.wheel(player(req), b));
  }

  // ---------------- slots
  @Post('market/bet') @HttpCode(201) @ApiHeader({ name: 'Idempotency-Key', required: true })
  market(@Req() req: AuthedRequest, @Headers('idempotency-key') k: string | undefined, @Body(new ZodPipe(MarketBetSchema)) b: In<typeof MarketBetSchema>) {
    return this.once(req, k, 'market', b, () => this.games.slot(player(req), 'market', b));
  }

  @Post('yarn/bet') @HttpCode(201) @ApiHeader({ name: 'Idempotency-Key', required: true })
  yarn(@Req() req: AuthedRequest, @Headers('idempotency-key') k: string | undefined, @Body(new ZodPipe(YarnBetSchema)) b: In<typeof YarnBetSchema>) {
    return this.once(req, k, 'yarn', b, () => this.games.slot(player(req), 'yarn', b));
  }

  @Post('catwalk/bet') @HttpCode(201) @ApiHeader({ name: 'Idempotency-Key', required: true })
  catwalk(@Req() req: AuthedRequest, @Headers('idempotency-key') k: string | undefined, @Body(new ZodPipe(CatwalkBetSchema)) b: In<typeof CatwalkBetSchema>) {
    return this.once(req, k, 'catwalk', b, () => this.games.slot(player(req), 'catwalk', b));
  }

  @Post('slot/:game/bet') @HttpCode(201) @ApiHeader({ name: 'Idempotency-Key', required: true })
  slot(@Req() req: AuthedRequest, @Headers('idempotency-key') k: string | undefined, @Param('game', new ZodPipe(SlotGameSchema)) game: In<typeof SlotGameSchema>, @Body(new ZodPipe(SlotBetSchema)) b: In<typeof SlotBetSchema>) {
    return this.once(req, k, game, b, () => this.games.slot(player(req), game, b));
  }

  // ---------------- one-tap games
  @Post('quick/:game/bet') @HttpCode(201) @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Cat Race, Crates, Gems, Lucky Scratch, Cat vs Dog, Sic Bo and Big Six. `pick` is the chosen option, or empty for gems and scratch.' })
  quick(@Req() req: AuthedRequest, @Headers('idempotency-key') k: string | undefined, @Param('game', new ZodPipe(QuickGameSchema)) game: QuickGame, @Body(new ZodPipe(QuickBetSchema)) b: In<typeof QuickBetSchema>) {
    return this.once(req, k, game, b, () => this.games.quick(player(req), game, b));
  }

  // ---------------- video poker
  @Post('poker/start') @HttpCode(201) @ApiHeader({ name: 'Idempotency-Key', required: true })
  pokerStart(@Req() req: AuthedRequest, @Headers('idempotency-key') k: string | undefined, @Body(new ZodPipe(PokerStartSchema)) b: In<typeof PokerStartSchema>) {
    return this.once(req, k, 'poker', b, () => this.games.pokerStart(player(req), b));
  }

  @Get('poker/active')
  pokerActive(@Req() req: AuthedRequest) {
    return this.games.pokerActive(req.user.id).then((r) => ({ round: r }));
  }

  @Post('poker/:id/draw') @HttpCode(200)
  @ApiOperation({ summary: 'Keeps the cards at the positions in `hold` (0 to 4), replaces the rest and settles the hand.' })
  pokerDraw(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(PokerDrawSchema)) b: In<typeof PokerDrawSchema>) {
    return this.games.pokerDraw(req.user.id, id, b.hold);
  }

  // ---------------- climb and cash out
  @Post('ladder/:game/start') @HttpCode(201) @ApiHeader({ name: 'Idempotency-Key', required: true })
  ladderStart(@Req() req: AuthedRequest, @Headers('idempotency-key') k: string | undefined, @Param('game', new ZodPipe(LadderGameSchema)) game: LadderGame, @Body(new ZodPipe(LadderStartSchema)) b: In<typeof LadderStartSchema>) {
    return this.once(req, k, game, b, () => this.games.ladderStart(player(req), game, b));
  }

  @Get('ladder/:game/active')
  ladderActive(@Req() req: AuthedRequest, @Param('game', new ZodPipe(LadderGameSchema)) game: LadderGame) {
    return this.games.ladderActive(req.user.id, game).then((r) => ({ round: r }));
  }

  @Post('ladder/:game/:id/step') @HttpCode(200)
  @ApiOperation({ summary: 'One move: higher, lower, same or skip (hilo), a tile or cup number (towers, cups), rock, paper or scissors (rps), go (street, balloon, alley). `step` is how many moves you have made so far.' })
  ladderStep(@Req() req: AuthedRequest, @Param('game', new ZodPipe(LadderGameSchema)) game: LadderGame, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(LadderStepSchema)) b: In<typeof LadderStepSchema>) {
    return this.games.ladderStep(req.user.id, game, id, b.action, b.step);
  }

  @Post('ladder/:game/:id/cashout') @HttpCode(200)
  ladderCashout(@Req() req: AuthedRequest, @Param('game', new ZodPipe(LadderGameSchema)) game: LadderGame, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.games.ladderCashout(req.user.id, game, id);
  }

  // ---------------- mines
  @Post('mines/start') @HttpCode(201) @ApiHeader({ name: 'Idempotency-Key', required: true })
  minesStart(@Req() req: AuthedRequest, @Headers('idempotency-key') k: string | undefined, @Body(new ZodPipe(MinesStartSchema)) b: In<typeof MinesStartSchema>) {
    return this.once(req, k, 'mines', b, () => this.games.minesStart(player(req), b));
  }

  @Get('mines/active')
  minesActive(@Req() req: AuthedRequest) {
    return this.games.minesActive(req.user.id).then((r) => ({ round: r }));
  }

  @Post('mines/:id/reveal') @HttpCode(200)
  minesReveal(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(MinesRevealSchema)) b: In<typeof MinesRevealSchema>) {
    return this.games.minesReveal(req.user.id, id, b.tile);
  }

  @Post('mines/:id/cashout') @HttpCode(200)
  minesCashout(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.games.minesCashout(req.user.id, id);
  }

  // ---------------- blackjack
  @Post('blackjack/start') @HttpCode(201) @ApiHeader({ name: 'Idempotency-Key', required: true })
  bjStart(@Req() req: AuthedRequest, @Headers('idempotency-key') k: string | undefined, @Body(new ZodPipe(BlackjackStartSchema)) b: In<typeof BlackjackStartSchema>) {
    return this.once(req, k, 'blackjack', b, () => this.games.blackjackStart(player(req), b));
  }

  @Get('blackjack/active')
  bjActive(@Req() req: AuthedRequest) {
    return this.games.blackjackActive(req.user.id).then((r) => ({ round: r }));
  }

  @Post('blackjack/:id/action') @HttpCode(200)
  bjAction(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(BlackjackActionSchema)) b: In<typeof BlackjackActionSchema>) {
    return this.games.blackjackAction(player(req), id, b.action, b.step);
  }

  // ---------------- crash
  @Post('crash/bet') @HttpCode(201) @ApiHeader({ name: 'Idempotency-Key', required: true })
  crashBet(@Req() req: AuthedRequest, @Headers('idempotency-key') k: string | undefined, @Body(new ZodPipe(CrashBetSchema)) b: In<typeof CrashBetSchema>) {
    return this.once(req, k, 'crash', b, () => this.crash.bet(player(req), b.currency, b.amount, b.autoCashout));
  }

  @Post('crash/cashout') @HttpCode(200)
  crashCashout(@Req() req: AuthedRequest) {
    return this.crash.cashout(req.user.id);
  }

  @Get('crash/me')
  @ApiOperation({ summary: 'Crash room state including your own bet.' })
  crashMine(@Req() req: AuthedRequest) {
    return this.crash.state(req.user.id);
  }

  // ---------------- history and seeds
  @Get('history')
  @ApiOperation({ summary: 'Your rounds, newest first. Pass ?game= and ?before= (ISO time) to page.' })
  history(@Req() req: AuthedRequest, @Query('game') game?: string, @Query('before') before?: string) {
    return this.engine.history(req.user.id, {
      game: game && /^[a-z]{3,16}$/.test(game) ? game : undefined,
      before: before && !Number.isNaN(Date.parse(before)) ? before : undefined,
    });
  }

  @Get('stats')
  @ApiOperation({ summary: 'Your settled rounds, wagered total, net result and best multiplier, overall and per game (US dollar equivalents).' })
  stats(@Req() req: AuthedRequest) { return this.engine.stats(req.user.id); }

  @Get('seeds')
  @ApiOperation({ summary: 'Your active seed pair (server seed hash, client seed, next nonce) and revealed past pairs.' })
  async seedsGet(@Req() req: AuthedRequest) {
    return { active: await this.seeds.active(req.user.id), revealed: await this.seeds.history(req.user.id) };
  }

  @Post('seeds/rotate') @HttpCode(200)
  @ApiOperation({ summary: 'Reveal the current server seed and start a new pair with your client seed.' })
  rotate(@Req() req: AuthedRequest, @Body(new ZodPipe(ClientSeedSchema)) b: In<typeof ClientSeedSchema>) {
    return this.seeds.rotate(req.user.id, b.clientSeed);
  }
}
