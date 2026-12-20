import { BadRequestException, ConflictException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DbService } from '../db/db.service.js';

/**
 * Exactly-once execution of a write request per (user, Idempotency-Key). A retry with the same
 * key and body gets the stored response; the same key with a different body is refused.
 */
@Injectable()
export class IdempotencyService {
  constructor(private readonly db: DbService) {}

  async run<T>(userId: string, key: string | undefined, body: unknown, fn: () => Promise<T>): Promise<T> {
    if (!key || !/^[A-Za-z0-9_-]{8,100}$/.test(key)) {
      throw new BadRequestException('An Idempotency-Key header (8 to 100 letters, digits, - or _) is required');
    }
    const hash = createHash('sha256').update(JSON.stringify(body ?? null)).digest();
    const inserted = await this.db.query(
      `INSERT INTO idempotency_key (user_id, key, request_hash) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING key`,
      [userId, key, hash],
    );
    if (inserted.length === 0) {
      const prior = await this.db.one<{ request_hash: Buffer; response_body: T | null }>(
        'SELECT request_hash, response_body FROM idempotency_key WHERE user_id = $1 AND key = $2', [userId, key],
      );
      if (!prior || !prior.request_hash.equals(hash)) throw new UnprocessableEntityException('This Idempotency-Key was already used for a different request');
      if (prior.response_body === null) throw new ConflictException('The original request is still being processed');
      return prior.response_body;
    }
    try {
      const result = await fn();
      await this.db.query('UPDATE idempotency_key SET response_status = 200, response_body = $3 WHERE user_id = $1 AND key = $2',
        [userId, key, JSON.stringify(result)]);
      return result;
    } catch (err) {
      // Failed requests may be retried with the same key.
      await this.db.query('DELETE FROM idempotency_key WHERE user_id = $1 AND key = $2', [userId, key]);
      throw err;
    }
  }
}
