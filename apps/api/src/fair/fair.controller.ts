import { abyss, ember, storm, catwalk, kenoDraw, ladder, LADDER_GAMES, LADDER_LEVELS, ladderReveal, haul, poker, quick, QUICK_GAMES, temple, triple, ways, market, wheel, WHEEL_SEGMENTS, yarn, baccarat, blackjack, BLACKJACK_ACTIONS, coinflip, crashPoint, diceRoll, drawCards, hashServerSeed, limboResult, minesLayout, plinko, pocketColor, roulettePocket, verifyChainLink } from '@nocta/fair';
import { BadRequestException, Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBody, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe.js';

const EDGE = 0.01;
const seed = {
  serverSeed: z.string().regex(/^[0-9a-f]{64}$/i, '64 hex characters').transform((s) => s.toLowerCase()),
  clientSeed: z.string().min(1).max(64),
  nonce: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
};
export const VerifySchema = z.discriminatedUnion('game', [
  z.object({ game: z.literal('dice'), ...seed }),
  z.object({ game: z.literal('limbo'), ...seed }),
  z.object({ game: z.literal('coinflip'), ...seed }),
  z.object({ game: z.literal('roulette'), ...seed }),
  z.object({ game: z.literal('mines'), mines: z.number().int().min(1).max(24), ...seed }),
  z.object({ game: z.literal('plinko'), rows: z.number().int().min(8).max(16), risk: z.enum(['low', 'medium', 'high']), ...seed }),
  z.object({ game: z.literal('keno'), ...seed }),
  z.object({ game: z.literal('wheel'), segments: z.number().refine((n) => (WHEEL_SEGMENTS as readonly number[]).includes(n), '10, 20, 30 or 50'), risk: z.enum(['low', 'medium', 'high']), ...seed }),
  z.object({ game: z.literal('market'), buy: z.boolean().default(false), ...seed }),
  z.object({ game: z.literal('yarn'), buy: z.boolean().default(false), ...seed }),
  z.object({ game: z.literal('catwalk'), ...seed }),
  z.object({ game: z.literal('triple'), ...seed }),
  z.object({ game: z.enum(['haul', 'ways', 'temple', 'storm', 'ember', 'abyss']), buy: z.boolean().default(false), ...seed }),
  z.object({ game: z.enum(QUICK_GAMES), pick: z.string().max(10).default(''), ...seed }),
  z.object({ game: z.literal('poker'), hold: z.array(z.number().int().min(0).max(4)).max(5).optional(), ...seed }),
  z.object({ game: z.enum(LADDER_GAMES), level: z.enum(LADDER_LEVELS).default('medium'), actions: z.array(z.string().max(8)).max(60).default([]), ...seed }),
  z.object({ game: z.literal('cards'), count: z.number().int().min(1).max(52), ...seed }),
  z.object({ game: z.literal('baccarat'), ...seed }),
  z.object({ game: z.literal('blackjack'), actions: z.array(z.enum(BLACKJACK_ACTIONS)).max(40).default([]), rules: z.union([z.literal(1), z.literal(2)]).default(2), ...seed }),
  z.object({
    game: z.literal('crash'),
    roundSeed: z.string().regex(/^[0-9a-f]{64}$/i, '64 hex characters').transform((s) => s.toLowerCase()),
    salt: z.string().min(1).max(128),
    commitment: z.string().regex(/^[0-9a-f]{64}$/i, '64 hex characters').transform((s) => s.toLowerCase()).optional(),
  }),
]);
type Verify = z.infer<typeof VerifySchema>;

@ApiTags('fairness')
@Controller('v1/fair')
export class FairController {
  @Post('verify')
  @HttpCode(200)
  @ApiBody({ description: 'Revealed server seed, client seed, nonce, and the game with its parameters.', schema: { example: { game: 'dice', serverSeed: 'a'.repeat(64), clientSeed: 'my-seed', nonce: 0 } } })
  @ApiOkResponse({ description: 'The outcome recomputed by the server, plus the SHA-256 commitment of the server seed.' })
  verify(@Body(new ZodPipe(VerifySchema)) body: Verify) {
    if (body.game === 'crash') {
      // Rounds are played from the start of the chain, so a revealed seed is at most ~20,000 hashes from the commitment.
      const steps = body.commitment ? verifyChainLink(body.roundSeed, body.commitment, 25_000) : null;
      return { game: body.game, crashPoint: crashPoint(body.roundSeed, body.salt, EDGE), chainSteps: steps, linksToCommitment: body.commitment ? steps !== null : null };
    }
    const input = { serverSeed: body.serverSeed, clientSeed: body.clientSeed, nonce: body.nonce };
    const serverSeedHash = hashServerSeed(input.serverSeed);
    switch (body.game) {
      case 'dice': return { game: body.game, serverSeedHash, roll: diceRoll(input) };
      case 'limbo': return { game: body.game, serverSeedHash, result: limboResult(input, EDGE) };
      case 'coinflip': return { game: body.game, serverSeedHash, side: coinflip(input, 'heads', EDGE).side };
      case 'roulette': { const pocket = roulettePocket(input); return { game: body.game, serverSeedHash, pocket, color: pocketColor(pocket) }; }
      case 'mines': return { game: body.game, serverSeedHash, mines: minesLayout(input, body.mines) };
      case 'plinko': return { game: body.game, serverSeedHash, ...plinko(input, body.rows, body.risk, EDGE) };
      case 'keno': return { game: body.game, serverSeedHash, drawn: kenoDraw(input) };
      case 'wheel': return { game: body.game, serverSeedHash, ...wheel(input, body.segments, body.risk, EDGE) };
      case 'market': return { game: body.game, serverSeedHash, ...market(input, body.buy) };
      case 'yarn': return { game: body.game, serverSeedHash, ...yarn(input, body.buy) };
      case 'catwalk': return { game: body.game, serverSeedHash, ...catwalk(input) };
      case 'triple': return { game: body.game, serverSeedHash, ...triple(input) };
      case 'haul': case 'ways': case 'temple': case 'storm': case 'ember': case 'abyss': return { game: body.game, serverSeedHash, ...{ haul, ways, temple, storm, ember, abyss }[body.game](input, body.buy) };
      case 'poker': return { game: body.game, serverSeedHash, ...poker(input, body.hold) };
      case 'race': case 'crates': case 'gems': case 'scratch': case 'versus': case 'sicbo': case 'bigsix': {
        try { return { game: body.game, serverSeedHash, ...quick(input, body.game, body.pick, EDGE) }; }
        catch (e) { throw new BadRequestException((e as Error).message); }
      }
      case 'hilo': case 'towers': case 'street': case 'balloon': case 'cups': case 'rps': case 'alley': {
        try { return { game: body.game, serverSeedHash, ...ladder(input, body.game, body.level, body.actions, EDGE), ...ladderReveal(input, body.game, body.level) }; }
        catch (e) { throw new BadRequestException((e as Error).message); }
      }
      case 'cards': return { game: body.game, serverSeedHash, cards: drawCards(input, body.count) };
      case 'baccarat': { const r = baccarat(input, 'player'); return { game: body.game, serverSeedHash, player: r.player, banker: r.banker, playerTotal: r.playerTotal, bankerTotal: r.bankerTotal, winner: r.winner }; }
      case 'blackjack': {
        try { const r = blackjack(input, body.actions, body.rules); return { game: body.game, serverSeedHash, ...r }; }
        catch (e) { throw new BadRequestException((e as Error).message); }
      }
    }
  }
}
