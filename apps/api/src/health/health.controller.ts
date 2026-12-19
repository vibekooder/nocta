import { Controller, Get, HttpCode, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { DbService } from '../db/db.service.js';
import { RedisService } from '../redis/redis.service.js';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly db: DbService, private readonly redis: RedisService) {}

  @Get()
  @HttpCode(200)
  @ApiOkResponse({ description: 'API, database and Redis are reachable.' })
  async check() {
    const [database, redis] = await Promise.all([
      this.db.query<{ n: number }>('SELECT 1 AS n').then(() => 'ok' as const, () => 'down' as const),
      this.redis.client.ping().then(() => 'ok' as const, () => 'down' as const),
    ]);
    const body = { status: database === 'ok' && redis === 'ok' ? 'ok' : 'degraded', mode: 'sandbox', database, redis };
    if (body.status !== 'ok') throw new ServiceUnavailableException(body);
    return body;
  }
}
