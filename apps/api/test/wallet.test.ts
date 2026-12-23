import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Secret, TOTP } from 'otpauth';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { loadEnv } from '../src/config/env.js';
import { TEST_DATABASE_URL } from './db-url.js';
import { ChainSimulatorService } from '../src/wallet/chain-simulator.service.js';

const env = loadEnv({
  PLATFORM_MODE: 'sandbox', COMPETE_TICK_MS: '0',
  DATABASE_URL: TEST_DATABASE_URL,
  CRASH_TICK_MS: '0',
  BONUS_SWEEP_MS: '0',
  REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379',
  RATE_LIMIT_PER_MINUTE: '100000',
  APP_ENCRYPTION_KEY: 'ef'.repeat(32),
  SIM_BLOCK_MS: '0',
});
const db = new pg.Pool({ connectionString: env.DATABASE_URL });
let app: INestApplication;
let chain: ChainSimulatorService;
const run = Date.now().toString(36);
const PASSWORD = 'correct horse battery';
let n = 0;
const key = () => `test-${run}-${n++}`;
type Agent = ReturnType<typeof request.agent>;

async function user(name: string, opts: { verified?: boolean; kyc?: boolean; agedHours?: number } = {}) {
  const email = `${name}.${run}@example.test`;
  await request(app.getHttpServer()).post('/v1/auth/register').set('x-nocta-csrf', '1')
    .send({ email, password: PASSWORD, dateOfBirth: '1990-01-01', countryCode: 'CA', acceptTerms: true }).expect(201);
  if (opts.verified !== false) await db.query('UPDATE app_user SET email_verified_at = now() WHERE email = $1', [email]);
  if (opts.kyc) await db.query('UPDATE app_user SET kyc_tier = 1 WHERE email = $1', [email]);
  // Accounts younger than 24h get flagged for review; age them unless the test wants that.
  await db.query(`UPDATE app_user SET created_at = now() - make_interval(hours => $2) WHERE email = $1`, [email, opts.agedHours ?? 48]);
  const agent = request.agent(app.getHttpServer());
  await agent.post('/v1/auth/login').set('x-nocta-csrf', '1').send({ email, password: PASSWORD }).expect(200);
  return { email, agent };
}
const post = (a: Agent, path: string, body: unknown, k: string | null = key()) => {
  const r = a.post(path).set('x-nocta-csrf', '1');
  return (k ? r.set('idempotency-key', k) : r).send(body as object);
};
async function balance(a: Agent, currency: string) {
  const w = (await a.get('/v1/wallet').expect(200)).body;
  const c = w.currencies.find((x: { code: string }) => x.code === currency);
  return { available: BigInt(c.available), locked: BigInt(c.locked) };
}
async function fund(a: Agent, currency: string, amount: string) {
  await post(a, '/v1/wallet/sandbox-deposit', { currency, network: 'simulated', amount }).expect(201);
  for (let i = 0; i < 3; i++) await chain.tick();
}
const ADDR = 'sim1' + 'ab'.repeat(19);

beforeAll(async () => {
  app = await createApp(env);
  app.useLogger(false);
  await app.init();
  chain = app.get(ChainSimulatorService);
});
afterAll(async () => {
  await app.close();
  await db.end();
});

describe('deposits', () => {
  it('issues one stable deposit address per currency and network', async () => {
    const { agent } = await user('addr');
    const a = (await post(agent, '/v1/wallet/deposit-address', { currency: 'ETH', network: 'simulated' }, null).expect(200)).body;
    const b = (await post(agent, '/v1/wallet/deposit-address', { currency: 'ETH', network: 'simulated' }, null).expect(200)).body;
    expect(a.address).toMatch(/^sim1[0-9a-f]{38}$/);
    expect(b.address).toBe(a.address);
    await post(agent, '/v1/wallet/deposit-address', { currency: 'ETH', network: 'ethereum-sepolia' }, null).expect(400);
  });

  it('credits only after the required confirmations, exactly once', async () => {
    const { agent } = await user('dep');
    const d = (await post(agent, '/v1/wallet/sandbox-deposit', { currency: 'ETH', network: 'simulated', amount: '1.5' }).expect(201)).body;
    expect(d.confirmationsRequired).toBe(3);
    await chain.tick(); await chain.tick();
    expect((await balance(agent, 'ETH')).available).toBe(0n);
    let deposits = (await agent.get('/v1/wallet/deposits')).body;
    expect(deposits[0]).toMatchObject({ status: 'confirming', confirmations: 2 });
    await chain.tick();
    expect((await balance(agent, 'ETH')).available).toBe(1_500_000_000_000_000_000n);
    await chain.tick(); await chain.tick();
    expect((await balance(agent, 'ETH')).available).toBe(1_500_000_000_000_000_000n);
    deposits = (await agent.get('/v1/wallet/deposits')).body;
    expect(deposits[0].status).toBe('credited');
    const tx = (await agent.get('/v1/wallet/transactions')).body;
    expect(tx[0]).toMatchObject({ kind: 'deposit', availableChange: '1500000000000000000' });
  });

  it('replays the same response for a repeated Idempotency-Key and refuses a changed body', async () => {
    const { agent } = await user('idem');
    const k = key();
    const first = await post(agent, '/v1/wallet/sandbox-deposit', { currency: 'USDT', network: 'simulated', amount: '100' }, k).expect(201);
    const again = await post(agent, '/v1/wallet/sandbox-deposit', { currency: 'USDT', network: 'simulated', amount: '100' }, k).expect(201);
    expect(again.body.depositId).toBe(first.body.depositId);
    await post(agent, '/v1/wallet/sandbox-deposit', { currency: 'USDT', network: 'simulated', amount: '200' }, k).expect(422);
    await post(agent, '/v1/wallet/sandbox-deposit', { currency: 'USDT', network: 'simulated', amount: '100' }, null).expect(400);
    for (let i = 0; i < 3; i++) await chain.tick();
    expect((await balance(agent, 'USDT')).available).toBe(100_000_000n);
  });

  it('validates amounts and requires a verified email', async () => {
    const { agent } = await user('depval');
    await post(agent, '/v1/wallet/sandbox-deposit', { currency: 'BTC', network: 'simulated', amount: '0.000000001' }).expect(400); // 9 decimals
    await post(agent, '/v1/wallet/sandbox-deposit', { currency: 'BTC', network: 'simulated', amount: '5' }).expect(400); // over faucet cap
    await post(agent, '/v1/wallet/sandbox-deposit', { currency: 'BTC', network: 'simulated', amount: 'abc' }).expect(400);
    const { agent: unverified } = await user('depunv', { verified: false });
    await post(unverified, '/v1/wallet/sandbox-deposit', { currency: 'BTC', network: 'simulated', amount: '0.1' }).expect(403);
  });

  it('never credits deposits below the network minimum', async () => {
    const { agent } = await user('dust');
    const d = (await post(agent, '/v1/wallet/sandbox-deposit', { currency: 'BTC', network: 'simulated', amount: '0.00001' }).expect(201)).body;
    expect(d.status).toBe('below_minimum');
    for (let i = 0; i < 4; i++) await chain.tick();
    expect((await balance(agent, 'BTC')).available).toBe(0n);
  });
});

describe('withdrawals', () => {
  it('locks amount plus fee, broadcasts, confirms and settles to fees and clearing', async () => {
    const { agent } = await user('wd', { kyc: true });
    await fund(agent, 'USDT', '100');
    const w = (await post(agent, '/v1/wallet/withdrawals', { currency: 'USDT', network: 'simulated', amount: '40', address: ADDR }).expect(201)).body;
    expect(w.status).toBe('approved');
    expect(w.fee).toBe('200000'); // 0.2 USDT
    expect(await balance(agent, 'USDT')).toEqual({ available: 59_800_000n, locked: 40_200_000n });
    for (let i = 0; i < 4; i++) await chain.tick();
    const list = (await agent.get('/v1/wallet/withdrawals')).body;
    expect(list[0]).toMatchObject({ status: 'completed' });
    expect(list[0].txHash).toMatch(/^simtx_/);
    expect(await balance(agent, 'USDT')).toEqual({ available: 59_800_000n, locked: 0n });
  });

  it('prevents double spending under 20 concurrent withdrawals', async () => {
    const { agent } = await user('race', { kyc: true });
    await fund(agent, 'USDT', '100');
    // each withdrawal costs 10 + 0.2 fee, so at most 9 fit in 100
    const results = await Promise.all(Array.from({ length: 20 }, () =>
      post(agent, '/v1/wallet/withdrawals', { currency: 'USDT', network: 'simulated', amount: '10', address: ADDR })));
    const ok = results.filter((r) => r.status === 201).length;
    expect(ok).toBe(9);
    expect(results.filter((r) => r.status === 400).every((r) => r.body.message === 'Insufficient balance')).toBe(true);
    const b = await balance(agent, 'USDT');
    expect(b.available).toBe(100_000_000n - 9n * 10_200_000n);
    expect(b.available + b.locked).toBe(100_000_000n);
  });

  it('enforces KYC, address format, own-address and limits', async () => {
    const noKyc = await user('nokyc');
    await fund(noKyc.agent, 'USDT', '100');
    const r = await post(noKyc.agent, '/v1/wallet/withdrawals', { currency: 'USDT', network: 'simulated', amount: '10', address: ADDR }).expect(403);
    expect(r.body.code).toBe('kyc_required');

    const { agent } = await user('limits', { kyc: true });
    await fund(agent, 'USDT', '100');
    await post(agent, '/v1/wallet/withdrawals', { currency: 'USDT', network: 'simulated', amount: '10', address: '0x1234567890abcdef' }).expect(400);
    const own = (await post(agent, '/v1/wallet/deposit-address', { currency: 'USDT', network: 'simulated' }, null)).body.address;
    await post(agent, '/v1/wallet/withdrawals', { currency: 'USDT', network: 'simulated', amount: '10', address: own }).expect(400);
    await post(agent, '/v1/wallet/withdrawals', { currency: 'USDT', network: 'simulated', amount: '1', address: ADDR }).expect(400); // under min 5
    await post(agent, '/v1/wallet/withdrawals', { currency: 'USDT', network: 'simulated', amount: '20000', address: ADDR }).expect(400); // over max
  });

  it('sends large or new-account withdrawals to review, and cancelling releases the funds', async () => {
    const { agent } = await user('review', { kyc: true, agedHours: 1 });
    await fund(agent, 'USDT', '100');
    const w = (await post(agent, '/v1/wallet/withdrawals', { currency: 'USDT', network: 'simulated', amount: '10', address: ADDR }).expect(201)).body;
    expect(w.status).toBe('review');
    expect(w.riskFlags).toContain('new_account');
    for (let i = 0; i < 4; i++) await chain.tick();
    expect((await agent.get('/v1/wallet/withdrawals')).body[0].status).toBe('review'); // never broadcast while in review
    await agent.post(`/v1/wallet/withdrawals/${w.id}/cancel`).set('x-nocta-csrf', '1').expect(200);
    await agent.post(`/v1/wallet/withdrawals/${w.id}/cancel`).set('x-nocta-csrf', '1').expect(409);
    expect(await balance(agent, 'USDT')).toEqual({ available: 100_000_000n, locked: 0n });
  });

  it('requires a valid 2FA code when two-factor is on', async () => {
    const { agent } = await user('wd2fa', { kyc: true });
    await fund(agent, 'USDT', '100');
    const setup = (await agent.post('/v1/me/2fa/setup').set('x-nocta-csrf', '1').expect(200)).body;
    const totp = new TOTP({ secret: Secret.fromBase32(setup.secret) });
    await agent.post('/v1/me/2fa/enable').set('x-nocta-csrf', '1').send({ code: totp.generate() }).expect(200);
    const body = { currency: 'USDT', network: 'simulated', amount: '10', address: ADDR };
    const need = await post(agent, '/v1/wallet/withdrawals', body).expect(400);
    expect(need.body.requires2fa).toBe(true);
    await post(agent, '/v1/wallet/withdrawals', { ...body, code: '000000' }).expect(400);
    await post(agent, '/v1/wallet/withdrawals', { ...body, code: totp.generate({ timestamp: Date.now() + 30_000 }) }).expect(201);
  });

  it('cannot cancel another user’s withdrawal', async () => {
    const a = await user('owner', { kyc: true });
    const b = await user('intruder', { kyc: true });
    await fund(a.agent, 'USDT', '50');
    const w = (await post(a.agent, '/v1/wallet/withdrawals', { currency: 'USDT', network: 'simulated', amount: '10', address: ADDR }).expect(201)).body;
    await b.agent.post(`/v1/wallet/withdrawals/${w.id}/cancel`).set('x-nocta-csrf', '1').expect(404);
  });
});

describe('ledger integrity after all wallet activity', () => {
  it('every cached balance equals its entries and the whole ledger sums to zero', async () => {
    const { rows } = await db.query(`SELECT count(*)::int AS n FROM account_balance b
      LEFT JOIN (SELECT account_id, SUM(amount) s FROM ledger_entry GROUP BY account_id) e USING (account_id)
      WHERE b.balance <> COALESCE(e.s, 0)`);
    expect(rows[0].n).toBe(0);
    const total = await db.query('SELECT currency_code, SUM(amount)::text AS s FROM ledger_entry GROUP BY currency_code');
    for (const r of total.rows) expect(r.s).toBe('0');
  });
});
