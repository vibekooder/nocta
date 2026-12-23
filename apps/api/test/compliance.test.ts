import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Secret, TOTP } from 'otpauth';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { toCsv } from '../src/compliance/compliance.service.js';
import { loadEnv } from '../src/config/env.js';
import { ChainSimulatorService } from '../src/wallet/chain-simulator.service.js';
import { TEST_DATABASE_URL } from './db-url.js';

const base = {
  PLATFORM_MODE: 'sandbox', COMPETE_TICK_MS: '0',
  DATABASE_URL: TEST_DATABASE_URL,
  CRASH_TICK_MS: '0',
  BONUS_SWEEP_MS: '0',
  SIM_BLOCK_MS: '0',
  RECONCILE_EVERY_MS: '0',
  REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379',
  RATE_LIMIT_PER_MINUTE: '100000',
  APP_ENCRYPTION_KEY: 'ab'.repeat(32),
  WEB_ORIGIN: 'http://localhost:3000',
  ADMIN_ORIGIN: 'http://localhost:3002',
};
const env = loadEnv(base);
const db = new pg.Pool({ connectionString: env.DATABASE_URL });
let app: INestApplication;
let chain: ChainSimulatorService;
const run = Date.now().toString(36);
const PASSWORD = 'correct horse battery';
let n = 0;
const key = () => `comp-${run}-${n++}`;
type Agent = ReturnType<typeof request.agent>;

const post = (a: Agent, path: string, body: unknown, k: string | null = key()) => {
  const r = a.post(path).set('x-nocta-csrf', '1');
  return (k ? r.set('idempotency-key', k) : r).send(body as object);
};
const adminPut = (a: Agent, path: string, body: unknown) => a.put(path).set('x-nocta-csrf', '1').set('Origin', 'http://localhost:3002').send(body as object);

async function player(name: string, country = 'CA', funds?: string) {
  const email = `comp-${name}.${run}@example.test`;
  await request(app.getHttpServer()).post('/v1/auth/register').set('x-nocta-csrf', '1')
    .send({ email, password: PASSWORD, dateOfBirth: '1990-01-01', countryCode: country, acceptTerms: true }).expect(201);
  await db.query("UPDATE app_user SET email_verified_at = now(), created_at = now() - interval '3 days', kyc_tier = 1 WHERE email = $1", [email]);
  const agent = request.agent(app.getHttpServer());
  await agent.post('/v1/auth/login').set('x-nocta-csrf', '1').send({ email, password: PASSWORD }).expect(200);
  const id = (await db.query<{ id: string }>('SELECT id FROM app_user WHERE email = $1', [email])).rows[0]!.id;
  if (funds) {
    await post(agent, '/v1/wallet/sandbox-deposit', { currency: 'USDT', network: 'simulated', amount: funds }).expect(201);
    for (let i = 0; i < 3; i++) await chain.tick();
  }
  return { email, agent, id };
}

async function staff(name: string, roles: string[]) {
  const p = await player(name);
  for (const r of roles) await db.query('INSERT INTO user_role (user_id, role_code) VALUES ($1, $2)', [p.id, r]);
  const setup = (await p.agent.post('/v1/me/2fa/setup').set('x-nocta-csrf', '1').expect(200)).body;
  const totp = new TOTP({ secret: Secret.fromBase32(setup.secret) });
  await p.agent.post('/v1/me/2fa/enable').set('x-nocta-csrf', '1').send({ code: totp.generate({ timestamp: Date.now() - 30_000 }) }).expect(200);
  const admin = request.agent(app.getHttpServer());
  await admin.post('/v1/admin/auth/login').set('x-nocta-csrf', '1').set('Origin', 'http://localhost:3002')
    .send({ email: p.email, password: PASSWORD, code: totp.generate() }).expect(200);
  return { ...p, admin };
}

beforeAll(async () => {
  app = await createApp(env);
  app.useLogger(false);
  await app.init();
  chain = app.get(ChainSimulatorService);
});
afterAll(async () => { await app.close(); await db.end(); });

describe('sandbox-only guarantee', () => {
  it('refuses to boot in any mode other than sandbox, and refuses mainnet networks', async () => {
    for (const mode of ['production', 'live', 'real', 'mainnet', '']) {
      expect(() => loadEnv({ ...base, PLATFORM_MODE: mode })).toThrow(/sandbox/);
    }
    await expect(db.query("INSERT INTO network (code, name, family, chain_id, is_testnet, confirmations) VALUES ('ethereum', 'Ethereum', 'evm', 1, false, 12)"))
      .rejects.toThrow(/is_testnet|check constraint/);
  });
});

describe('go-live readiness gates', () => {
  it('lists every gate, needs evidence to mark one met, audits changes, and never enables real money', async () => {
    const sa = await staff('sa', ['super_admin']);
    const an = await staff('an', ['analyst']);
    const r = (await an.admin.get('/v1/admin/compliance').expect(200)).body;
    expect(r).toMatchObject({ mode: 'sandbox', realMoney: false, total: 10 });
    expect(r.gates.map((g: { code: string }) => g.code)).toContain('licence');

    await adminPut(an.admin, '/v1/admin/compliance/gates/pentest', { status: 'in_progress' }).expect(403);
    const bad = await adminPut(sa.admin, '/v1/admin/compliance/gates/pentest', { status: 'met' }).expect(400);
    expect(bad.body.issues[0].path).toBe('evidence');
    await adminPut(sa.admin, '/v1/admin/compliance/gates/nope', { status: 'in_progress' }).expect(404);

    // Mark every gate met: the platform still reports sandbox and no real money.
    for (const g of r.gates) await adminPut(sa.admin, `/v1/admin/compliance/gates/${g.code}`, { status: 'met', evidence: `Test evidence for ${g.code}` }).expect(200);
    const all = (await an.admin.get('/v1/admin/compliance').expect(200)).body;
    expect(all).toMatchObject({ met: 10, mode: 'sandbox', realMoney: false });
    const health = (await request(app.getHttpServer()).get('/health').expect(200)).body;
    expect(health.mode).toBe('sandbox');
    const audit = await db.query("SELECT count(*)::int AS n FROM audit_log WHERE action = 'compliance.gate' AND actor_user_id = $1", [sa.id]);
    expect(audit.rows[0].n).toBe(10);
    // Reset for other runs.
    await db.query("UPDATE compliance_gate SET status = 'not_started', evidence = NULL, updated_by = NULL, updated_at = NULL");
  });
});

describe('jurisdictions', () => {
  it('blocking a country stops sign-ups, deposits and play there, but withdrawals stay open', async () => {
    const sa = await staff('sa2', ['super_admin']);
    const p = await player('nz', 'NZ', '100');
    const before = (await sa.admin.get('/v1/admin/jurisdictions').expect(200)).body;
    expect(before.find((j: { country: string }) => j.country === 'NZ')).toBeUndefined();

    const set = (await adminPut(sa.admin, '/v1/admin/jurisdictions/nz', { allowed: false, minAge: 18, kycTierToDeposit: 1, kycTierToWithdraw: 1, note: 'Not covered by licence' }).expect(200)).body;
    expect(set).toMatchObject({ country: 'NZ', allowed: false });
    expect(set.players).toBeGreaterThanOrEqual(1);
    await adminPut(sa.admin, '/v1/admin/jurisdictions/NZ', { allowed: false, minAge: 16, kycTierToDeposit: 1, kycTierToWithdraw: 1 }).expect(400);
    try {
      const reg = await request(app.getHttpServer()).post('/v1/auth/register').set('x-nocta-csrf', '1')
        .send({ email: `comp-nz2.${run}@example.test`, password: PASSWORD, dateOfBirth: '1990-01-01', countryCode: 'NZ', acceptTerms: true }).expect(403);
      expect(reg.body.field).toBe('countryCode');
      const bet = await post(p.agent, '/v1/games/dice/bet', { currency: 'USDT', amount: '1', target: 50, direction: 'over' }).expect(403);
      expect(bet.body.code).toBe('jurisdiction_blocked');
      const dep = await post(p.agent, '/v1/wallet/sandbox-deposit', { currency: 'USDT', network: 'simulated', amount: '10' }).expect(403);
      expect(dep.body.code).toBe('jurisdiction_blocked');
      await post(p.agent, '/v1/wallet/withdrawals', { currency: 'USDT', network: 'simulated', amount: '50', address: 'sim1' + '12'.repeat(19) }).expect(201);

      const an = await staff('an2', ['analyst']);
      await adminPut(an.admin, '/v1/admin/jurisdictions/NZ', { allowed: true, minAge: 18, kycTierToDeposit: 1, kycTierToWithdraw: 1 }).expect(403);
    } finally {
      await db.query("DELETE FROM jurisdiction_rule WHERE country_code = 'NZ'");
    }
    await post(p.agent, '/v1/games/dice/bet', { currency: 'USDT', amount: '1', target: 50, direction: 'over' }).expect(201);
  });
});

describe('regulatory reports', () => {
  it('exports daily GGR, large transactions, self-exclusions and limits as CSV', async () => {
    const an = await staff('rep', ['analyst']);
    const sup = await staff('rep-sup', ['support']);
    const p = await player('rep-p', 'CA', '5000');
    await post(p.agent, '/v1/games/dice/bet', { currency: 'USDT', amount: '10', target: 50, direction: 'over' }).expect(201);
    const today = new Date().toISOString().slice(0, 10);
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

    await sup.admin.get('/v1/admin/reports/daily-ggr').expect(403);
    const ggr = await an.admin.get(`/v1/admin/reports/daily-ggr?from=${today}&to=${tomorrow}`).expect(200);
    expect(ggr.headers['content-type']).toMatch(/text\/csv/);
    expect(ggr.headers['content-disposition']).toMatch(/attachment; filename="raika-daily-ggr_/);
    const lines = ggr.text.trim().split('\r\n');
    expect(lines[0]).toBe('date_utc,currency,rounds,players,staked,paid_out,ggr,rewards_paid,ngr_after_rewards');
    const usdt = lines.find((l) => l.startsWith(`${today},tUSDT,`))!.split(',');
    expect(Number(usdt[2])).toBeGreaterThanOrEqual(1);
    expect(Number(usdt[6])).toBeCloseTo(Number(usdt[4]) - Number(usdt[5]), 6);

    const large = await an.admin.get(`/v1/admin/reports/large-transactions?from=${today}&to=${tomorrow}&threshold=4000`).expect(200);
    expect(large.text).toContain(p.email);
    expect(large.text).toMatch(/deposit/);
    const higher = await an.admin.get(`/v1/admin/reports/large-transactions?from=${today}&to=${tomorrow}&threshold=6000`).expect(200);
    expect(higher.text).not.toContain(p.email);

    await post(p.agent, '/v1/rg/exclusions', { kind: 'cooling_off', days: 1 }).catch(() => null);
    await an.admin.get(`/v1/admin/reports/self-exclusions?from=${today}&to=${tomorrow}`).expect(200);
    await an.admin.get(`/v1/admin/reports/rg-limits?from=${today}&to=${tomorrow}`).expect(200);
    await an.admin.get('/v1/admin/reports/nope').expect(404);
    await an.admin.get('/v1/admin/reports/daily-ggr?from=2020-01-01&to=2026-01-01').expect(400);
    await an.admin.get(`/v1/admin/reports/daily-ggr?from=${tomorrow}&to=${today}`).expect(400);
  });

  it('CSV cells are quoted and cannot run as spreadsheet formulas', () => {
    expect(toCsv(['a', 'b'], [['=HYPERLINK("x")', 'x,y'], ['-1.50', '+cmd'], ['@sum', 'line\nbreak']]))
      .toBe('a,b\r\n"\'=HYPERLINK(""x"")","x,y"\r\n-1.50,\'+cmd\r\n\'@sum,"line\nbreak"\r\n');
  });
});
