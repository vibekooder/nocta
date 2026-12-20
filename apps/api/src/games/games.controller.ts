import {
  BaccaratBetSchema, BlackjackActionSchema, BlackjackStartSchema, ClientSeedSchema, CoinflipBetSchema, CrashBetSchema, DiceBetSchema,
  LimboBetSchema, MinesRevealSchema, MinesStartSchema, PlinkoBetSchema, RouletteBetSchema,
} from '@nocta/contracts';
import { Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { z } from 'zod';
import type { AuthedRequest } from '../auth/request-context.js';
import { SessionGuard } from '../auth/session.guard.js';
import { IdempotencyService } from '../common/idempotency.service.js';
import { ZodPipe } from '../common/zod.pipe.js';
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
  constructor(private readonly engine: GameEngine, private readonly crash: CrashService) {}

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
    return this.games.blackjackAction(player(req), id, b.action);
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
