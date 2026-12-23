import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { loadEnv } from '../src/config/env.js';
import { TEST_DATABASE_URL } from './db-url.js';

// A public sandbox: every request reaches the API through the local web proxy, so "local only"
// means nothing. SANDBOX_TOOLS=account scopes the tools to the signed-in player.
const env = loadEnv({
  PLATFORM_MODE: 'sandbox', COMPETE_TICK_MS: '0',
  DATABASE_URL: TEST_DATABASE_URL,
  CRASH_TICK_MS: '0',
  BONUS_SWEEP_MS: '0',
  SIM_BLOCK_MS: '0',
  REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379',
  RATE_LIMIT_PER_MINUTE: '100000',
  APP_ENCRYPTION_KEY: 'ef'.repeat(32),
  WEB_ORIGIN: 'http://localhost:3000',
  SANDBOX_TOOLS: 'account',
});
const db = new pg.Pool({ connectionString: env.DATABASE_URL });
let app: INestApplication;
const run = Date.now().toString(36);
const PASSWORD = 'correct horse battery';

async function signedIn(name: string) {
  const email = `st-${name}.${run}@example.test`;
  await request(app.getHttpServer()).post('/v1/auth/register').set('x-nocta-csrf', '1')
    .send({ email, password: PASSWORD, dateOfBirth: '1990-01-01', countryCode: 'CA', acceptTerms: true }).expect(201);
  const agent = request.agent(app.getHttpServer());
  await agent.post('/v1/auth/login').set('x-nocta-csrf', '1').send({ email, password: PASSWORD }).expect(200);
  return { email, agent };
}

beforeAll(async () => {
  app = await createApp(env);
  app.useLogger(false);
  await app.init();
});
afterAll(async () => { await app.close(); await db.end(); });

describe('sandbox tools in account mode', () => {
  it('needs a session and shows only the caller\'s own emails', async () => {
    await request(app.getHttpServer()).get('/v1/dev/mailbox').expect(401);
    const a = await signedIn('a');
    const b = await signedIn('b');
    const boxA = (await a.agent.get('/v1/dev/mailbox').expect(200)).body as { to: string }[];
    expect(boxA.length).toBeGreaterThan(0);
    expect(boxA.every((m) => m.to === a.email)).toBe(true);
    const boxB = (await b.agent.get('/v1/dev/mailbox?to=' + encodeURIComponent(a.email)).expect(200)).body as { to: string }[];
    expect(boxB.every((m) => m.to === b.email)).toBe(true);
  });

  it('refuses to approve someone else\'s withdrawal', async () => {
    const a = await signedIn('c');
    const other = (await db.query<{ id: string }>('SELECT id FROM withdrawal_request LIMIT 1')).rows[0];
    const id = other?.id ?? '00000000-0000-4000-8000-000000000000';
    await a.agent.post(`/v1/dev/withdrawals/${id}/approve`).set('x-nocta-csrf', '1').expect(404);
  });
});
