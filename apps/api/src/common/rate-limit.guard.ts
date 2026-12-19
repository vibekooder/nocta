import { HttpException, HttpStatus, Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ENV, type Env } from '../config/env.js';
import { RedisService } from '../redis/redis.service.js';

/** Fixed-window rate limit per client IP, stored in Redis so it holds across API instances. */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(private readonly redis: RedisService, @Inject(ENV) private readonly env: Env) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();
    const window = Math.floor(Date.now() / 60_000);
    const key = `rl:${req.ip ?? 'unknown'}:${window}`;
    const count = await this.redis.client.multi().incr(key).expire(key, 61).exec();
    const used = Number(count?.[0]?.[1] ?? 0);
    const limit = this.env.RATE_LIMIT_PER_MINUTE;
    res.setHeader('X-RateLimit-Limit', limit);
    res.setHeader('X-RateLimit-Remaining', Math.max(0, limit - used));
    if (used > limit) throw new HttpException('Too many requests', HttpStatus.TOO_MANY_REQUESTS);
    return true;
  }
}
