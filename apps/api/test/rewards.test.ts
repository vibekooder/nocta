import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { loadEnv } from '../src/config/env.js';
import { ChainSimulatorService } from '../src/wallet/chain-simulator.service.js';
import { TEST_DATABASE_URL } from './db-url.js';

const env = loadEnv({
  PLATFORM_MODE: 'sandbox', COMPETE_TICK_MS: '0', DATABASE_URL: TEST_DATABASE_URL, CRASH_TICK_MS: '0', BONUS_SWEEP_MS: '0',
  REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379', RATE_LIMIT_PER_MINUTE: '100000', APP_ENCRYPTION_KEY: 'ef'.repeat(32), SIM_BLOCK_MS: '0',
});
const db = new pg.Pool({ connectionString: env.DATABASE_URL });
let app: INestApplication;
let chain: ChainSimulatorService;
const run = Date.now().toString(36);
const PASSWORD = 'correct horse battery';
let n = 0;
const key = () => `r-${run}-${n++}`;
type Agent = ReturnType<typeof request.agent>;
const U = (x: number) => BigInt(Math.round(x * 1e6)); // tUSDT minor units

async function user(name: string, opts: { funds?: string; ref?: string; device?: string } = {}) {
  const email = `r-${name}.${run}@example.test`;
  const reg = request(app.getHttpServer()).post('/v1/auth/register').set('x-nocta-csrf', '1');
  if (opts.device) reg.set('Cookie', `nocta_device=${opts.device}`);
  await reg.send({ email, password: PASSWORD, dateOfBirth: '1990-01-01', countryCode: 'CA', acceptTerms: true, referralCode: opts.ref }).expect(201);
  await db.query('UPDATE app_user SET email_verified_at = now() WHERE email = $1', [email]);
  const agent = request.agent(app.getHttpServer());
  const login = agent.post('/v1/auth/login').set('x-nocta-csrf', '1');
  if (opts.device) login.set('Cookie', `nocta_device=${opts.device}`);
  await login.send({ email, password: PASSWORD }).expect(200);
  const id = (await db.query<{ id: string }>('SELECT id FROM app_user WHERE email = $1', [email])).rows[0]!.id;
  if ((opts.funds ?? '100') !== '0') {
    await post(agent, '/v1/wallet/sandbox-deposit', { currency: 'USDT', network: 'simulated', amount: opts.funds ?? '100' }).expect(201);
    for (let i = 0; i < 3; i++) await chain.tick();
  }
  return { agent, id };
}
const post = (a: Agent, path: string, body: unknown, k: string | null = key()) => {
  const r = a.post(path).set('x-nocta-csrf', '1');
  return (k ? r.set('idempotency-key', k) : r).send(body as object);
};
async function bal(a: Agent) {
  const w = (await a.get('/v1/wallet').expect(200)).body;
  const c = w.currencies.find((x: { code: string }) => x.code === 'USDT');
  return { available: BigInt(c.available), bonus: BigInt(c.bonus) };
}
const dice = (a: Agent, amount: string, target = 50, direction = 'over') => post(a, '/v1/games/dice/bet', { currency: 'USDT', amount, target, direction });

beforeAll(async () => {
  app = await createApp(env);
  app.useLogger(false);
  await app.init();
  chain = app.get(ChainSimulatorService);
});
afterAll(async () => { await app.close(); await db.end(); });

describe('VIP and reward claims', () => {
  it('lists the tiers and starts new players at Bronze', async () => {
    const tiers = (await request(app.getHttpServer()).get('/v1/vip/tiers').expect(200)).body;
    expect(tiers.map((t: { name: string }) => t.name)).toEqual(['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond']);
    const u = await user('bronze', { funds: '0' });
    const r = (await u.agent.get('/v1/rewards').expect(200)).body;
    expect(r.vip.tier.name).toBe('Bronze');
    expect(r.vip.wageredUsd).toBe(0);
  });

  it('rakeback returns the tier share of the house edge, once', async () => {
    const u = await user('rake');
    for (let i = 0; i < 5; i++) await post(u.agent, '/v1/games/coinflip/bet', { currency: 'USDT', amount: '10', side: 'heads' }).expect(201);
    const r = (await u.agent.get('/v1/rewards').expect(200)).body;
    const usdt = r.claimable.currencies.find((c: { currency: string }) => c.currency === 'USDT');
    // 50 wagered x 1% edge = 0.5; Bronze returns 5% of that.
    expect(BigInt(usdt.rakeback)).toBe(U(0.025));
    const before = await bal(u.agent);
    const claim = (await post(u.agent, '/v1/rewards/claim', { kind: 'rakeback', currency: 'USDT' }).expect(201)).body;
    expect(claim.amount).toBe(String(U(0.025)));
    expect((await bal(u.agent)).available).toBe(before.available + U(0.025));
    await post(u.agent, '/v1/rewards/claim', { kind: 'rakeback', currency: 'USDT' }).expect(409);
    const tx = await db.query("SELECT 1 FROM ledger_transaction WHERE kind = 'rakeback' AND created_by = $1", [u.id]);
    expect(tx.rowCount).toBe(1);
  });

  it('reaching Silver unlocks a one-time level-up reward and cashback on net losses', async () => {
    const u = await user('silver', { funds: '2000' });
    await dice(u.agent, '600', 2, 'over').expect(201);
    await dice(u.agent, '600', 2, 'over').expect(201);
    let r = (await u.agent.get('/v1/rewards').expect(200)).body;
    expect(r.vip.tier.name).toBe('Silver');
    expect(r.claimable.levelUps).toEqual([{ level: 1, name: 'Silver', currency: 'USDT', amount: String(U(5)) }]);
    await post(u.agent, '/v1/rewards/claim', { kind: 'level_up', level: 2 }).expect(400);
    await post(u.agent, '/v1/rewards/claim', { kind: 'level_up', level: 1 }).expect(201);
    await post(u.agent, '/v1/rewards/claim', { kind: 'level_up', level: 1 }).expect(400);

    for (let i = 0; i < 4; i++) await dice(u.agent, '5', 2, 'under').expect(201); // 2% win chance: almost surely losses
    const net = BigInt((await db.query<{ v: string }>("SELECT sum(stake - payout)::text AS v FROM game_round WHERE user_id = $1 AND status = 'settled'", [u.id])).rows[0]!.v);
    r = (await u.agent.get('/v1/rewards').expect(200)).body;
    const cb = BigInt(r.claimable.currencies.find((c: { currency: string }) => c.currency === 'USDT').cashback);
    if (net > 0n) {
      expect(cb).toBe((net * 500n) / 10000n);
      await post(u.agent, '/v1/rewards/claim', { kind: 'cashback', currency: 'USDT' }).expect(201);
      await post(u.agent, '/v1/rewards/claim', { kind: 'cashback', currency: 'USDT' }).expect(409);
    } else {
      expect(cb).toBe(0n);
    }
  });
});

describe('bonuses', () => {
  it('lists promotions with their terms', async () => {
    const p = (await request(app.getHttpServer()).get('/v1/promotions').expect(200)).body;
    expect(p.map((x: { code: string }) => x.code)).toEqual(['RAIKA10', 'WELCOME']);
    expect(p[0].terms).toMatch(/Wager 40 times/);
  });

  it('a no-deposit bonus is locked until weighted wagering is met, then released', async () => {
    const u = await user('nodep', { funds: '1000' });
    await post(u.agent, '/v1/bonuses/activate', { code: 'NOPE99' }).expect(404);
    const g = (await post(u.agent, '/v1/bonuses/activate', { code: 'raika10' }).expect(201)).body;
    expect(g.amount).toBe(String(U(10)));
    expect(g.wageringRequired).toBe(String(U(400)));
    expect(await bal(u.agent)).toEqual({ available: U(1000), bonus: U(10) });
    await post(u.agent, '/v1/bonuses/activate', { code: 'RAIKA10' }).expect(409);
    await post(u.agent, '/v1/bonuses/activate', { code: 'NOCTA10' }).expect(404); // retired code

    // Roulette counts 10%: a 100 stake adds 10 toward the requirement.
    await post(u.agent, '/v1/games/roulette/bet', { currency: 'USDT', bets: [{ type: 'red', amount: '100' }] }).expect(201);
    let list = (await u.agent.get('/v1/bonuses').expect(200)).body;
    expect(list[0].wagered).toBe(String(U(10)));
    await dice(u.agent, '380', 2, 'over').expect(201);
    list = (await u.agent.get('/v1/bonuses').expect(200)).body;
    expect(list[0].status).toBe('active');
    const before = await bal(u.agent);
    await dice(u.agent, '10', 2, 'over').expect(201);
    list = (await u.agent.get('/v1/bonuses').expect(200)).body;
    expect(list[0].status).toBe('completed');
    const after = await bal(u.agent);
    expect(after.bonus).toBe(0n);
    const last = (await db.query<{ stake: string; payout: string }>('SELECT stake::text, payout::text FROM game_round WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1', [u.id])).rows[0]!;
    expect(after.available).toBe(before.available - BigInt(last.stake) + BigInt(last.payout) + U(10));
  });

  it('a player who used the retired starter code cannot claim its replacement', async () => {
    const u = await user('family', { funds: '0' });
    await db.query("UPDATE promotion SET active = true WHERE code = 'NOCTA10'");
    try {
      await post(u.agent, '/v1/bonuses/activate', { code: 'NOCTA10' }).expect(201);
    } finally {
      await db.query("UPDATE promotion SET active = false WHERE code = 'NOCTA10'");
    }
    await post(u.agent, '/v1/bonuses/activate', { code: 'RAIKA10' }).expect(409);
  });

  it('the welcome match needs a recent deposit, caps at 100 USD, and can be forfeited', async () => {
    const none = await user('nomatch', { funds: '0' });
    await post(none.agent, '/v1/bonuses/activate', { code: 'WELCOME' }).expect(400);
    const u = await user('match', { funds: '150' });
    const g = (await post(u.agent, '/v1/bonuses/activate', { code: 'WELCOME' }).expect(201)).body;
    expect(g.amount).toBe(String(U(100)));
    expect(g.wageringRequired).toBe(String(U(2500)));
    await post(u.agent, `/v1/bonuses/${g.id}/forfeit`, {}, null).expect(200);
    await post(u.agent, `/v1/bonuses/${g.id}/forfeit`, {}, null).expect(409);
    expect(await bal(u.agent)).toEqual({ available: U(150), bonus: 0n });
  });

  it('one offer per device, expiry returns the bonus, and breaks block new bonuses', async () => {
    const device = `dev-${run}-shared-device-cookie`;
    const a = await user('deva', { funds: '0', device });
    const b = await user('devb', { funds: '0', device });
    await post(a.agent, '/v1/bonuses/activate', { code: 'RAIKA10' }).expect(201);
    expect((await post(b.agent, '/v1/bonuses/activate', { code: 'RAIKA10' }).expect(403)).body.message).toMatch(/device/);
    expect((await db.query("SELECT 1 FROM fraud_flag WHERE user_id = $1 AND kind = 'bonus_shared_device'", [b.id])).rowCount).toBe(1);

    await db.query("UPDATE bonus_grant SET expires_at = now() - interval '1 minute' WHERE user_id = $1", [a.id]);
    const list = (await a.agent.get('/v1/bonuses').expect(200)).body;
    expect(list[0].status).toBe('expired');
    expect((await bal(a.agent)).bonus).toBe(0n);

    const c = await user('devc', { funds: '0' });
    await post(c.agent, '/v1/rg/break', { kind: 'cooling_off', duration: '24h', password: PASSWORD }, null).expect(201);
    expect((await post(c.agent, '/v1/bonuses/activate', { code: 'RAIKA10' }).expect(403)).body.code).toBe('rg_excluded');
  });
});

describe('affiliates', () => {
  it('attributes sign-ups, pays commission on NGR once, and refuses self-referral', async () => {
    const device = `aff-${run}-affiliate-browser-cookie`;
    const aff = await user('aff', { funds: '0', device });
    await post(aff.agent, '/v1/affiliate', { code: 'BAD!' }, null).expect(400);
    const joined = (await post(aff.agent, '/v1/affiliate', { code: `p${run}`.slice(0, 20) }, null).expect(201)).body;
    const code = joined.affiliate.code;
    await post(aff.agent, '/v1/affiliate', {}, null).expect(409);
    await request(app.getHttpServer()).post(`/v1/ref/${code}/click`).set('x-nocta-csrf', '1').expect(200);

    const p = await user('player', { funds: '100', ref: code });
    const self = await user('selfref', { funds: '0', ref: code, device });
    expect((await db.query('SELECT 1 FROM referral_attribution WHERE user_id = $1', [p.id])).rowCount).toBe(1);
    expect((await db.query('SELECT 1 FROM referral_attribution WHERE user_id = $1', [self.id])).rowCount).toBe(0);
    expect((await db.query("SELECT 1 FROM fraud_flag WHERE user_id = $1 AND kind = 'self_referral_device'", [self.id])).rowCount).toBe(1);

    for (let i = 0; i < 6; i++) await dice(p.agent, '5', 2, 'under').expect(201);
    const ngr = BigInt((await db.query<{ v: string }>("SELECT sum(stake - payout)::text AS v FROM game_round WHERE user_id = $1", [p.id])).rows[0]!.v);
    const st = (await aff.agent.get('/v1/affiliate').expect(200)).body;
    expect(st.affiliate.clicks).toBe(1);
    expect(st.affiliate.referrals).toBe(1);
    const usdt = st.earnings.find((e: { currency: string }) => e.currency === 'USDT');
    expect(BigInt(usdt.ngr)).toBe(ngr);
    const due = ngr > 0n ? (ngr * 2500n) / 10000n : 0n;
    expect(BigInt(usdt.due)).toBe(due);
    if (due > 0n) {
      await post(aff.agent, '/v1/affiliate/claim', { currency: 'USDT' }).expect(201);
      expect((await bal(aff.agent)).available).toBe(due);
      await post(aff.agent, '/v1/affiliate/claim', { currency: 'USDT' }).expect(409);
    }
  });
});

describe('ledger integrity after rewards', () => {
  it('every transaction balances and cached balances match entries', async () => {
    expect((await db.query('SELECT transaction_id FROM ledger_entry GROUP BY transaction_id, currency_code HAVING sum(amount) <> 0')).rowCount).toBe(0);
    const drift = await db.query(
      `SELECT b.account_id FROM account_balance b LEFT JOIN (SELECT account_id, sum(amount) s FROM ledger_entry GROUP BY account_id) e ON e.account_id = b.account_id
        WHERE b.balance <> coalesce(e.s, 0)`);
    expect(drift.rowCount).toBe(0);
    const bonusOpen = await db.query(
      `SELECT g.user_id FROM bonus_grant g GROUP BY g.user_id, g.currency_code
        HAVING sum(CASE WHEN g.status = 'active' THEN g.amount ELSE 0 END) <> coalesce((SELECT b.balance FROM ledger_account a JOIN account_balance b ON b.account_id = a.id
          WHERE a.owner_user_id = g.user_id AND a.kind = 'user_bonus' AND a.currency_code = g.currency_code), 0)`);
    expect(bonusOpen.rowCount).toBe(0);
  });
});
