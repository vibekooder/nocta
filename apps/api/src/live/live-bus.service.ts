import type { ChatMessage, CrashEvent, FeedRow } from '@nocta/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import { RedisService } from '../redis/redis.service.js';

export type LiveEvent =
  | { type: 'bet'; data: FeedRow } | { type: 'chat'; data: ChatMessage } | { type: 'chat-remove'; data: { id: number } } | { type: 'crash'; data: CrashEvent };

/** Redis pub/sub between API instances. Every instance writes what arrives here to its own open streams. */
@Injectable()
export class LiveBus {
  /** Several databases can share one Redis (tests next to dev), so keys carry the database name. */
  readonly prefix: string;
  constructor(private readonly redis: RedisService, @Inject(ENV) env: Env) {
    this.prefix = `live:${new URL(env.DATABASE_URL).pathname.slice(1)}:`;
  }
  publish(e: LiveEvent) { return this.redis.client.publish(`${this.prefix}events`, JSON.stringify(e)); }
}
