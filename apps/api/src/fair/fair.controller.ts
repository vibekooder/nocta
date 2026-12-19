import { coinflip, diceRoll, drawCards, hashServerSeed, limboResult, minesLayout, plinko, roulettePocket } from '@nocta/fair';
import { Body, Controller, HttpCode, Post } from '@nestjs/common';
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
  z.object({ game: z.literal('cards'), count: z.number().int().min(1).max(52), ...seed }),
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
    const input = { serverSeed: body.serverSeed, clientSeed: body.clientSeed, nonce: body.nonce };
    const serverSeedHash = hashServerSeed(input.serverSeed);
    switch (body.game) {
      case 'dice': return { game: body.game, serverSeedHash, roll: diceRoll(input) };
      case 'limbo': return { game: body.game, serverSeedHash, result: limboResult(input, EDGE) };
      case 'coinflip': return { game: body.game, serverSeedHash, side: coinflip(input, 'heads', EDGE).side };
      case 'roulette': return { game: body.game, serverSeedHash, pocket: roulettePocket(input) };
      case 'mines': return { game: body.game, serverSeedHash, mines: minesLayout(input, body.mines) };
      case 'plinko': return { game: body.game, serverSeedHash, ...plinko(input, body.rows, body.risk, EDGE) };
      case 'cards': return { game: body.game, serverSeedHash, cards: drawCards(input, body.count) };
    }
  }
}
