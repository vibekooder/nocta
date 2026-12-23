import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Secret, TOTP } from 'otpauth';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { loadEnv } from '../src/config/env.js';
import { TEST_DATABASE_URL } from './db-url.js';

const env = loadEnv({
  PLATFORM_MODE: 'sandbox', COMPETE_TICK_MS: '0',
  DATABASE_URL: TEST_DATABASE_URL,
  CRASH_TICK_MS: '0',
  BONUS_SWEEP_MS: '0',
  REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379',
  RATE_LIMIT_PER_MINUTE: '100000',
  APP_ENCRYPTION_KEY: 'cd'.repeat(32),
  WEB_ORIGIN: 'http://localhost:3000',
});
const db = new pg.Pool({ connectionString: env.DATABASE_URL });
let app: INestApplication;
const run = Date.now().toString(36);
const mail = (name: string) => `${name}.${run}@example.test`;
const PASSWORD = 'correct horse battery';
const adult = '1990-05-17';

const api = () => request(app.getHttpServer());
const post = (path: string, agent?: ReturnType<typeof request.agent>) =>
  (agent ?? api()).post(path).set('x-nocta-csrf', '1').set('origin', 'http://localhost:3000');

async function lastMail(to: string, template: string) {
  const res = await api().get('/v1/dev/mailbox').query({ to });
  const m = res.body.find((e: { template: string }) => e.template === template);
  if (!m) throw new Error(`no ${template} mail for ${to}`);
  return m as { actionUrl: string; subject: string };
}
const tokenFrom = (url: string) => new URL(url).searchParams.get('token')!;

async function registerAndLogin(name: string) {
  const email = mail(name);
  await post('/v1/auth/register').send({ email, password: PASSWORD, dateOfBirth: adult, countryCode: 'CA', acceptTerms: true }).expect(201);
  const agent = request.agent(app.getHttpServer());
  await post('/v1/auth/login', agent).send({ email, password: PASSWORD }).expect(200);
  return { email, agent };
}

beforeAll(async () => {
  app = await createApp(env);
  app.useLogger(false);
  await app.init();
});
afterAll(async () => {
  await app.close();
  await db.end();
});

describe('registration', () => {
  it('creates an account, hashes the password with argon2id and sends a verification email', async () => {
    const email = mail('reg');
    await post('/v1/auth/register').send({ email, password: PASSWORD, dateOfBirth: adult, countryCode: 'CA', acceptTerms: true }).expect(201);
    const { rows } = await db.query('SELECT c.password_hash FROM credential c JOIN app_user u ON u.id = c.user_id WHERE u.email = $1', [email]);
    expect(rows[0].password_hash).toMatch(/^\$argon2id\$/);
    expect(rows[0].password_hash).not.toContain(PASSWORD);
    const m = await lastMail(email, 'verify_email');
    expect(m.actionUrl).toContain('/verify-email?token=');
  });

  it('rejects duplicates, minors, blocked countries and bad input', async () => {
    const email = mail('dup');
    const body = { email, password: PASSWORD, dateOfBirth: adult, countryCode: 'CA', acceptTerms: true };
    await post('/v1/auth/register').send(body).expect(201);
    await post('/v1/auth/register').send({ ...body, email: email.toUpperCase() }).expect(409);
    const year = new Date().getUTCFullYear();
    await post('/v1/auth/register').send({ ...body, email: mail('minor'), dateOfBirth: `${year - 17}-01-01` }).expect(403);
    // Estonia requires 21
    const r = await post('/v1/auth/register').send({ ...body, email: mail('ee'), countryCode: 'EE', dateOfBirth: `${year - 20}-01-01` }).expect(403);
    expect(r.body.message).toMatch(/21/);
    await post('/v1/auth/register').send({ ...body, email: mail('us'), countryCode: 'US' }).expect(403);
    const bad = await post('/v1/auth/register').send({ email: 'nope', password: 'short', dateOfBirth: 'x', countryCode: 'C', acceptTerms: false }).expect(400);
    const paths = bad.body.issues.map((i: { path: string }) => i.path);
    expect(paths).toEqual(expect.arrayContaining(['email', 'password', 'dateOfBirth', 'countryCode', 'acceptTerms']));
  });

  it('refuses state-changing requests without the CSRF header or from another origin', async () => {
    await api().post('/v1/auth/register').send({}).expect(403);
    await api().post('/v1/auth/register').set('x-nocta-csrf', '1').set('origin', 'https://evil.example').send({}).expect(403);
  });
});

describe('email verification and sessions', () => {
  it('verifies email once, and the token cannot be reused', async () => {
    const { email, agent } = await registerAndLogin('verify');
    expect((await agent.get('/v1/me').expect(200)).body.emailVerified).toBe(false);
    const token = tokenFrom((await lastMail(email, 'verify_email')).actionUrl);
    await post('/v1/auth/verify-email').send({ token }).expect(200);
    await post('/v1/auth/verify-email').send({ token }).expect(400);
    expect((await agent.get('/v1/me').expect(200)).body.emailVerified).toBe(true);
  });

  it('sets an httpOnly SameSite cookie, and logout ends the session', async () => {
    const email = mail('cookie');
    await post('/v1/auth/register').send({ email, password: PASSWORD, dateOfBirth: adult, countryCode: 'CA', acceptTerms: true }).expect(201);
    const res = await post('/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
    const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    const session = cookies.find((c) => c.startsWith('nocta_session='))!;
    expect(session).toMatch(/HttpOnly/i);
    expect(session).toMatch(/SameSite=Lax/i);
    const cookieHeader = session.split(';')[0]!;
    await api().get('/v1/me').set('cookie', cookieHeader).expect(200);
    await post('/v1/auth/logout').set('cookie', cookieHeader).expect(200);
    await api().get('/v1/me').set('cookie', cookieHeader).expect(401);
    await api().get('/v1/me').expect(401);
  });

  it('does not reveal whether an email exists, and locks out after 5 failures', async () => {
    const { email } = await registerAndLogin('lock');
    const wrong = await post('/v1/auth/login').send({ email, password: 'wrong password!' }).expect(401);
    const unknown = await post('/v1/auth/login').send({ email: mail('nobody'), password: 'wrong password!' }).expect(401);
    expect(wrong.body.message).toBe(unknown.body.message);
    for (let i = 0; i < 4; i++) await post('/v1/auth/login').send({ email, password: 'wrong password!' });
    await post('/v1/auth/login').send({ email, password: PASSWORD }).expect(429);
  });

  it('lists sessions, revokes another session and records security events', async () => {
    const { email, agent } = await registerAndLogin('sessions');
    const other = request.agent(app.getHttpServer());
    await post('/v1/auth/login', other).set('user-agent', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604.1').send({ email, password: PASSWORD }).expect(200);
    expect((await lastMail(email, 'new_device')).subject).toMatch(/New sign-in/);
    const list = (await agent.get('/v1/me/sessions').expect(200)).body as { id: string; current: boolean }[];
    expect(list).toHaveLength(2);
    const target = list.find((s) => !s.current)!;
    await post(`/v1/me/sessions/${target.id}`, agent).expect(404); // POST is not the revoke verb
    await agent.delete(`/v1/me/sessions/${target.id}`).set('x-nocta-csrf', '1').expect(200);
    await other.get('/v1/me').expect(401);
    const events = (await agent.get('/v1/me/security-events').expect(200)).body.map((e: { kind: string }) => e.kind);
    expect(events).toEqual(expect.arrayContaining(['registered', 'login', 'session_revoked']));
  });
});

describe('password reset and change', () => {
  it('resets the password with a single-use token and signs out every session', async () => {
    const { email, agent } = await registerAndLogin('reset');
    await post('/v1/auth/password/forgot').send({ email }).expect(202);
    await post('/v1/auth/password/forgot').send({ email: mail('ghost') }).expect(202);
    const token = tokenFrom((await lastMail(email, 'password_reset')).actionUrl);
    await post('/v1/auth/password/reset').send({ token, password: 'a brand new secret' }).expect(200);
    await post('/v1/auth/password/reset').send({ token, password: 'another new secret' }).expect(400);
    await agent.get('/v1/me').expect(401);
    await post('/v1/auth/login').send({ email, password: PASSWORD }).expect(401);
    await post('/v1/auth/login').send({ email, password: 'a brand new secret' }).expect(200);
  });

  it('changes the password only with the current one', async () => {
    const { email, agent } = await registerAndLogin('change');
    await post('/v1/me/password', agent).send({ currentPassword: 'nope', newPassword: 'whatever secret 1' }).expect(400);
    await post('/v1/me/password', agent).send({ currentPassword: PASSWORD, newPassword: 'whatever secret 1' }).expect(200);
    await agent.get('/v1/me').expect(200); // current session survives
    await post('/v1/auth/login').send({ email, password: 'whatever secret 1' }).expect(200);
  });
});

describe('two-factor authentication', () => {
  it('enables TOTP, requires it at login, accepts a recovery code once, and disables', async () => {
    const { email, agent } = await registerAndLogin('totp');
    const setup = (await post('/v1/me/2fa/setup', agent).expect(200)).body as { secret: string; otpauthUri: string };
    expect(setup.otpauthUri).toMatch(/^otpauth:\/\/totp\//);
    const { rows } = await db.query('SELECT secret_ciphertext FROM totp_secret t JOIN app_user u ON u.id = t.user_id WHERE u.email = $1', [email]);
    expect(rows[0].secret_ciphertext.toString('utf8')).not.toContain(setup.secret);

    const totp = new TOTP({ secret: Secret.fromBase32(setup.secret), digits: 6, period: 30 });
    await post('/v1/me/2fa/enable', agent).send({ code: '000000' }).expect(400);
    const enabled = (await post('/v1/me/2fa/enable', agent).send({ code: totp.generate() }).expect(200)).body as { recoveryCodes: string[] };
    expect(enabled.recoveryCodes).toHaveLength(8);
    expect((await agent.get('/v1/me')).body.twoFactorEnabled).toBe(true);

    const needs = await post('/v1/auth/login').send({ email, password: PASSWORD }).expect(401);
    expect(needs.body.requires2fa).toBe(true);
    // the code used to enable cannot be replayed; the next time step's code works
    const next = totp.generate({ timestamp: Date.now() + 30_000 });
    await post('/v1/auth/login').send({ email, password: PASSWORD, code: next }).expect(200);
    await post('/v1/auth/login').send({ email, password: PASSWORD, code: next }).expect(401);

    const rc = enabled.recoveryCodes[0]!;
    await post('/v1/auth/login').send({ email, password: PASSWORD, code: rc }).expect(200);
    await post('/v1/auth/login').send({ email, password: PASSWORD, code: rc }).expect(401);

    await post('/v1/me/2fa/disable', agent).send({ code: enabled.recoveryCodes[1], password: 'wrong' }).expect(400);
    await post('/v1/me/2fa/disable', agent).send({ code: enabled.recoveryCodes[1], password: PASSWORD }).expect(200);
    await post('/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
  });
});

describe('account', () => {
  it('requires a verified email for KYC, then the mock approves level 1', async () => {
    const { email, agent } = await registerAndLogin('kyc');
    const body = { legalName: 'Test Person', documentType: 'passport', documentNumber: 'AB123456' };
    await post('/v1/me/kyc', agent).send(body).expect(400);
    await post('/v1/auth/verify-email').send({ token: tokenFrom((await lastMail(email, 'verify_email')).actionUrl) }).expect(200);
    await post('/v1/me/kyc', agent).send({ ...body, documentNumber: '!' }).expect(400);
    await post('/v1/me/kyc', agent).send(body).expect(201);
    expect((await agent.get('/v1/me')).body.kycTier).toBe(1);
    await post('/v1/me/kyc', agent).send(body).expect(409);
    const { rows } = await db.query(`SELECT count(*)::int AS n FROM kyc_case k JOIN app_user u ON u.id = k.user_id WHERE u.email = $1 AND k.decision_note LIKE '%AB123456%'`, [email]);
    expect(rows[0].n).toBe(0); // document number is never stored
  });

  it('sets a unique username and returns an empty ledger-backed dashboard', async () => {
    const a = await registerAndLogin('name1');
    const b = await registerAndLogin('name2');
    const name = `u_${run}`.slice(0, 20);
    await a.agent.patch('/v1/me').set('x-nocta-csrf', '1').send({ username: name }).expect(200);
    await b.agent.patch('/v1/me').set('x-nocta-csrf', '1').send({ username: name }).expect(409);
    await b.agent.patch('/v1/me').set('x-nocta-csrf', '1').send({ username: 'no spaces!' }).expect(400);
    const dash = (await a.agent.get('/v1/me/dashboard').expect(200)).body;
    expect(dash.balances).toEqual([]);
    expect(dash.recentTransactions).toEqual([]);
  });
});
