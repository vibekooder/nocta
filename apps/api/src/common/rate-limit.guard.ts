import { HttpException, HttpStatus, Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ENV, type Env } from '../config/env.js';
import { RedisService } from '../redis/redis.service.js';

/**
 * Fixed-window rate limit per client IP, stored in Redis so it holds across API instances.
 * Reads (GET/HEAD) get ten times the write budget, so live views such as the Crash room can poll
 * without starving bets and sign-ins.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(private readonly redis: RedisService, @Inject(ENV) private readonly env: Env) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();
    const window = Math.floor(Date.now() / 60_000);
    const read = req.method === 'GET' || req.method === 'HEAD';
    const key = `rl:${read ? 'r' : 'w'}:${req.ip ?? 'unknown'}:${window}`;
    const count = await this.redis.client.multi().incr(key).expire(key, 61).exec();
    const used = Number(count?.[0]?.[1] ?? 0);
    const limit = this.env.RATE_LIMIT_PER_MINUTE * (read ? 10 : 1);
    res.setHeader('X-RateLimit-Limit', limit);
    res.setHeader('X-RateLimit-Remaining', Math.max(0, limit - used));
    if (used > limit) throw new HttpException('Too many requests', HttpStatus.TOO_MANY_REQUESTS);
    return true;
  }
}
