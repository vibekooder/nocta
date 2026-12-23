import 'reflect-metadata';
import { hashServerSeed, raffleTickets } from '@nocta/fair';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { CompeteService, period } from '../src/compete/compete.service.js';
import { loadEnv } from '../src/config/env.js';
import { ReconciliationService } from '../src/ops/reconciliation.service.js';
import { TEST_DATABASE_URL } from './db-url.js';

const env = loadEnv({
  PLATFORM_MODE: 'sandbox', COMPETE_TICK_MS: '0', DATABASE_URL: TEST_DATABASE_URL, CRASH_TICK_MS: '0', BONUS_SWEEP_MS: '0', LIVE_TICK_MS: '0',
  REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379', RATE_LIMIT_PER_MINUTE: '100000', APP_ENCRYPTION_KEY: 'ef'.repeat(32), SIM_BLOCK_MS: '0',
});
const db = new pg.Pool({ connectionString: env.DATABASE_URL });
const run = Date.now().toString(36);
const PASSWORD = 'correct horse battery';
let app: INestApplication;
let compete: CompeteService;

// A week far from any other test's rounds. Rounds are written straight to the table with fixed times.
const MONDAY = new Date(Date.UTC(2031, 0, 6));
const at = (days: number, hours = 0) => new Date(MONDAY.getTime() + days * 86_400_000 + hours * 3_600_000);

async function user(name: string) {
  const email = `c-${name}.${run}@example.test`;
  await request(app.getHttpServer()).post('/v1/auth/register').set('x-nocta-csrf', '1')
    .send({ email, password: PASSWORD, dateOfBirth: '1990-01-01', countryCode: 'CA', acceptTerms: true }).expect(201);
  const username = `${name}${run}`.slice(0, 16);
  const { rows } = await db.query<{ id: string }>('UPDATE app_user SET email_verified_at = now(), username = $2 WHERE email = $1 RETURNING id', [email, username]);
  const agent = request.agent(app.getHttpServer());
  await agent.post('/v1/auth/login').set('x-nocta-csrf', '1').send({ email, password: PASSWORD }).expect(200);
  return { id: rows[0]!.id, agent, masked: `${username.slice(0, 2)}•••` };
}
let nonce = 0;
async function round(userId: string, when: Date, usdt: number, o: { game?: string; multiplier?: number; settled?: boolean } = {}) {
  const pair = await db.query<{ id: string }>(
    `INSERT INTO seed_pair (user_id, server_seed_enc, server_seed_hash, client_seed) VALUES ($1, '\\x00', $2, 'x')
     ON CONFLICT (user_id) WHERE revealed_at IS NULL DO UPDATE SET client_seed = 'x' RETURNING id`, [userId, '0'.repeat(64)]);
  const settled = o.settled ?? true;
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO game_round (user_id, game_code, currency_code, seed_pair_id, nonce, stake, payout, multiplier, status, house_edge, created_at, settled_at)
     VALUES ($1, $2, 'USDT', $3, $4, $5, 0, $6, $7, 0.01, $8, $9) RETURNING id`,
    [userId, o.game ?? 'dice', pair.rows[0]!.id, nonce++, Math.round(usdt * 1e6), o.multiplier ?? 0, settled ? 'settled' : 'active', when, settled ? when : null]);
  return rows[0]!.id;
}
const balance = async (id: string) => Number((await db.query<{ b: string }>(
  `SELECT coalesce(sum(b.balance), 0)::text AS b FROM ledger_account a JOIN account_balance b ON b.account_id = a.id WHERE a.owner_user_id = $1 AND a.kind = 'user_available'`, [id])).rows[0]!.b) / 1e6;

beforeAll(async () => {
  app = await createApp(env);
  app.useLogger(false);
  await app.init();
  compete = app.get(CompeteService);
});
afterAll(async () => { await app.close(); await db.end(); });

describe('races, challenges and raffle', () => {
  it('uses UTC days and weeks that start on Monday', () => {
    const sunday = new Date('2026-12-27T23:59:59Z');
    expect(period('daily', sunday)).toEqual({ start: new Date('2026-12-27T00:00:00Z'), end: new Date('2026-12-28T00:00:00Z') });
    expect(period('weekly', sunday)).toEqual({ start: new Date('2026-12-21T00:00:00Z'), end: new Date('2026-12-28T00:00:00Z') });
    expect(period('weekly', new Date('2026-12-28T00:00:00Z')).start).toEqual(new Date('2026-12-28T00:00:00Z'));
  });

  it('pays the daily race once, by place, and leaves out unsettled and out-of-time rounds and closed accounts', async () => {
    const [a, b, c, gone] = [await user('ann'), await user('bob'), await user('cat'), await user('dan')];
    await compete.tick(at(0, 1));
    await round(a.id, at(0, 2), 300);
    await round(b.id, at(0, 3), 500);
    await round(b.id, at(0, 3), 900, { settled: false });
    await round(c.id, at(1, 0), 5000); // the next day
    await round(gone.id, at(0, 4), 9000);
    await db.query("UPDATE app_user SET status = 'closed' WHERE id = $1", [gone.id]);
    await compete.tick(at(1)); // inside the grace period
    expect(await balance(b.id)).toBe(0);
    await Promise.all([compete.tick(at(1, 1)), compete.tick(at(1, 1))]);
    await compete.tick(at(1, 2));
    expect(await balance(b.id)).toBe(200);
    expect(await balance(a.id)).toBe(100);
    expect(await balance(c.id)).toBe(0);
    expect(await balance(gone.id)).toBe(0);
    const view = (await request(app.getHttpServer()).get('/v1/compete').expect(200)).body;
    const last = view.lastRaces.find((r: { kind: string }) => r.kind === 'daily');
    expect(last.leaders).toEqual([
      { place: 1, player: b.masked, wageredUsd: 500, prizeUsd: 200 }, { place: 2, player: a.masked, wageredUsd: 300, prizeUsd: 100 },
    ]);
    expect(JSON.stringify(view)).not.toContain('@example.test');
    const me = (await b.agent.get('/v1/compete/me').expect(200)).body;
    expect(me.prizes[0]).toMatchObject({ kind: 'race', note: 'Daily race, place 1', amount: '200000000' });
    const history = (await b.agent.get('/v1/rewards').expect(200)).body.history;
    expect(history[0]).toMatchObject({ kind: 'race', note: 'Daily race, place 1' });
  });

  it('gives a challenge to the first round that meets it, once a week', async () => {
    const [low, first, second] = [await user('low'), await user('fir'), await user('sec')];
    await round(low.id, at(2, 1), 0.4, { game: 'limbo', multiplier: 900 });     // stake too small
    await round(low.id, at(2, 1), 5, { game: 'limbo', multiplier: 499.99 });    // multiplier too low
    await round(second.id, at(2, 3), 1, { game: 'limbo', multiplier: 5000 });
    const won = await round(first.id, at(2, 2), 0.5, { game: 'limbo', multiplier: 500 });
    await compete.tick(at(2, 4));
    await compete.tick(at(2, 5));
    expect(await balance(first.id)).toBe(60);
    expect(await balance(second.id)).toBe(0);
    expect(await balance(low.id)).toBe(0);
    const row = (await db.query("SELECT status, round_id FROM challenge WHERE game_code = 'limbo' AND ends_at = $1", [at(7)])).rows;
    expect(row).toEqual([{ status: 'won', round_id: won }]);
  });

  it('draws a raffle that anyone can recompute, and the next week starts fresh', async () => {
    const [big, tiny] = [await user('big'), await user('tin')];
    await round(big.id, at(3), 100_000);
    await round(tiny.id, at(3), 49.99); // one ticket costs 50
    await compete.tick(at(7, 1));
    const view = (await request(app.getHttpServer()).get('/v1/compete').expect(200)).body;
    const d = view.lastRaffle;
    expect(hashServerSeed(d.serverSeed)).toBe(d.serverSeedHash);
    expect(d.winners.map((w: { ticket: number }) => w.ticket)).toEqual(raffleTickets(d.serverSeed, d.id, d.totalTickets, d.prizeCount));
    const entries = (await db.query<{ user_id: string; first_ticket: number; tickets: number }>('SELECT user_id, first_ticket, tickets FROM raffle_entry WHERE raffle_id = $1 ORDER BY first_ticket', [d.id])).rows;
    let next = 1;
    for (const e of entries) { expect(e.first_ticket).toBe(next); next += e.tickets; }
    expect(next - 1).toBe(d.totalTickets);
    expect(entries.find((e) => e.user_id === big.id)!.tickets).toBe(2000);
    expect(entries.some((e) => e.user_id === tiny.id)).toBe(false);
    const open = (await db.query("SELECT count(*)::int AS n FROM challenge WHERE status = 'open' AND ends_at = $1", [at(14)])).rows[0];
    expect(open.n).toBeGreaterThan(0);
  });

  it('shows a player their own place and tickets, and needs a session for it', async () => {
    await request(app.getHttpServer()).get('/v1/compete/me').expect(401);
    const u = await user('now');
    await compete.tick(new Date());
    await round(u.id, new Date(Date.now() - 1000), 120);
    const me = (await u.agent.get('/v1/compete/me').expect(200)).body;
    expect(me.races.map((r: { kind: string }) => r.kind).sort()).toEqual(['daily', 'weekly']);
    expect(me.races[0].wageredUsd).toBe(120);
    expect(me.raffle).toEqual({ tickets: 2, toNextTicketUsd: 30 });
  });

  it('keeps the ledger balanced', async () => {
    const r = await app.get(ReconciliationService).run(null);
    expect(r.issues.filter((i) => ['transaction_balanced', 'balance_matches_entries', 'currency_sums_to_zero'].includes(i.check))).toEqual([]);
  });
});
