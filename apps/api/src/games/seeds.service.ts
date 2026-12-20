import { generateClientSeed, generateServerSeed, hashServerSeed, type SeedInput } from '@nocta/fair';
import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { decrypt, encrypt } from '../auth/crypto.js';
import { ENV, type Env } from '../config/env.js';
import { DbService, type Queryable } from '../db/db.service.js';

export interface LockedSeed { id: string; nonce: number; input: SeedInput; serverSeedHash: string }

/**
 * Provably fair seed pairs. The server seed is generated with a CSPRNG, committed by its SHA-256
 * hash, encrypted at rest, and revealed only when the player rotates to a new pair.
 */
@Injectable()
export class SeedsService {
  constructor(private readonly db: DbService, @Inject(ENV) private readonly env: Env) {}

  private async ensure(c: Queryable, userId: string) {
    const serverSeed = generateServerSeed();
    await c.query(
      `INSERT INTO seed_pair (user_id, server_seed_enc, server_seed_hash, client_seed) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id) WHERE revealed_at IS NULL DO NOTHING`,
      [userId, encrypt(serverSeed, this.env.APP_ENCRYPTION_KEY), hashServerSeed(serverSeed), generateClientSeed()],
    );
  }

  async active(userId: string) {
    await this.ensure(this.db.pool, userId);
    const r = await this.db.one<{ id: string; server_seed_hash: string; client_seed: string; nonce: number; created_at: Date }>(
      'SELECT id, server_seed_hash, client_seed, nonce, created_at FROM seed_pair WHERE user_id = $1 AND revealed_at IS NULL', [userId],
    );
    return { id: r!.id, serverSeedHash: r!.server_seed_hash, clientSeed: r!.client_seed, nonce: r!.nonce, createdAt: r!.created_at };
  }

  /** Locks the user's active pair for the rest of the transaction. This also serialises the user's bets. */
  async lockActive(c: Queryable, userId: string): Promise<LockedSeed> {
    await this.ensure(c, userId);
    const { rows } = await c.query<{ id: string; server_seed_enc: Buffer; server_seed_hash: string; client_seed: string; nonce: number }>(
      'SELECT id, server_seed_enc, server_seed_hash, client_seed, nonce FROM seed_pair WHERE user_id = $1 AND revealed_at IS NULL FOR UPDATE', [userId],
    );
    const r = rows[0]!;
    return { id: r.id, nonce: r.nonce, serverSeedHash: r.server_seed_hash, input: { serverSeed: decrypt(r.server_seed_enc, this.env.APP_ENCRYPTION_KEY), clientSeed: r.client_seed, nonce: r.nonce } };
  }

  async consumeNonce(c: Queryable, seedId: string) {
    await c.query('UPDATE seed_pair SET nonce = nonce + 1 WHERE id = $1', [seedId]);
  }

  /** Seed input for a round already in play (multistep games); the pair cannot be revealed meanwhile. */
  async inputFor(c: Queryable, seedId: string, nonce: number): Promise<SeedInput> {
    const { rows } = await c.query<{ server_seed_enc: Buffer; client_seed: string }>('SELECT server_seed_enc, client_seed FROM seed_pair WHERE id = $1', [seedId]);
    return { serverSeed: decrypt(rows[0]!.server_seed_enc, this.env.APP_ENCRYPTION_KEY), clientSeed: rows[0]!.client_seed, nonce };
  }

  /** Reveals the current server seed and starts a new pair with the given (or a random) client seed. */
  async rotate(userId: string, clientSeed?: string) {
    return this.db.tx(async (c) => {
      const cur = await this.lockActive(c, userId);
      const open = await c.query('SELECT 1 FROM game_round WHERE seed_pair_id = $1 AND status = $2 LIMIT 1', [cur.id, 'active']);
      if (open.rowCount) throw new ConflictException('Finish your open Mines or Blackjack game before changing seeds.');
      await c.query('UPDATE seed_pair SET revealed_at = now(), revealed_seed = $2 WHERE id = $1', [cur.id, cur.input.serverSeed]);
      const serverSeed = generateServerSeed();
      const nextClient = clientSeed ?? generateClientSeed();
      const { rows } = await c.query<{ id: string; created_at: Date }>(
        `INSERT INTO seed_pair (user_id, server_seed_enc, server_seed_hash, client_seed) VALUES ($1, $2, $3, $4) RETURNING id, created_at`,
        [userId, encrypt(serverSeed, this.env.APP_ENCRYPTION_KEY), hashServerSeed(serverSeed), nextClient],
      );
      return {
        revealed: { id: cur.id, serverSeed: cur.input.serverSeed, serverSeedHash: cur.serverSeedHash, clientSeed: cur.input.clientSeed, nonce: cur.nonce },
        active: { id: rows[0]!.id, serverSeedHash: hashServerSeed(serverSeed), clientSeed: nextClient, nonce: 0, createdAt: rows[0]!.created_at },
      };
    });
  }

  async history(userId: string) {
    return this.db.query(
      `SELECT s.id, s.server_seed_hash AS "serverSeedHash", s.revealed_seed AS "serverSeed", s.client_seed AS "clientSeed",
              s.nonce AS "bets", s.created_at AS "createdAt", s.revealed_at AS "revealedAt"
         FROM seed_pair s WHERE s.user_id = $1 AND s.revealed_at IS NOT NULL ORDER BY s.revealed_at DESC LIMIT 50`, [userId],
    );
  }
}
