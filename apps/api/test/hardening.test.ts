import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Secret, TOTP } from 'otpauth';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decrypt, encrypt } from '../src/auth/crypto.js';
import { createApp } from '../src/bootstrap.js';
import { loadEnv } from '../src/config/env.js';
import { ReconciliationService } from '../src/ops/reconciliation.service.js';
import { ChainSimulatorService } from '../src/wallet/chain-simulator.service.js';
import { TEST_DATABASE_URL } from './db-url.js';

const env = loadEnv({
  PLATFORM_MODE: 'sandbox', COMPETE_TICK_MS: '0',
  DATABASE_URL: TEST_DATABASE_URL,
  CRASH_TICK_MS: '0',
  BONUS_SWEEP_MS: '0',
  SIM_BLOCK_MS: '0',
  RECONCILE_EVERY_MS: '0',
  ADJUSTMENT_REVIEW_USD: '250',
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
const ADDR = 'sim1' + 'ef'.repeat(19);
const U = (n: number) => BigInt(Math.round(n * 1e6));
let n = 0;
const key = () => `hard-${run}-${n++}`;
type Agent = ReturnType<typeof request.agent>;

const post = (a: Agent, path: string, body: unknown, k: string | null = key()) => {
  const r = a.post(path).set('x-nocta-csrf', '1');
  return (k ? r.set('idempotency-key', k) : r).send(body as object);
};
const adminPost = (a: Agent, path: string, body: unknown = {}, k?: string) => {
  const r = a.post(path).set('x-nocta-csrf', '1').set('Origin', 'http://localhost:3002');
  return (k ? r.set('idempotency-key', k) : r).send(body as object);
};

async function player(name: string, opts: { funds?: string; kyc?: boolean } = {}) {
  const email = `hard-${name}.${run}@example.test`;
  await request(app.getHttpServer()).post('/v1/auth/register').set('x-nocta-csrf', '1')
    .send({ email, password: PASSWORD, dateOfBirth: '1990-01-01', countryCode: 'CA', acceptTerms: true }).expect(201);
  await db.query("UPDATE app_user SET email_verified_at = now(), created_at = now() - interval '3 days', kyc_tier = $2 WHERE email = $1", [email, opts.kyc ? 1 : 0]);
  const agent = request.agent(app.getHttpServer());
  await agent.post('/v1/auth/login').set('x-nocta-csrf', '1').send({ email, password: PASSWORD }).expect(200);
  const id = (await db.query<{ id: string }>('SELECT id FROM app_user WHERE email = $1', [email])).rows[0]!.id;
  if (opts.funds && opts.funds !== '0') {
    await post(agent, '/v1/wallet/sandbox-deposit', { currency: 'USDT', network: 'simulated', amount: opts.funds }).expect(201);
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
  await adminPost(admin, '/v1/admin/auth/login', { email: p.email, password: PASSWORD, code: totp.generate() }).expect(200);
  return { ...p, admin };
}

async function usdt(a: Agent) {
  const w = (await a.get('/v1/wallet').expect(200)).body;
  const c = w.currencies.find((x: { code: string }) => x.code === 'USDT');
  return { available: BigInt(c.available), locked: BigInt(c.locked), bonus: BigInt(c.bonus) };
}

beforeAll(async () => {
  app = await createApp(env);
  app.useLogger(false);
  await app.init();
  chain = app.get(ChainSimulatorService);
});
afterAll(async () => { await app.close(); await db.end(); });

describe('four-eyes manual adjustments', () => {
  it('holds large adjustments for a second staff member and posts them once on approval', async () => {
    const p = await player('fe-target');
    const a = await staff('fe-a', ['finance']);
    const b = await staff('fe-b', ['finance']);

    // Under the threshold: posts at once.
    const small = (await adminPost(a.admin, `/v1/admin/players/${p.id}/adjust`, { currency: 'USDT', direction: 'credit', amount: '100', reason: 'Small goodwill credit' }, key()).expect(201)).body;
    expect(small.pending).toBe(false);
    expect((await usdt(p.agent)).available).toBe(U(100));

    // At or over the threshold: waits, balance unchanged.
    const big = (await adminPost(a.admin, `/v1/admin/players/${p.id}/adjust`, { currency: 'USDT', direction: 'credit', amount: '300', reason: 'Large goodwill credit' }, key()).expect(201)).body;
    expect(big).toMatchObject({ pending: true, usd: 300, threshold: 250 });
    expect((await usdt(p.agent)).available).toBe(U(100));

    const pending = (await a.admin.get('/v1/admin/adjustments?status=pending').expect(200)).body;
    expect(pending.find((r: { id: string }) => r.id === big.requestId)).toMatchObject({ requestedBy: a.email, amount: String(U(300)), status: 'pending' });

    // The requester cannot approve their own request.
    await adminPost(a.admin, `/v1/admin/adjustments/${big.requestId}/approve`, {}).expect(403);
    // A second approver posts it, exactly once, even when approvals race.
    const races = await Promise.all(Array.from({ length: 10 }, () => adminPost(b.admin, `/v1/admin/adjustments/${big.requestId}/approve`, { note: 'Checked' })));
    expect(races.filter((r) => r.status === 200)).toHaveLength(1);
    expect(races.filter((r) => r.status === 409)).toHaveLength(9);
    expect((await usdt(p.agent)).available).toBe(U(400));

    // A rejected request posts nothing; rejection needs a reason.
    const big2 = (await adminPost(a.admin, `/v1/admin/players/${p.id}/adjust`, { currency: 'USDT', direction: 'debit', amount: '300', reason: 'Reverse the large credit' }, key()).expect(201)).body;
    await adminPost(b.admin, `/v1/admin/adjustments/${big2.requestId}/reject`, {}).expect(400);
    await adminPost(b.admin, `/v1/admin/adjustments/${big2.requestId}/reject`, { note: 'Not agreed with the player' }).expect(200);
    await adminPost(b.admin, `/v1/admin/adjustments/${big2.requestId}/approve`, {}).expect(409);
    expect((await usdt(p.agent)).available).toBe(U(400));

    const detail = (await a.admin.get(`/v1/admin/players/${p.id}`).expect(200)).body;
    expect(detail.adjustments.map((r: { status: string }) => r.status).sort()).toEqual(['approved', 'rejected']);
  });

  it('cannot approve a debit the player can no longer cover', async () => {
    const p = await player('fe-debit', { funds: '500', kyc: true });
    const a = await staff('fe-c', ['finance']);
    const b = await staff('fe-d', ['finance']);
    const req = (await adminPost(a.admin, `/v1/admin/players/${p.id}/adjust`, { currency: 'USDT', direction: 'debit', amount: '400', reason: 'Recover a duplicate credit' }, key()).expect(201)).body;
    expect(req.pending).toBe(true);
    // The player moves most of it out before the approval.
    await post(p.agent, '/v1/wallet/withdrawals', { currency: 'USDT', network: 'simulated', amount: '300', address: ADDR }).expect(201);
    await adminPost(b.admin, `/v1/admin/adjustments/${req.requestId}/approve`, {}).expect(400);
    const after = await usdt(p.agent);
    expect(after.available).toBeLessThan(U(400));
  });
});

describe('ledger reconciliation', () => {
  it('passes on a consistent ledger, catches a tampered balance, and records each run', async () => {
    const rec = app.get(ReconciliationService);
    const clean = await rec.run(null);
    expect(clean.issues).toEqual([]);
    expect(clean.ok).toBe(true);
    expect(clean.accountsChecked).toBeGreaterThan(0);

    // Simulate a bug or tampering: the cached balance drifts from the ledger.
    const p = await player('rec', { funds: '50' });
    const acct = (await db.query<{ id: string }>("SELECT id FROM ledger_account WHERE owner_user_id = $1 AND kind = 'user_available' AND currency_code = 'USDT'", [p.id])).rows[0]!.id;
    await db.query('UPDATE account_balance SET balance = balance + 1 WHERE account_id = $1', [acct]);
    try {
      const bad = await rec.run(null);
      expect(bad.ok).toBe(false);
      expect(bad.issues).toEqual(expect.arrayContaining([
        { check: 'balance_matches_entries', detail: expect.objectContaining({ accountId: acct, cached: String(U(50) + 1n), derived: String(U(50)) }) },
        { check: 'currency_sums_to_zero', detail: expect.objectContaining({ currency: 'USDT', total: '1' }) },
      ]));
      const audit = await db.query("SELECT details FROM audit_log WHERE action = 'reconciliation.failed' AND target_id = $1", [String(bad.id)]);
      expect(audit.rowCount).toBe(1);
    } finally {
      await db.query('UPDATE account_balance SET balance = balance - 1 WHERE account_id = $1', [acct]);
    }
    expect((await rec.run(null)).ok).toBe(true);
  });

  it('runs from the admin API for finance staff only, and runIfDue skips a fresh run', async () => {
    const fin = await staff('rec-fin', ['finance']);
    const sup = await staff('rec-sup', ['support']);
    await adminPost(sup.admin, '/v1/admin/reconciliation/run').expect(403);
    const r = (await adminPost(fin.admin, '/v1/admin/reconciliation/run').expect(200)).body;
    expect(r.ok).toBe(true);
    const runs = (await fin.admin.get('/v1/admin/reconciliation').expect(200)).body;
    expect(runs[0]).toMatchObject({ id: r.id, ok: true, triggeredBy: fin.email });
    const dash = (await (await staff('rec-an', ['analyst'])).admin.get('/v1/admin/dashboard').expect(200)).body;
    expect(dash.reconciliation).toMatchObject({ id: r.id, ok: true, issues: 0 });
    // A run just happened, so the scheduler does nothing.
    const rec = app.get(ReconciliationService);
    (rec as unknown as { env: { RECONCILE_EVERY_MS: number } }).env.RECONCILE_EVERY_MS = 3_600_000;
    expect(await rec.runIfDue()).toBeNull();
    (rec as unknown as { env: { RECONCILE_EVERY_MS: number } }).env.RECONCILE_EVERY_MS = 0;
    // Runs are append-only.
    await expect(db.query('DELETE FROM reconciliation_run WHERE id = $1', [r.id])).rejects.toThrow(/append-only/);
  });
});

describe('concurrency on money paths (100-way)', () => {
  it('100 parallel bets never overspend and keep the ledger exact', async () => {
    const p = await player('c-bets', { funds: '10' });
    const res = await Promise.all(Array.from({ length: 100 }, () => post(p.agent, '/v1/games/dice/bet', { currency: 'USDT', amount: '0.5', target: 98, direction: 'over' })));
    expect(res.every((r) => r.status === 201 || r.body.message === 'Insufficient balance')).toBe(true);
    const ok = res.filter((r) => r.status === 201).map((r) => r.body);
    expect(new Set(ok.map((b) => b.nonce)).size).toBe(ok.length);
    const paid = ok.reduce((s, b) => s + BigInt(b.payout), 0n);
    expect((await usdt(p.agent)).available).toBe(U(10) - BigInt(ok.length) * U(0.5) + paid);
  });

  it('100 parallel withdrawals lock exactly what the balance covers', async () => {
    const p = await player('c-wd', { funds: '100', kyc: true });
    const res = await Promise.all(Array.from({ length: 100 }, () => post(p.agent, '/v1/wallet/withdrawals', { currency: 'USDT', network: 'simulated', amount: '10', address: ADDR })));
    const ok = res.filter((r) => r.status === 201).length;
    expect(ok).toBe(9); // 10 + 0.2 fee each
    const b = await usdt(p.agent);
    expect(b.locked).toBe(U(10.2) * 9n);
    expect(b.available + b.locked).toBe(U(100));
  });

  it('100 parallel deposits with one idempotency key credit once', async () => {
    const p = await player('c-dep');
    const k = key();
    const res = await Promise.all(Array.from({ length: 100 }, () => post(p.agent, '/v1/wallet/sandbox-deposit', { currency: 'USDT', network: 'simulated', amount: '25' }, k)));
    expect(res.every((r) => r.status === 201 || r.status === 409)).toBe(true);
    for (let i = 0; i < 3; i++) await chain.tick();
    expect((await usdt(p.agent)).available).toBe(U(25));
  });

  it('parallel reward claims and bonus activations pay once', async () => {
    const p = await player('c-claim', { funds: '1000' });
    for (let i = 0; i < 5; i++) await post(p.agent, '/v1/games/coinflip/bet', { currency: 'USDT', amount: '10', side: 'heads' }).expect(201);
    const before = await usdt(p.agent);
    const claims = await Promise.all(Array.from({ length: 50 }, () => post(p.agent, '/v1/rewards/claim', { kind: 'rakeback', currency: 'USDT' })));
    expect(claims.filter((r) => r.status === 201)).toHaveLength(1);
    expect((await usdt(p.agent)).available - before.available).toBe(BigInt(claims.find((r) => r.status === 201)!.body.amount));

    const acts = await Promise.all(Array.from({ length: 50 }, () => post(p.agent, '/v1/bonuses/activate', { code: 'RAIKA10' })));
    expect(acts.filter((r) => r.status === 201)).toHaveLength(1);
    expect((await usdt(p.agent)).bonus).toBe(U(10));
  });

  it('100 parallel admin adjustments with one idempotency key post once', async () => {
    const p = await player('c-adj');
    const fin = await staff('c-fin', ['finance']);
    const k = key();
    const res = await Promise.all(Array.from({ length: 100 }, () => adminPost(fin.admin, `/v1/admin/players/${p.id}/adjust`, { currency: 'USDT', direction: 'credit', amount: '7', reason: 'Concurrency check' }, k)));
    expect(res.every((r) => r.status === 201 || r.status === 409)).toBe(true);
    expect((await usdt(p.agent)).available).toBe(U(7));
  });

  it('the ledger still reconciles after all of the above', async () => {
    const r = await app.get(ReconciliationService).run(null);
    expect(r.issues).toEqual([]);
  });
});

describe('encryption at rest', () => {
  it('rejects truncated or altered AES-GCM ciphertext', () => {
    const k = 'cd'.repeat(32);
    const blob = encrypt('JBSWY3DPEHPK3PXP', k);
    expect(decrypt(blob, k)).toBe('JBSWY3DPEHPK3PXP');
    expect(() => decrypt(blob.subarray(0, 20), k)).toThrow();
    const flipped = Buffer.from(blob); flipped[flipped.length - 1]! ^= 1;
    expect(() => decrypt(flipped, k)).toThrow();
    // A blob whose tag is cut to 4 bytes must not verify.
    const short = Buffer.concat([blob.subarray(0, 16), blob.subarray(28)]);
    expect(() => decrypt(short, k)).toThrow();
  });
});
