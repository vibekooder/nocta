import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { createSigner, loadConfig } from '@nocta/signer/server';
import { HDKey } from '@scure/bip32';
import { mnemonicToSeedSync } from '@scure/bip39';
import { mkdtempSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Secret, TOTP } from 'otpauth';
import pg from 'pg';
import request from 'supertest';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { SepoliaWatcherService } from '../src/chain/sepolia-watcher.service.js';
import { loadEnv } from '../src/config/env.js';
import { ReconciliationService } from '../src/ops/reconciliation.service.js';
import { PayoutService } from '../src/payments/payout.service.js';
import { TEST_DATABASE_URL } from './db-url.js';
import { FakeChain } from './fake-chain.js';
import { resetDatabase } from './reset-db.js';

const NET = 'ethereum-sepolia';
const PASSWORD = 'correct horse battery';
const SECRET = 'q'.repeat(40);
const XPUB = HDKey.fromMasterSeed(mnemonicToSeedSync('test test test test test test test test test test test junk')).derive("m/44'/60'/0'/0").publicExtendedKey;
const HOT_KEY = generatePrivateKey();
const HOT = privateKeyToAccount(HOT_KEY);
const milli = 10n ** 15n; // 0.001 ETH
const FEE = milli / 2n;

// Its own database: the books are compared with this file's chain, and other tests use another one.
const DATABASE_URL = `${TEST_DATABASE_URL}_payments`;

const run = Date.now().toString(36);
const db = new pg.Pool({ connectionString: DATABASE_URL });
const chain = new FakeChain();
let signer: Server;
let app: INestApplication;
let watcher: SepoliaWatcherService;
let payouts: PayoutService;
let n = 0;
type Agent = ReturnType<typeof request.agent>;
const baseEnv = {
  PLATFORM_MODE: 'sandbox', DATABASE_URL, REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379', APP_ENCRYPTION_KEY: 'ab'.repeat(32),
  COMPETE_TICK_MS: '0', CRASH_TICK_MS: '0', BONUS_SWEEP_MS: '0', SIM_BLOCK_MS: '0', RECONCILE_EVERY_MS: '0', SEPOLIA_POLL_MS: '0', PAYOUT_TICK_MS: '0',
  RATE_LIMIT_PER_MINUTE: '100000', WEB_ORIGIN: 'http://localhost:3000', ADMIN_ORIGIN: 'http://localhost:3002', SEPOLIA_XPUB: XPUB,
};

const post = (a: Agent, path: string, body: object) => a.post(path).set('x-nocta-csrf', '1').set('idempotency-key', `pay-${run}-${n++}`).send(body);
const admin = (a: Agent, method: 'post' | 'put', path: string, body: object) => a[method](path).set('x-nocta-csrf', '1').set('Origin', 'http://localhost:3002').send(body);
const freshAddress = () => privateKeyToAccount(generatePrivateKey()).address;

interface Player { agent: Agent; id: string; email: string; code: () => string }
async function player(name: string, o: { twoFactor?: boolean } = {}): Promise<Player> {
  const email = `pay-${name}.${run}@example.test`;
  await request(app.getHttpServer()).post('/v1/auth/register').set('x-nocta-csrf', '1')
    .send({ email, password: PASSWORD, dateOfBirth: '1990-01-01', countryCode: 'CA', acceptTerms: true }).expect(201);
  await db.query("UPDATE app_user SET email_verified_at = now(), created_at = now() - interval '3 days', kyc_tier = 1 WHERE email = $1", [email]);
  const agent = request.agent(app.getHttpServer());
  await agent.post('/v1/auth/login').set('x-nocta-csrf', '1').send({ email, password: PASSWORD }).expect(200);
  const id = (await db.query<{ id: string }>('SELECT id FROM app_user WHERE email = $1', [email])).rows[0]!.id;
  if (o.twoFactor === false) return { agent, id, email, code: () => '' };
  const setup = (await agent.post('/v1/me/2fa/setup').set('x-nocta-csrf', '1').expect(200)).body;
  const totp = new TOTP({ secret: Secret.fromBase32(setup.secret) });
  await agent.post('/v1/me/2fa/enable').set('x-nocta-csrf', '1').send({ code: totp.generate() }).expect(200);
  // Recovery codes work once each, so tests never wait for the next 30-second code.
  const codes = Array.from({ length: 8 }, (_, i) => `test${run}${n++}x${i}`.toLowerCase());
  for (const c of codes) await db.query("INSERT INTO recovery_code (user_id, code_hash) VALUES ($1, encode(digest($2, 'sha256'), 'hex'))", [id, c]);
  return { agent, id, email, code: () => codes.pop()! };
}
async function staff(name: string, role: string) {
  const p = await player(name);
  await db.query('INSERT INTO user_role (user_id, role_code) VALUES ($1, $2)', [p.id, role]);
  const a = request.agent(app.getHttpServer());
  await a.post('/v1/admin/auth/login').set('x-nocta-csrf', '1').set('Origin', 'http://localhost:3002').send({ email: p.email, password: PASSWORD, code: p.code() }).expect(200);
  return { ...p, admin: a };
}
async function address(p: Player, currency = 'ETH') {
  return (await post(p.agent, '/v1/wallet/deposit-address', { currency, network: NET }).expect(200)).body.address as string;
}
async function fund(p: Player, value: bigint, currency = 'ETH') {
  const [tx] = chain.mine([{ to: await address(p, currency), value, token: currency === 'USDC' }]);
  await settleDeposits();
  return tx!;
}
async function settleDeposits() { await watcher.poll(); chain.mineEmpty(12); await watcher.poll(); }
const deposit = async (tx: string) => (await db.query('SELECT id, status, hold_reasons, currency_code, amount::text FROM chain_deposit WHERE tx_hash = $1', [tx])).rows[0];
async function balance(p: Player, currency = 'ETH') {
  const c = (await p.agent.get('/v1/wallet').expect(200)).body.currencies.find((x: { code: string }) => x.code === currency);
  return { available: BigInt(c.available), locked: BigInt(c.locked), outside: BigInt(c.outside) };
}
const withdraw = (p: Player, amount: string, to = freshAddress() as string, currency = 'ETH') =>
  post(p.agent, '/v1/wallet/withdrawals', { currency, network: NET, amount, address: to, code: p.code() });
/** A withdrawal that has passed review. */
async function approved(p: Player, amount: string, to = freshAddress() as string, currency = 'ETH') {
  const w = (await withdraw(p, amount, to, currency).expect(201)).body as { id: string };
  await admin(boss.admin, 'post', `/v1/admin/withdrawals/${w.id}/approve`, {}).expect(200);
  return w.id;
}
const state = async (id: string) => (await db.query(
  `SELECT w.status, w.risk_flags, w.tx_hash, w.confirmations, p.status AS payout, p.nonce::int, p.last_error,
          (SELECT count(*)::int FROM chain_payout_tx t WHERE t.payout_id = p.id) AS versions
     FROM withdrawal_request w LEFT JOIN chain_payout p ON p.withdrawal_id = w.id WHERE w.id = $1`, [id])).rows[0];
const control = async () => (await db.query('SELECT withdrawals_paused, reason FROM payment_control WHERE network_code = $1', [NET])).rows[0];
let boss: Awaited<ReturnType<typeof staff>>;

beforeAll(async () => {
  await resetDatabase(DATABASE_URL);
  await db.query("INSERT INTO jurisdiction_rule (country_code, allowed) VALUES ('CA', true)");
  signer = createSigner(loadConfig({
    SIGNER_PRIVATE_KEY: HOT_KEY, SIGNER_SECRET: SECRET, SIGNER_JOURNAL_FILE: join(mkdtempSync(join(tmpdir(), 'pay-')), 'j.jsonl'),
    SIGNER_MAX_ETH_PER_TX: '0.5', SIGNER_MAX_ETH_PER_DAY: '10',
  }));
  await new Promise<void>((r) => signer.listen(0, '127.0.0.1', r));
  app = await createApp(loadEnv({ ...baseEnv, SIGNER_URL: `http://127.0.0.1:${(signer.address() as AddressInfo).port}`, SIGNER_SECRET: SECRET }), { evmRpc: chain });
  app.useLogger(false);
  await app.init();
  watcher = app.get(SepoliaWatcherService);
  payouts = app.get(PayoutService);
  chain.eth.set(HOT.address.toLowerCase(), 5000n * milli);
  chain.usdc.set(HOT.address.toLowerCase(), 1_000_000_000n);
  await watcher.poll();
  boss = await staff('boss', 'finance');
});
afterAll(async () => {
  await app.close(); await db.end(); signer.close();
});
beforeEach(async () => {
  chain.loseReply = false; chain.ignoreSends = false; chain.rejects.clear(); chain.baseFee = 10n ** 9n;
  await db.query('UPDATE payment_control SET withdrawals_paused = false, deposits_paused = false, reason = NULL WHERE network_code = $1', [NET]);
});

describe('deposits from outside', () => {
  it('credits USDC as well as ETH, once', async () => {
    const p = await player('usdc');
    const tx = await fund(p, 25_000_000n, 'USDC');
    expect(await deposit(tx)).toMatchObject({ status: 'credited', currency_code: 'USDC', amount: '25000000' });
    await watcher.poll();
    expect(await balance(p, 'USDC')).toMatchObject({ available: 25_000_000n, outside: 25_000_000n });
  });

  it('gives no address where no rule allows the country, and holds money that arrives anyway', async () => {
    const p = await player('norule');
    const to = await address(p);
    await db.query("UPDATE app_user SET country_code = 'NZ' WHERE id = $1", [p.id]); // no rule for NZ
    expect((await post(p.agent, '/v1/wallet/deposit-address', { currency: 'ETH', network: NET }).expect(403)).body.code).toBe('jurisdiction_blocked');
    await post(p.agent, '/v1/wallet/sandbox-deposit', { currency: 'ETH', network: 'simulated', amount: '0.1' }).expect(201); // play money stays open
    const [tx] = chain.mine([{ to, value: 20n * milli }]);
    await settleDeposits();
    expect(await deposit(tx!)).toMatchObject({ status: 'held', hold_reasons: ['country_not_allowed'] });
    expect((await balance(p)).available).toBe(0n);
  });

  it('holds deposits during a break or over the limit, and staff can release them once', async () => {
    const p = await player('hold');
    const to = await address(p);
    await db.query("INSERT INTO rg_limit (user_id, kind, period, currency_code, amount) VALUES ($1, 'deposit', 'day', 'ETH', $2)", [p.id, (30n * milli).toString()]);
    const [a, b] = chain.mine([{ to, value: 20n * milli }, { to, value: 20n * milli }]);
    await settleDeposits();
    // Together they pass the limit, so neither may slip through on its own.
    expect([(await deposit(a!)).status, (await deposit(b!)).status]).toEqual(['held', 'held']);
    await db.query("INSERT INTO rg_exclusion (user_id, kind, ends_at) VALUES ($1, 'cooling_off', now() + interval '1 day')", [p.id]);
    const [c] = chain.mine([{ to, value: 5n * milli }]);
    await settleDeposits();
    const held = await deposit(c!);
    expect(held.hold_reasons).toEqual(['on_a_break', 'over_deposit_limit']);

    const support = await staff('support', 'support');
    await admin(support.admin, 'post', `/v1/admin/payments/deposits/${held.id}/release`, { note: 'Checked with player' }).expect(403);
    const list = (await boss.admin.get('/v1/admin/payments').expect(200)).body;
    expect(list.held.map((d: { id: string }) => d.id)).toContain(held.id);
    await admin(boss.admin, 'post', `/v1/admin/payments/deposits/${held.id}/release`, { note: 'Checked with player' }).expect(200);
    await admin(boss.admin, 'post', `/v1/admin/payments/deposits/${held.id}/release`, { note: 'Checked with player' }).expect(409);
    expect((await balance(p)).available).toBe(5n * milli);
  });

  it('checks the visitor’s location when the edge reports it', async () => {
    const other = await createApp(loadEnv({ ...baseEnv, GEO_COUNTRY_HEADER: 'x-test-country' }), { evmRpc: chain });
    other.useLogger(false); await other.init();
    try {
      const p = await player('geo');
      const agent = request.agent(other.getHttpServer());
      await agent.post('/v1/auth/login').set('x-nocta-csrf', '1').send({ email: p.email, password: PASSWORD, code: p.code() }).expect(200);
      const ask = (country?: string) => { const r = post(agent, '/v1/wallet/deposit-address', { currency: 'ETH', network: NET }); return country ? r.set('x-test-country', country) : r; };
      for (const c of ['US', 'NZ', undefined]) expect((await ask(c).expect(403)).body.code).toBe('location_blocked');
      await ask('CA').expect(200);
    } finally {
      await other.close();
      // That app had no signer, so starting it switched withdrawals off.
      await db.query("UPDATE currency_network SET withdrawals_enabled = true WHERE network_code = $1 AND currency_code IN ('ETH', 'USDC')", [NET]);
    }
  });
});

describe('withdrawals to outside', () => {
  it('needs two-factor, a sound address and money that came from outside', async () => {
    const no2fa = await player('no2fa', { twoFactor: false });
    await fund(no2fa, 50n * milli);
    expect((await withdraw(no2fa, '0.01').expect(403)).body.code).toBe('2fa_setup_required');

    const p = await player('rules');
    await fund(p, 50n * milli);
    await post(p.agent, '/v1/wallet/sandbox-deposit', { currency: 'ETH', network: 'simulated', amount: '1' }).expect(201);
    const good = freshAddress();
    const swapped = good.replace(/[a-fA-F](?!.*[a-fA-F])/, (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()));
    for (const bad of [swapped, `0x${'0'.repeat(40)}`, HOT.address, (await address(p)).toLowerCase(), 'sim1' + 'ab'.repeat(19)]) {
      expect((await withdraw(p, '0.01', bad).expect(400)).body.field).toBe('address');
    }
    expect((await withdraw(p, '0.05', good).expect(400)).body.message).toMatch(/Faucet funds/); // 0.05 plus the fee
    expect(await balance(p)).toMatchObject({ locked: 0n, outside: 50n * milli });
  });

  it('sends ETH after review, waits for confirmations, and books amount, fee and gas', async () => {
    const p = await player('eth');
    await fund(p, 50n * milli);
    const to = freshAddress();
    const w = (await withdraw(p, '0.02', to).expect(201)).body;
    expect(w).toMatchObject({ status: 'review', riskFlags: ['new_address'] });
    await payouts.tick();
    expect((await state(w.id)).payout).toBeNull(); // nothing moves before the review
    // The sandbox shortcut must not approve a withdrawal that really leaves.
    await post(p.agent, `/v1/dev/withdrawals/${w.id}/approve`, {}).expect(403);

    await admin(boss.admin, 'post', `/v1/admin/withdrawals/${w.id}/approve`, {}).expect(200);
    await payouts.tick();
    const sent = await state(w.id);
    expect(sent).toMatchObject({ status: 'broadcast', payout: 'submitted' });
    await p.agent.post(`/v1/wallet/withdrawals/${w.id}/cancel`).set('x-nocta-csrf', '1').expect(409);

    chain.mine();
    expect(chain.receipts.get(sent.tx_hash)?.status).toBe('0x1');
    chain.mineEmpty(10);
    await payouts.tick();
    expect(await state(w.id)).toMatchObject({ status: 'broadcast', confirmations: 11 });
    chain.mine();
    expect((await payouts.tick()).completed).toBe(1);
    expect((await payouts.tick()).completed).toBe(0);
    expect(await state(w.id)).toMatchObject({ status: 'completed', payout: 'confirmed' });
    expect(await balance(p)).toEqual({ available: 30n * milli - FEE, locked: 0n, outside: 30n * milli - FEE });
    const cost = (await db.query("SELECT e.amount::text FROM ledger_entry e JOIN ledger_account a ON a.id = e.account_id JOIN chain_payout p ON p.cost_transaction_id = e.transaction_id WHERE p.withdrawal_id = $1 AND a.kind = 'network_costs'", [w.id])).rows[0];
    expect(cost.amount).toBe((-21_000n * chain.baseFee).toString());

    // The same address again needs no second review.
    const again = (await withdraw(p, '0.006', to).expect(201)).body;
    expect(again.status).toBe('approved');
  });

  it('sends USDC', async () => {
    const p = await player('usdcout');
    await fund(p, 50_000_000n, 'USDC');
    const id = await approved(p, '20', freshAddress(), 'USDC');
    await payouts.tick(); chain.mineEmpty(12); await payouts.tick();
    expect(await state(id)).toMatchObject({ status: 'completed' });
    expect((await balance(p, 'USDC')).available).toBe(50_000_000n - 20_000_000n - 2_000_000n);
  });

  it('never pays twice when the reply to a send is lost', async () => {
    const p = await player('lost');
    await fund(p, 50n * milli);
    chain.loseReply = true;
    const id = await approved(p, '0.01');
    const before = chain.sent.length;
    await payouts.tick();
    expect(await state(id)).toMatchObject({ status: 'sending', payout: 'signed' });
    chain.loseReply = false;
    await payouts.tick(); await payouts.tick();
    chain.mineEmpty(12); await payouts.tick();
    expect(await state(id)).toMatchObject({ status: 'completed', versions: 1 });
    expect(chain.sent.length - before).toBe(1);
  });

  it('replaces a stuck transaction with a higher fee and the same nonce', async () => {
    const p = await player('stuck');
    await fund(p, 50n * milli);
    const id = await approved(p, '0.01');
    await payouts.tick();
    const first = await state(id);
    chain.baseFee = 3n * 10n ** 9n; // the first offer is now too low
    chain.mineEmpty(3);
    await db.query("UPDATE chain_payout_tx SET created_at = now() - interval '11 minutes' WHERE tx_hash = $1", [first.tx_hash]);
    await payouts.tick();
    const second = await state(id);
    expect(second).toMatchObject({ versions: 2, nonce: first.nonce, status: 'broadcast' });
    expect(second.tx_hash).not.toBe(first.tx_hash);
    chain.mineEmpty(12); await payouts.tick();
    expect(await state(id)).toMatchObject({ status: 'completed', tx_hash: second.tx_hash });
  });

  it('returns the funds when the chain rejects the transfer, and asks staff when it would', async () => {
    const p = await player('reject');
    await fund(p, 100n * milli);
    const start = await balance(p);
    const a = freshAddress(), b = freshAddress();
    chain.rejects.set(a.toLowerCase(), 'mined');
    chain.rejects.set(b.toLowerCase(), 'estimate');
    const mined = await approved(p, '0.01', a);
    await payouts.tick(); chain.mineEmpty(12);
    expect((await payouts.tick()).failed).toBe(1);
    expect(await state(mined)).toMatchObject({ status: 'failed', payout: 'failed' });
    expect(await balance(p)).toEqual(start);

    const refused = await approved(p, '0.01', b);
    await payouts.tick();
    expect(await state(refused)).toMatchObject({ status: 'review', payout: null });
    expect((await state(refused)).risk_flags).toContain('destination_rejects');
  });

  it('goes back to review when the signer refuses, and leaves no gap in the nonces', async () => {
    const p = await player('refuse');
    await fund(p, 900n * milli);
    const big = await approved(p, '0.6'); // the signer's own limit is 0.5
    const small = await approved(p, '0.01');
    await payouts.tick();
    expect(await state(big)).toMatchObject({ status: 'review', payout: null });
    expect((await state(big)).risk_flags).toContain('signer_refused');
    chain.mineEmpty(12); await payouts.tick();
    expect(await state(small)).toMatchObject({ status: 'completed' });
  });

  it('waits when the hot wallet is short, when paused, and when the account gets suspended', async () => {
    const p = await player('wait');
    await fund(p, 50n * milli);
    const hot = HOT.address.toLowerCase(), money = chain.eth.get(hot)!;
    const id = await approved(p, '0.01');
    chain.eth.set(hot, milli);
    await payouts.tick();
    expect(await state(id)).toMatchObject({ status: 'approved', payout: null });
    expect((await boss.admin.get('/v1/admin/payments').expect(200)).body.payouts.waiting).toMatch(/needs more ETH/);
    chain.eth.set(hot, money);

    await admin(boss.admin, 'put', `/v1/admin/payments/controls/${NET}`, { depositsPaused: false, withdrawalsPaused: true, reason: 'Maintenance' }).expect(200);
    await payouts.tick();
    expect((await state(id)).status).toBe('approved');
    expect((await withdraw(p, '0.01').expect(403)).body.code).toBe('payments_paused');
    await admin(boss.admin, 'put', `/v1/admin/payments/controls/${NET}`, { depositsPaused: false, withdrawalsPaused: false, reason: 'Done now' }).expect(200);

    await db.query("UPDATE app_user SET status = 'suspended' WHERE id = $1", [p.id]);
    await payouts.tick();
    expect(await state(id)).toMatchObject({ status: 'review', payout: null });
  });

  it('fits parallel requests under one allowance, and parallel passes send each payout once', async () => {
    const p = await player('race');
    await fund(p, 50n * milli);
    const results = await Promise.all(Array.from({ length: 6 }, () => withdraw(p, '0.02')));
    const ids = results.filter((r) => r.status === 201).map((r) => r.body.id as string);
    expect(ids).toHaveLength(2);
    for (const id of ids) await admin(boss.admin, 'post', `/v1/admin/withdrawals/${id}/approve`, {}).expect(200);
    const before = chain.sent.length;
    await Promise.all([payouts.tick(), payouts.tick(), payouts.tick()]);
    chain.mineEmpty(12); await payouts.tick();
    expect(chain.sent.length - before).toBe(2);
    for (const id of ids) expect((await state(id)).status).toBe('completed');
  });
});

describe('reconciliation with the chain', () => {
  const issues = async () => (await app.get(ReconciliationService).run(null)).issues.map((i) => i.check);

  it('is clean after everything above', async () => { expect(await issues()).toEqual([]); });

  it('notices a credited deposit that is not on chain, and pauses withdrawals', async () => {
    const p = await player('ghost');
    const tx = await fund(p, 10n * milli);
    const receipt = chain.receipts.get(tx)!;
    chain.receipts.delete(tx);
    expect(await issues()).toEqual(['deposit_on_chain']);
    expect(await control()).toMatchObject({ withdrawals_paused: true });
    chain.receipts.set(tx, receipt);
    expect(await issues()).toEqual([]);
    expect(await control()).toMatchObject({ withdrawals_paused: true }); // only a person resumes
  });

  it('stops, and keeps the funds locked, when something else uses the hot wallet', async () => {
    const p = await player('stolen');
    await fund(p, 50n * milli);
    chain.ignoreSends = true;
    const id = await approved(p, '0.01');
    await payouts.tick();
    const hot = HOT.address.toLowerCase(), used = chain.nonces.get(hot)!;
    chain.nonces.set(hot, used + 2); // two transactions we know nothing about
    chain.mineEmpty(13);
    await payouts.tick();
    expect(await control()).toMatchObject({ withdrawals_paused: true, reason: expect.stringMatching(/did not send/) });
    expect((await state(id)).last_error).toMatch(/another transaction/);
    expect((await balance(p)).locked).toBe(10n * milli + FEE);
    expect(await issues()).toEqual(['unknown_wallet_use']);
    chain.nonces.set(hot, used);
  });
});

describe('real money stays off', () => {
  it('refuses to start and says what is missing, even when everything it can check is set', () => {
    expect(() => loadEnv({ ...baseEnv, PLATFORM_MODE: 'real' })).toThrow(/licence issuer and number[\s\S]*payment provider contract[\s\S]*demo bots/);
    const all = { ...baseEnv, PLATFORM_MODE: 'real', LICENCE_ISSUER: 'Issuer', LICENCE_NUMBER: '123', PAYMENT_PROVIDER_CONTRACT: 'Contract 1', LIVE_BOTS: 'false', GEO_COUNTRY_HEADER: 'cf-ipcountry', COOKIE_SECURE: 'true' };
    expect(() => loadEnv(all)).toThrow(/refuses to start[\s\S]*separate, reviewed release/);
  });
  it('accepts a signer only on this machine and only as a full pair', () => {
    expect(() => loadEnv({ ...baseEnv, SIGNER_URL: 'http://10.0.0.5:4100', SIGNER_SECRET: SECRET })).toThrow(/this machine/);
    expect(() => loadEnv({ ...baseEnv, SIGNER_URL: 'http://127.0.0.1:4100' })).toThrow(/together/);
  });
  it('shows the open points on the go-live page', async () => {
    const analyst = await staff('analyst', 'analyst');
    const r = (await analyst.admin.get('/v1/admin/compliance').expect(200)).body;
    expect(r.realMoney).toBe(false);
    expect(r.blockers.map((b: { code: string }) => b.code)).toEqual(expect.arrayContaining(['licence', 'provider', 'bots', 'location', 'gate_custody', 'release']));
  });
});
