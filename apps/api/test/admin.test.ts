import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Secret, TOTP } from 'otpauth';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { loadEnv } from '../src/config/env.js';
import { ChainSimulatorService } from '../src/wallet/chain-simulator.service.js';
import { TEST_DATABASE_URL } from './db-url.js';

const env = loadEnv({
  PLATFORM_MODE: 'sandbox', COMPETE_TICK_MS: '0',
  DATABASE_URL: TEST_DATABASE_URL,
  CRASH_TICK_MS: '0',
  BONUS_SWEEP_MS: '0',
  SIM_BLOCK_MS: '0',
  REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379',
  RATE_LIMIT_PER_MINUTE: '100000',
  APP_ENCRYPTION_KEY: 'ab'.repeat(32),
  WEB_ORIGIN: 'http://localhost:3000',
  ADMIN_ORIGIN: 'http://localhost:3002',
});
const db = new pg.Pool({ connectionString: env.DATABASE_URL });
let app: INestApplication;
let chain: ChainSimulatorService;
const run = Date.now().toString(36);
const PASSWORD = 'correct horse battery';
const ADDR = 'sim1' + 'cd'.repeat(19);
let n = 0;
const key = () => `adm-${run}-${n++}`;
type Agent = ReturnType<typeof request.agent>;

async function player(name: string, opts: { kyc?: boolean; agedHours?: number } = {}) {
  const email = `adm-${name}.${run}@example.test`;
  await request(app.getHttpServer()).post('/v1/auth/register').set('x-nocta-csrf', '1')
    .send({ email, password: PASSWORD, dateOfBirth: '1990-01-01', countryCode: 'CA', acceptTerms: true }).expect(201);
  await db.query('UPDATE app_user SET email_verified_at = now(), created_at = now() - make_interval(hours => $2) WHERE email = $1', [email, opts.agedHours ?? 48]);
  if (opts.kyc) await db.query('UPDATE app_user SET kyc_tier = 1 WHERE email = $1', [email]);
  const agent = request.agent(app.getHttpServer());
  await agent.post('/v1/auth/login').set('x-nocta-csrf', '1').send({ email, password: PASSWORD }).expect(200);
  const id = (await db.query<{ id: string }>('SELECT id FROM app_user WHERE email = $1', [email])).rows[0]!.id;
  return { email, agent, id };
}

/** A player account with roles and 2FA turned on, signed in to the admin API. */
async function staff(name: string, roles: string[], opts: { twoFactor?: boolean; login?: boolean } = {}) {
  const p = await player(name);
  for (const r of roles) await db.query('INSERT INTO user_role (user_id, role_code) VALUES ($1, $2)', [p.id, r]);
  let totp: TOTP | null = null;
  if (opts.twoFactor !== false) {
    const setup = (await p.agent.post('/v1/me/2fa/setup').set('x-nocta-csrf', '1').expect(200)).body;
    totp = new TOTP({ secret: Secret.fromBase32(setup.secret) });
    await p.agent.post('/v1/me/2fa/enable').set('x-nocta-csrf', '1').send({ code: totp.generate({ timestamp: Date.now() - 30_000 }) }).expect(200);
  }
  const admin = request.agent(app.getHttpServer());
  if (opts.login !== false && totp) {
    await adminPost(admin, '/v1/admin/auth/login', { email: p.email, password: PASSWORD, code: totp.generate() }).expect(200);
  }
  return { ...p, admin, totp };
}
const adminPost = (a: Agent, path: string, body: unknown = {}, k?: string) => {
  const r = a.post(path).set('x-nocta-csrf', '1').set('origin', 'http://localhost:3002');
  return (k ? r.set('idempotency-key', k) : r).send(body as object);
};
const post = (a: Agent, path: string, body: unknown, k: string | null = key()) => {
  const r = a.post(path).set('x-nocta-csrf', '1');
  return (k ? r.set('idempotency-key', k) : r).send(body as object);
};
async function fund(a: Agent, amount: string) {
  await post(a, '/v1/wallet/sandbox-deposit', { currency: 'USDT', network: 'simulated', amount }).expect(201);
  for (let i = 0; i < 3; i++) await chain.tick();
}
async function usdt(a: Agent) {
  const w = (await a.get('/v1/wallet').expect(200)).body;
  const c = w.currencies.find((x: { code: string }) => x.code === 'USDT');
  return { available: BigInt(c.available), locked: BigInt(c.locked) };
}

beforeAll(async () => {
  app = await createApp(env);
  app.useLogger(false);
  await app.init();
  chain = app.get(ChainSimulatorService);
});
afterAll(async () => { await app.close(); await db.end(); });

describe('admin sign-in', () => {
  it('needs a role, two-factor and a valid code, and keeps its own session', async () => {
    const noRole = await player('norole');
    await adminPost(request.agent(app.getHttpServer()), '/v1/admin/auth/login', { email: noRole.email, password: PASSWORD, code: '123456' }).expect(401);

    const no2fa = await staff('no2fa', ['support'], { twoFactor: false, login: false });
    const r = await adminPost(no2fa.admin, '/v1/admin/auth/login', { email: no2fa.email, password: PASSWORD, code: '123456' }).expect(403);
    expect(r.body.code).toBe('admin_2fa_required');

    const s = await staff('signin', ['support'], { login: false });
    await adminPost(s.admin, '/v1/admin/auth/login', { email: s.email, password: PASSWORD, code: '000000' }).expect(401);
    await adminPost(s.admin, '/v1/admin/auth/login', { email: s.email, password: 'wrong password!', code: s.totp!.generate() }).expect(401);
    const ok = await adminPost(s.admin, '/v1/admin/auth/login', { email: s.email, password: PASSWORD, code: s.totp!.generate() }).expect(200);
    expect(String(ok.headers['set-cookie'])).toMatch(/raika_admin=.*HttpOnly.*SameSite=Strict/i);
    expect((await s.admin.get('/v1/admin/me').expect(200)).body).toMatchObject({ email: s.email, roles: ['support'] });
    // The player session is not an admin session, and vice versa.
    await s.agent.get('/v1/admin/me').expect(401);
    await s.admin.get('/v1/me').expect(401);
    // Admin writes from the player web origin are refused.
    await s.admin.post('/v1/admin/auth/logout').set('x-nocta-csrf', '1').set('origin', 'http://localhost:3000').expect(403);
    await adminPost(s.admin, '/v1/admin/auth/logout').expect(200);
    await s.admin.get('/v1/admin/me').expect(401);
  });

  it('enforces permissions per role', async () => {
    const s = await staff('perm', ['support']);
    await s.admin.get('/v1/admin/players').expect(200);
    const denied = await s.admin.get('/v1/admin/dashboard').expect(403);
    expect(denied.body.code).toBe('missing_permission');
    await s.admin.get('/v1/admin/withdrawals').expect(403);
    const a = await staff('analyst', ['analyst']);
    const dr = await a.admin.get('/v1/admin/dashboard').expect(200);
    const d = dr.body;
    expect(d.counts.players).toBeGreaterThan(0);
    expect(d.money.find((m: { currency: string; window: string }) => m.currency === 'USDT' && m.window === '24h')).toBeTruthy();
    await a.admin.get('/v1/admin/players').expect(403);
  });
});

describe('admin actions', () => {
  it('reviews withdrawals: approve, reject with refund, never your own', async () => {
    const fin = await staff('fin', ['finance']);
    const p = await player('wdr', { kyc: true, agedHours: 1 }); // new accounts go to review
    await fund(p.agent, '100');
    const w1 = (await post(p.agent, '/v1/wallet/withdrawals', { currency: 'USDT', network: 'simulated', amount: '10', address: ADDR, code: fin.totp!.generate({ timestamp: Date.now() + 30_000 }) }).expect(201)).body;
    const w2r = await post(p.agent, '/v1/wallet/withdrawals', { currency: 'USDT', network: 'simulated', amount: '20', address: ADDR }).expect(201);
    const w2 = w2r.body;
    expect([w1.status, w2.status]).toEqual(['review', 'review']);
    const queue = (await fin.admin.get('/v1/admin/withdrawals?status=review').expect(200)).body;
    expect(queue.map((x: { id: string }) => x.id)).toEqual(expect.arrayContaining([w1.id, w2.id]));

    await adminPost(fin.admin, `/v1/admin/withdrawals/${w1.id}/approve`, { note: 'Looks fine' }).expect(200);
    await adminPost(fin.admin, `/v1/admin/withdrawals/${w1.id}/approve`, {}).expect(409);
    await adminPost(fin.admin, `/v1/admin/withdrawals/${w2.id}/reject`, { note: 'x' }).expect(400); // reason too short
    const before = await usdt(p.agent);
    await adminPost(fin.admin, `/v1/admin/withdrawals/${w2.id}/reject`, { note: 'Address on a watch list' }).expect(200);
    const after = await usdt(p.agent);
    expect(after.available - before.available).toBe(before.locked - after.locked);
    expect(after.available - before.available).toBeGreaterThan(20_000_000n - 1n);
    for (let i = 0; i < 4; i++) await chain.tick();
    const mine = (await p.agent.get('/v1/wallet/withdrawals').expect(200)).body as { id: string; status: string }[];
    expect(mine.find((x) => x.id === w1.id)!.status).toBe('completed');
    expect(mine.find((x) => x.id === w2.id)!.status).toBe('rejected');

    // A finance user cannot approve their own withdrawal.
    await db.query('UPDATE app_user SET kyc_tier = 1, created_at = now() - interval \'1 hour\' WHERE id = $1', [fin.id]);
    await fund(fin.agent, '50');
    const own = (await post(fin.agent, '/v1/wallet/withdrawals', { currency: 'USDT', network: 'simulated', amount: '10', address: ADDR, code: fin.totp!.generate({ timestamp: Date.now() + 30_000 }) }).expect(201)).body;
    await adminPost(fin.admin, `/v1/admin/withdrawals/${own.id}/approve`, {}).expect(403);
  });

  it('adjusts balances through the ledger, once per idempotency key, never below zero', async () => {
    const fin = await staff('adj', ['finance']);
    const p = await player('adjp');
    const k = key();
    const body = { currency: 'USDT', direction: 'credit', amount: '25.5', reason: 'Goodwill credit for test' };
    const a = (await adminPost(fin.admin, `/v1/admin/players/${p.id}/adjust`, body, k).expect(201)).body;
    const replay = (await adminPost(fin.admin, `/v1/admin/players/${p.id}/adjust`, body, k).expect(201)).body;
    expect(replay.transactionId).toBe(a.transactionId);
    expect((await usdt(p.agent)).available).toBe(25_500_000n);
    await adminPost(fin.admin, `/v1/admin/players/${p.id}/adjust`, { ...body, direction: 'debit', amount: '30' }, key()).expect(400);
    await adminPost(fin.admin, `/v1/admin/players/${p.id}/adjust`, { ...body, direction: 'debit', amount: '5.5' }, key()).expect(201);
    expect((await usdt(p.agent)).available).toBe(20_000_000n);
    await adminPost(fin.admin, `/v1/admin/players/${fin.id}/adjust`, body, key()).expect(403); // not your own
    const sup = await staff('adjsup', ['support']);
    await adminPost(sup.admin, `/v1/admin/players/${p.id}/adjust`, body, key()).expect(403);
  });

  it('suspends a player, which signs them out, and reinstates them', async () => {
    const risk = await staff('risk', ['risk']);
    const p = await player('susp');
    await adminPost(risk.admin, `/v1/admin/players/${p.id}/status`, { status: 'suspended', reason: 'Chargeback investigation' }).expect(200);
    await p.agent.get('/v1/me').expect(401);
    await post(request.agent(app.getHttpServer()), '/v1/auth/login', { email: p.email, password: PASSWORD }, null).expect((r) => expect(r.status).toBeGreaterThanOrEqual(400));
    await adminPost(risk.admin, `/v1/admin/players/${p.id}/status`, { status: 'active', reason: 'Investigation closed' }).expect(200);
    await adminPost(risk.admin, `/v1/admin/players/${p.id}/notes`, { body: 'Called the player, all good.' }).expect(201);
    await adminPost(risk.admin, `/v1/admin/players/${p.id}/kyc`, { tier: 2, reason: 'Source of funds checked' }).expect(200);
    const detail = (await risk.admin.get(`/v1/admin/players/${p.id}`).expect(200)).body;
    expect(detail).toMatchObject({ status: 'active', kycTier: 2 });
    expect(detail.notes[0].body).toBe('Called the player, all good.');
  });

  it('manages promotions and games', async () => {
    const mk = await staff('mkt', ['marketing']);
    const promo = { code: `T${run.slice(-6).toUpperCase()}`, name: 'Test spin', kind: 'no_deposit', matchPct: null, amountUsd: 5, minDepositUsd: 0, wageringMultiple: 10, validDays: 3, terms: 'Five test dollars, wager ten times within three days. Sandbox only.' };
    await adminPost(mk.admin, '/v1/admin/promotions', promo).expect(201);
    await adminPost(mk.admin, '/v1/admin/promotions', promo).expect(409);
    expect((await request(app.getHttpServer()).get('/v1/promotions')).body.map((x: { code: string }) => x.code)).toContain(promo.code);
    await mk.admin.patch(`/v1/admin/promotions/${promo.code}`).set('x-nocta-csrf', '1').set('origin', 'http://localhost:3002').send({ active: false }).expect(200);
    expect((await request(app.getHttpServer()).get('/v1/promotions')).body.map((x: { code: string }) => x.code)).not.toContain(promo.code);

    const adm = (method: 'post' | 'patch', path: string, body: object) => mk.admin[method](path).set('x-nocta-csrf', '1').set('origin', 'http://localhost:3002').send(body);
    const was = (await mk.admin.get('/v1/admin/competitions').expect(200)).body.config.find((c: { kind: string }) => c.kind === 'raffle');
    await adm('patch', '/v1/admin/competitions/raffle', { enabled: true, prizesUsd: [], ticketUsd: 50 }).expect(400);
    await adm('patch', '/v1/admin/competitions/raffle', { enabled: false, prizesUsd: [300, 20.5], ticketUsd: 25 }).expect(200);
    const now = (await mk.admin.get('/v1/admin/competitions').expect(200)).body;
    expect(now.config.find((c: { kind: string }) => c.kind === 'raffle')).toEqual({ kind: 'raffle', enabled: false, prizesUsd: [300, 20.5], ticketUsd: 25 });
    await adm('patch', '/v1/admin/competitions/raffle', { enabled: was.enabled, prizesUsd: was.prizesUsd, ticketUsd: was.ticketUsd }).expect(200);
    const ch = (await adm('post', '/v1/admin/competitions/challenges', { gameCode: 'dice', minMultiplier: 50, minStakeUsd: 1, prizeUsd: 10 }).expect(201)).body;
    await adm('patch', `/v1/admin/competitions/challenges/${ch.id}`, { active: false }).expect(200);
    const sup0 = await staff('nopromo', ['support']);
    await sup0.admin.get('/v1/admin/competitions').expect(403);

    const ops = await staff('ops', ['super_admin']);
    const p = await player('gamer');
    await fund(p.agent, '10');
    await ops.admin.patch('/v1/admin/games/coinflip').set('x-nocta-csrf', '1').set('origin', 'http://localhost:3002').send({ enabled: false }).expect(200);
    try {
      await post(p.agent, '/v1/games/coinflip/bet', { currency: 'USDT', amount: '1', side: 'heads' }).expect(403);
    } finally {
      await ops.admin.patch('/v1/admin/games/coinflip').set('x-nocta-csrf', '1').set('origin', 'http://localhost:3002').send({ enabled: true }).expect(200);
    }
    await ops.admin.put('/v1/admin/limits/USDT').set('x-nocta-csrf', '1').set('origin', 'http://localhost:3002').send({ minBet: '1', maxBet: '0.5', maxPayout: '10' }).expect(400);
  });

  it('runs support tickets end to end', async () => {
    const p = await player('help');
    const t = (await post(p.agent, '/v1/support/tickets', { subject: 'Deposit missing', category: 'wallet', body: 'My test deposit did not arrive yet.' }, null).expect(201)).body;
    const sup = await staff('sup', ['support']);
    const queue = (await sup.admin.get('/v1/admin/tickets?status=open').expect(200)).body;
    expect(queue.map((x: { id: string }) => x.id)).toContain(t.id);
    await adminPost(sup.admin, `/v1/admin/tickets/${t.id}/reply`, { body: 'It is credited now, please check.' }).expect(201);
    const mine = (await p.agent.get(`/v1/support/tickets/${t.id}`).expect(200)).body;
    expect(mine.status).toBe('answered');
    expect(mine.messages.map((m: { fromStaff: boolean }) => m.fromStaff)).toEqual([false, true]);
    expect(JSON.stringify(mine)).not.toContain(sup.email);
    const other = await player('nosy');
    await other.agent.get(`/v1/support/tickets/${t.id}`).expect(404);
    expect((await request(app.getHttpServer()).get('/v1/help').expect(200)).body.length).toBeGreaterThan(0);
  });

  it('keeps an intact, append-only audit chain and protects super admin roles', async () => {
    const sa = await staff('sa', ['super_admin']);
    const target = await player('newstaff');
    await adminPost(sa.admin, '/v1/admin/staff/roles', { email: target.email, role: 'analyst', grant: true }).expect(200);
    await adminPost(sa.admin, '/v1/admin/staff/roles', { email: target.email, role: 'analyst', grant: true }).expect(409);
    await adminPost(sa.admin, '/v1/admin/staff/roles', { email: sa.email, role: 'super_admin', grant: false }).expect(403);
    const log = (await sa.admin.get('/v1/admin/audit').expect(200)).body as { action: string }[];
    expect(log.map((l) => l.action)).toEqual(expect.arrayContaining(['role.grant', 'admin.login', 'ledger.adjust', 'withdrawal.approve', 'player.suspend']));
    expect((await sa.admin.get('/v1/admin/audit/verify').expect(200)).body).toMatchObject({ ok: true, firstBrokenId: null });
    await expect(db.query("UPDATE audit_log SET action = 'tampered' WHERE id = (SELECT max(id) FROM audit_log)")).rejects.toThrow();
    await expect(db.query('DELETE FROM audit_log')).rejects.toThrow();
  });
});
