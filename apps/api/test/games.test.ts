import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import {
  abyss, ember, storm, haul, poker, quick, QUICK_GAMES, quickOptions, temple, triple, ways, HAUL_BUY_PRICE, LADDER_GAMES,
  baccarat, blackjack, catwalk, crashPoint, keno, ladder, market, towersLayout, wheel, yarn, dice, minesLayout, minesMultiplier, roulette, verifyChainLink, type BlackjackAction,
} from '@nocta/fair';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decrypt } from '../src/auth/crypto.js';
import { createApp } from '../src/bootstrap.js';
import { loadEnv } from '../src/config/env.js';
import { CRASH_BETTING_MS, CrashService } from '../src/games/crash.service.js';
import { ChainSimulatorService } from '../src/wallet/chain-simulator.service.js';
import { TEST_DATABASE_URL } from './db-url.js';

const KEY = 'ef'.repeat(32);
const env = loadEnv({
  PLATFORM_MODE: 'sandbox', COMPETE_TICK_MS: '0', DATABASE_URL: TEST_DATABASE_URL, CRASH_TICK_MS: '0', BONUS_SWEEP_MS: '0',
  REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379', RATE_LIMIT_PER_MINUTE: '100000', APP_ENCRYPTION_KEY: KEY, SIM_BLOCK_MS: '0',
});
const db = new pg.Pool({ connectionString: env.DATABASE_URL });
let app: INestApplication;
let chain: ChainSimulatorService;
let crash: CrashService;
const run = Date.now().toString(36);
const PASSWORD = 'correct horse battery';
let n = 0;
const key = () => `g-${run}-${n++}`;
type Agent = ReturnType<typeof request.agent>;

async function user(name: string, funds = '100') {
  const email = `g-${name}.${run}@example.test`;
  await request(app.getHttpServer()).post('/v1/auth/register').set('x-nocta-csrf', '1')
    .send({ email, password: PASSWORD, dateOfBirth: '1990-01-01', countryCode: 'CA', acceptTerms: true }).expect(201);
  await db.query('UPDATE app_user SET email_verified_at = now() WHERE email = $1', [email]);
  const agent = request.agent(app.getHttpServer());
  await agent.post('/v1/auth/login').set('x-nocta-csrf', '1').send({ email, password: PASSWORD }).expect(200);
  const id = (await db.query<{ id: string }>('SELECT id FROM app_user WHERE email = $1', [email])).rows[0]!.id;
  await agent.get('/v1/games/seeds').expect(200); // creates the first seed pair
  if (funds !== '0') {
    await post(agent, '/v1/wallet/sandbox-deposit', { currency: 'USDT', network: 'simulated', amount: funds }).expect(201);
    for (let i = 0; i < 3; i++) await chain.tick();
  }
  return { email, agent, id };
}
const post = (a: Agent, path: string, body: unknown, k: string | null = key()) => {
  const r = a.post(path).set('x-nocta-csrf', '1');
  return (k ? r.set('idempotency-key', k) : r).send(body as object);
};
const put = (a: Agent, path: string, body: unknown) => a.put(path).set('x-nocta-csrf', '1').send(body as object);
async function usdt(a: Agent) {
  const w = (await a.get('/v1/wallet').expect(200)).body;
  return BigInt(w.currencies.find((x: { code: string }) => x.code === 'USDT').available);
}
async function serverSeed(userId: string) {
  const r = await db.query<{ server_seed_enc: Buffer; client_seed: string; nonce: number }>(
    'SELECT server_seed_enc, client_seed, nonce FROM seed_pair WHERE user_id = $1 AND revealed_at IS NULL', [userId]);
  return { serverSeed: decrypt(r.rows[0]!.server_seed_enc, KEY), clientSeed: r.rows[0]!.client_seed, nonce: r.rows[0]!.nonce };
}
const USDT = (x: string) => BigInt(Math.round(Number(x) * 1e6));

beforeAll(async () => {
  app = await createApp(env);
  app.useLogger(false);
  await app.init();
  chain = app.get(ChainSimulatorService);
  crash = app.get(CrashService);
});
afterAll(async () => { await app.close(); await db.end(); });

describe('games', () => {
  it('lists games and per-currency limits', async () => {
    const r = await request(app.getHttpServer()).get('/v1/games').expect(200);
    expect(r.body.games.map((g: { code: string }) => g.code)).toEqual(['storm', 'ember', 'abyss', 'market', 'yarn', 'catwalk', 'temple', 'haul', 'ways', 'triple', 'dice', 'crash', 'mines', 'plinko', 'limbo', 'blackjack', 'roulette', 'coinflip', 'baccarat', 'keno', 'wheel', 'hilo', 'towers', 'street', 'race', 'crates', 'balloon', 'alley', 'rps', 'cups', 'gems', 'scratch', 'bigsix', 'poker', 'sicbo', 'versus']);
    expect(r.body.limits.find((l: { currency: string }) => l.currency === 'USDT')).toMatchObject({ minBet: '100000', maxBet: '1000000000' });
  });

  it('settles dice on the server, posts to the ledger, and verifies after the seed is revealed', async () => {
    const u = await user('dice');
    const before = await usdt(u.agent);
    const bets = [];
    for (let i = 0; i < 5; i++) bets.push((await post(u.agent, '/v1/games/dice/bet', { currency: 'USDT', amount: '1', target: 50, direction: 'under' }).expect(201)).body);
    const after = await usdt(u.agent);
    const net = bets.reduce((s, b) => s + BigInt(b.payout) - BigInt(b.stake), 0n);
    expect(after).toBe(before + net);
    expect(bets.map((b) => b.nonce)).toEqual([0, 1, 2, 3, 4]);
    expect(BigInt(bets.at(-1).balance)).toBe(after);

    const rot = (await post(u.agent, '/v1/games/seeds/rotate', { clientSeed: 'my-own-seed' }, null).expect(200)).body;
    expect(rot.revealed.nonce).toBe(5);
    expect(rot.active.clientSeed).toBe('my-own-seed');
    for (const b of bets) {
      const r = dice({ serverSeed: rot.revealed.serverSeed, clientSeed: rot.revealed.clientSeed, nonce: b.nonce }, { target: 50, direction: 'under' }, 0.01);
      expect(b.outcome.roll).toBe(r.roll);
      expect(BigInt(b.payout)).toBe(r.win ? USDT('1') * BigInt(Math.round(r.multiplier * 100)) / 100n : 0n);
    }
    const hist = (await u.agent.get('/v1/games/history?game=dice').expect(200)).body;
    expect(hist).toHaveLength(5);
    expect(hist[0].serverSeed).toBe(rot.revealed.serverSeed);
  });

  it('public live feed shows settled bets with masked player names', async () => {
    const u = await user('feed');
    await db.query("UPDATE app_user SET username = $1 WHERE id = $2", [`feeder${run}`.slice(0, 20), u.id]);
    const b = (await post(u.agent, '/v1/games/dice/bet', { currency: 'USDT', amount: '1', target: 98, direction: 'under' }).expect(201)).body;
    const feed = (await request(app.getHttpServer()).get('/v1/games/feed').expect(200)).body;
    const row = feed.find((x: { id: string }) => x.id === b.roundId || x.id === b.id);
    expect(row).toMatchObject({ game: 'dice', gameName: 'Dice', player: 'fe•••', currency: 'tUSDT', stake: b.stake, payout: b.payout });
    expect(JSON.stringify(feed)).not.toContain(u.email);
    expect(JSON.stringify(feed)).not.toContain(`feeder${run}`);
    const big = (await request(app.getHttpServer()).get('/v1/games/feed?kind=big').expect(200)).body;
    expect(big.every((x: { multiplier: number }) => x.multiplier >= 2)).toBe(true);
  });

  it('validates stakes, targets and the max payout', async () => {
    const u = await user('limits');
    const bet = (b: object) => post(u.agent, '/v1/games/limbo/bet', { currency: 'USDT', target: 2, ...b });
    expect((await bet({ amount: '0.01' }).expect(400)).body.message).toMatch(/Minimum bet/);
    expect((await bet({ amount: '1001' }).expect(400)).body.message).toMatch(/Maximum bet/);
    await bet({ amount: '1.0000001' }).expect(400);
    await bet({ amount: 'abc' }).expect(400);
    await bet({ amount: '1', target: 0.5 }).expect(400);
    expect((await bet({ amount: '100', target: 500 }).expect(400)).body.message).toMatch(/most one bet can win/);
    expect((await post(u.agent, '/v1/games/dice/bet', { currency: 'USDT', amount: '1', target: 99, direction: 'under' }).expect(400)).body.issues[0].path).toBe('target');
    expect((await bet({ amount: '500' }).expect(400)).body.message).toBe('Insufficient balance');
    expect(await usdt(u.agent)).toBe(USDT('100'));
    await request(app.getHttpServer()).post('/v1/games/dice/bet').set('x-nocta-csrf', '1').set('idempotency-key', key())
      .send({ currency: 'USDT', amount: '1', target: 50, direction: 'under' }).expect(401);
    await post(u.agent, '/v1/games/coinflip/bet', { currency: 'USDT', amount: '1', side: 'heads' }, null).expect(400);
  });

  it('replays an idempotent bet instead of placing it twice', async () => {
    const u = await user('idem');
    const k = key();
    const body = { currency: 'USDT', amount: '2', side: 'tails' };
    const a = (await post(u.agent, '/v1/games/coinflip/bet', body, k).expect(201)).body;
    const b = (await post(u.agent, '/v1/games/coinflip/bet', body, k).expect(201)).body;
    expect(b.id).toBe(a.id);
    expect((await db.query('SELECT count(*)::int AS c FROM game_round WHERE user_id = $1', [u.id])).rows[0].c).toBe(1);
    await post(u.agent, '/v1/games/coinflip/bet', { ...body, side: 'heads' }, k).expect(422);
  });

  it('20 concurrent bets keep nonces unique and the balance exact', async () => {
    const u = await user('race', '1');
    const res = await Promise.all(Array.from({ length: 20 }, () => post(u.agent, '/v1/games/dice/bet', { currency: 'USDT', amount: '0.2', target: 90, direction: 'over' })));
    const ok = res.filter((r) => r.status === 201).map((r) => r.body);
    expect(res.every((r) => r.status === 201 || r.body.message === 'Insufficient balance')).toBe(true);
    expect(new Set(ok.map((b) => b.nonce)).size).toBe(ok.length);
    expect(ok.map((b) => b.nonce).sort((x, y) => x - y)).toEqual(ok.map((_, i) => i));
    const net = ok.reduce((s, b) => s + BigInt(b.payout) - BigInt(b.stake), 0n);
    const bal = await usdt(u.agent);
    expect(bal).toBe(USDT('1') + net);
    expect(bal >= 0n).toBe(true);
  });

  it('roulette settles several chips at once', async () => {
    const u = await user('roulette');
    const seed = await serverSeed(u.id);
    const bets = [{ type: 'red', amount: '1' }, { type: 'straight', value: 17, amount: '0.5' }, { type: 'dozen', value: 2, amount: '1' }];
    const r = (await post(u.agent, '/v1/games/roulette/bet', { currency: 'USDT', bets }).expect(201)).body;
    expect(r.stake).toBe(String(USDT('2.5')));
    const expected = roulette(seed, bets.map((b) => ({ type: b.type as 'red', value: b.value })));
    expect(r.outcome.pocket).toBe(expected.pocket);
    const pay = bets.reduce((s, b, i) => s + USDT(b.amount) * BigInt(expected.payouts[i]!), 0n);
    expect(BigInt(r.payout)).toBe(pay);
    await post(u.agent, '/v1/games/roulette/bet', { currency: 'USDT', bets: [{ type: 'dozen', amount: '1' }] }).expect(400);
  });

  it('baccarat matches the published rules', async () => {
    const u = await user('bacc');
    const seed = await serverSeed(u.id);
    const r = (await post(u.agent, '/v1/games/baccarat/bet', { currency: 'USDT', amount: '1', side: 'banker' }).expect(201)).body;
    const e = baccarat(seed, 'banker');
    expect(r.outcome.winner).toBe(e.winner);
    expect(BigInt(r.payout)).toBe(USDT('1') * BigInt(Math.round(e.payoutFactor * 100)) / 100n);
  });
});

describe('mines', () => {
  it('reveals, cashes out at the published multiplier, and blocks seed rotation while open', async () => {
    const u = await user('mines');
    const seed = await serverSeed(u.id);
    const layout = minesLayout(seed, 3);
    const safe = Array.from({ length: 25 }, (_, i) => i).filter((i) => !layout.includes(i));
    const start = (await post(u.agent, '/v1/games/mines/start', { currency: 'USDT', amount: '2', mines: 3 }).expect(201)).body;
    expect(start.layout).toBeUndefined();
    expect(BigInt(start.balance)).toBe(USDT('98'));
    await post(u.agent, '/v1/games/mines/start', { currency: 'USDT', amount: '2', mines: 3 }).expect(409);
    await post(u.agent, '/v1/games/seeds/rotate', { clientSeed: 'x' }, null).expect(409);
    await post(u.agent, `/v1/games/mines/${start.id}/cashout`, {}, null).expect(400);
    const r1 = (await post(u.agent, `/v1/games/mines/${start.id}/reveal`, { tile: safe[0] }, null).expect(200)).body;
    expect(r1.status).toBe('active');
    expect(r1.layout).toBeUndefined();
    await post(u.agent, `/v1/games/mines/${start.id}/reveal`, { tile: safe[0] }, null).expect(400);
    await post(u.agent, `/v1/games/mines/${start.id}/reveal`, { tile: safe[1] }, null).expect(200);
    const resumed = (await u.agent.get('/v1/games/mines/active').expect(200)).body.round;
    expect(resumed.revealed).toEqual([safe[0], safe[1]]);
    const out = (await post(u.agent, `/v1/games/mines/${start.id}/cashout`, {}, null).expect(200)).body;
    const m = minesMultiplier(3, 2, 0.01);
    expect(out.status).toBe('settled');
    expect(BigInt(out.payout)).toBe(USDT('2') * BigInt(Math.round(m * 100)) / 100n);
    expect(out.layout).toEqual(layout);
    await post(u.agent, `/v1/games/mines/${start.id}/cashout`, {}, null).expect(409);
    expect(await usdt(u.agent)).toBe(USDT('98') + BigInt(out.payout));
  });

  it('hitting a mine loses the stake; another player cannot touch the round', async () => {
    const u = await user('mines2');
    const other = await user('mines3', '0');
    const seed = await serverSeed(u.id);
    const layout = minesLayout(seed, 5);
    const start = (await post(u.agent, '/v1/games/mines/start', { currency: 'USDT', amount: '1', mines: 5 }).expect(201)).body;
    await post(other.agent, `/v1/games/mines/${start.id}/reveal`, { tile: layout[0] }, null).expect(404);
    const lost = (await post(u.agent, `/v1/games/mines/${start.id}/reveal`, { tile: layout[0] }, null).expect(200)).body;
    expect(lost.status).toBe('settled');
    expect(lost.payout).toBe('0');
    expect(lost.outcome.hit).toBe(layout[0]);
    expect(await usdt(u.agent)).toBe(USDT('99'));
  });
});

describe('blackjack', () => {
  it('plays hands to the end, matching the replay, and charges doubles, splits and insurance', async () => {
    const u = await user('bj', '5000');
    const seen = { double: 0, split: 0, insure: 0 };
    for (let hand = 0; hand < 120 && !(hand >= 12 && seen.double && seen.split && seen.insure); hand++) {
      const seed = await serverSeed(u.id);
      const before = await usdt(u.agent);
      let s = (await post(u.agent, '/v1/games/blackjack/start', { currency: 'USDT', amount: '5' }).expect(201)).body;
      const actions: BlackjackAction[] = [];
      while (s.status === 'active') {
        expect(s.dealer).toHaveLength(1);
        const has = (a: BlackjackAction) => (s.allowed as string[]).includes(a);
        const a: BlackjackAction = has('insure') ? 'insure' : has('split') ? 'split' : has('double') && hand % 2 === 0 ? 'double' : s.hands[s.turn].total < 17 ? 'hit' : 'stand';
        if (a in seen) seen[a as keyof typeof seen]++;
        actions.push(a);
        s = (await post(u.agent, `/v1/games/blackjack/${s.id}/action`, { action: a, step: s.step }, null).expect(200)).body;
      }
      const e = blackjack(seed, actions);
      expect(s.result).toBe(e.result);
      expect(s.hands).toEqual(e.hands);
      expect(s.dealer).toEqual(e.dealer);
      const insurance = e.insured ? USDT('2.5') : 0n;
      const stake = USDT('5') * BigInt(e.staked) + insurance;
      expect(s.stake).toBe(String(stake));
      expect(BigInt(s.payout)).toBe(USDT('5') * BigInt(e.returned * 10) / 10n + insurance * BigInt(e.insuranceReturn));
      expect(await usdt(u.agent)).toBe(before - stake + BigInt(s.payout));
      await post(u.agent, `/v1/games/blackjack/${s.id}/action`, { action: 'hit' }, null).expect(409);
    }
    expect(seen.double && seen.split && seen.insure).toBeTruthy();
  });

  it('refuses a repeated click and a split the balance cannot cover', async () => {
    const u = await user('bjstep', '500');
    let s = { status: 'settled' } as { status: string; id: string; step: number; allowed: string[] };
    while (s.status !== 'active' || !s.allowed.includes('hit')) {
      if (s.status === 'active') await post(u.agent, `/v1/games/blackjack/${s.id}/action`, { action: 'decline' }, null).expect(200);
      if ((await u.agent.get('/v1/games/blackjack/active')).body.round) s = (await u.agent.get('/v1/games/blackjack/active')).body.round;
      else s = (await post(u.agent, '/v1/games/blackjack/start', { currency: 'USDT', amount: '1' }).expect(201)).body;
    }
    await post(u.agent, `/v1/games/blackjack/${s.id}/action`, { action: 'stand', step: s.step + 1 }, null).expect(409);
    const all = await post(u.agent, `/v1/games/blackjack/${s.id}/action`, { action: 'stand', step: s.step }, null).expect(200);
    expect(all.body.status).toBe('settled');
    // Moves the seed counter to a hand that starts with a pair, so the split can be tried with an empty balance.
    const poor = await user('bjpoor', '5');
    const seed = await serverSeed(poor.id);
    let nonce = seed.nonce;
    while (!blackjack({ ...seed, nonce }, []).allowed.includes('split')) nonce++;
    await db.query('UPDATE seed_pair SET nonce = $2 WHERE user_id = $1 AND revealed_at IS NULL', [poor.id, nonce]);
    const r = (await post(poor.agent, '/v1/games/blackjack/start', { currency: 'USDT', amount: '5' }).expect(201)).body;
    expect(r.allowed).toContain('split');
    const refused = await post(poor.agent, `/v1/games/blackjack/${r.id}/action`, { action: 'split' }, null);
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(refused.status).toBeLessThan(500);
    const kept = (await poor.agent.get('/v1/games/blackjack/active')).body.round;
    expect(kept).toMatchObject({ stake: String(USDT('5')), step: 0 });
    expect(kept.hands).toHaveLength(1);
  });
});

describe('responsible gambling', () => {
  it('a loss limit blocks bets that could go over it; raising it waits 24 hours', async () => {
    const u = await user('rgloss');
    const set = (await put(u.agent, '/v1/rg/limits', { kind: 'loss', period: 'day', currency: 'USDT', amount: '3' }).expect(200)).body;
    expect(set.applied).toBe('now');
    await post(u.agent, '/v1/games/coinflip/bet', { currency: 'USDT', amount: '2', side: 'heads' }).expect(201);
    const lost = (await db.query<{ s: string }>('SELECT sum(stake - payout)::text AS s FROM game_round WHERE user_id = $1', [u.id])).rows[0]!.s;
    const blocked = await post(u.agent, '/v1/games/coinflip/bet', { currency: 'USDT', amount: '2', side: 'heads' });
    if (BigInt(lost) + USDT('2') > USDT('3')) {
      expect(blocked.status).toBe(403);
      expect(blocked.body.code).toBe('rg_limit');
    }
    const raise = (await put(u.agent, '/v1/rg/limits', { kind: 'loss', period: 'day', currency: 'USDT', amount: '1000' }).expect(200)).body;
    expect(raise.applied).toBe('scheduled');
    expect(new Date(raise.effectiveAt).getTime() - Date.now()).toBeGreaterThan(23 * 3600_000);
    const st = (await u.agent.get('/v1/rg').expect(200)).body;
    expect(st.limits).toHaveLength(1);
    expect(st.limits[0].amount).toBe(String(USDT('3')));
    expect(st.pending).toHaveLength(1);
    // Lowering again applies at once and cancels the scheduled raise.
    await put(u.agent, '/v1/rg/limits', { kind: 'loss', period: 'day', currency: 'USDT', amount: '0.5' }).expect(200);
    const st2 = (await u.agent.get('/v1/rg').expect(200)).body;
    expect(st2.pending).toHaveLength(0);
    // 10 is over the limit whatever the earlier flips paid (at best they netted +3.92).
    expect((await post(u.agent, '/v1/games/coinflip/bet', { currency: 'USDT', amount: '10', side: 'heads' }).expect(403)).body.code).toBe('rg_limit');
  });

  it('a wager limit counts every stake and a deposit limit stops the faucet', async () => {
    const u = await user('rgwager');
    await put(u.agent, '/v1/rg/limits', { kind: 'wager', period: 'week', currency: 'USDT', amount: '2' }).expect(200);
    await post(u.agent, '/v1/games/dice/bet', { currency: 'USDT', amount: '1.5', target: 50, direction: 'over' }).expect(201);
    await post(u.agent, '/v1/games/dice/bet', { currency: 'USDT', amount: '1', target: 50, direction: 'over' }).expect(403);
    await post(u.agent, '/v1/games/dice/bet', { currency: 'USDT', amount: '0.5', target: 50, direction: 'over' }).expect(201);
    await put(u.agent, '/v1/rg/limits', { kind: 'deposit', period: 'day', currency: 'USDT', amount: '150' }).expect(200);
    const dep = await post(u.agent, '/v1/wallet/sandbox-deposit', { currency: 'USDT', network: 'simulated', amount: '60' });
    expect(dep.status).toBe(403);
    expect(dep.body.code).toBe('rg_limit');
    await post(u.agent, '/v1/wallet/sandbox-deposit', { currency: 'USDT', network: 'simulated', amount: '50' }).expect(201);
  });

  it('self-exclusion needs the password, blocks play and deposits, and cannot be lifted', async () => {
    const u = await user('rgex');
    await post(u.agent, '/v1/rg/break', { kind: 'self_exclusion', duration: '6m', password: 'wrong password!' }, null).expect(400);
    await post(u.agent, '/v1/rg/break', { kind: 'self_exclusion', duration: '24h', password: PASSWORD }, null).expect(400);
    const b = (await post(u.agent, '/v1/rg/break', { kind: 'self_exclusion', duration: '6m', password: PASSWORD }, null).expect(201)).body;
    expect(new Date(b.endsAt).getTime()).toBeGreaterThan(Date.now() + 150 * 86400_000);
    expect((await post(u.agent, '/v1/games/limbo/bet', { currency: 'USDT', amount: '1', target: 2 }).expect(403)).body.code).toBe('rg_excluded');
    expect((await post(u.agent, '/v1/wallet/sandbox-deposit', { currency: 'USDT', network: 'simulated', amount: '5' }).expect(403)).body.code).toBe('rg_excluded');
    await expect(db.query('DELETE FROM rg_exclusion WHERE user_id = $1', [u.id])).rejects.toThrow();
    expect((await u.agent.get('/v1/rg').expect(200)).body.exclusion.kind).toBe('self_exclusion');
    const mail = await db.query("SELECT 1 FROM email_outbox WHERE user_id = $1 AND template = 'self_exclusion'", [u.id]);
    expect(mail.rowCount).toBe(1);
  });

  it('a session time limit stops play once the session is older than the limit', async () => {
    const u = await user('rgsession');
    await put(u.agent, '/v1/rg/limits', { kind: 'session_minutes', period: 'session', minutes: 30 }).expect(200);
    await post(u.agent, '/v1/games/coinflip/bet', { currency: 'USDT', amount: '1', side: 'heads' }).expect(201);
    await db.query(`UPDATE session SET created_at = now() - interval '31 minutes' WHERE user_id = $1`, [u.id]);
    expect((await post(u.agent, '/v1/games/coinflip/bet', { currency: 'USDT', amount: '1', side: 'heads' }).expect(403)).body.code).toBe('rg_session');
    await put(u.agent, '/v1/rg/reality-check', { minutes: 30 }).expect(200);
    await put(u.agent, '/v1/rg/reality-check', { minutes: 7 }).expect(400);
    const s = (await u.agent.get('/v1/rg/session').expect(200)).body;
    expect(s.totals[0].rounds).toBe(1);
  });
});

describe('crash', () => {
  it('runs a round from the committed chain and settles manual, auto and losing bets', async () => {
    let now = Date.now();
    crash.clock = () => now;
    const step = async (ms: number) => { now += ms; await crash.tick(); };
    await crash.tick(); // opens the first round
    let st = (await request(app.getHttpServer()).get('/v1/games/crash/state').expect(200)).body;
    expect(st.round.status).toBe('betting');
    expect(st.round.crashPoint).toBeNull();
    expect(st.round.seed).toBeNull();

    // Find the crash point from the database, so the test can choose cash-out times around it.
    const row = (await db.query<{ crash_point: string }>('SELECT crash_point::text FROM crash_round WHERE id = $1', [st.round.id])).rows[0]!;
    let cp = Number(row.crash_point);
    // Skip rounds that crash too early to test a cash-out.
    while (cp < 1.2) {
      await step(CRASH_BETTING_MS); await step(60_000); await step(5000);
      st = (await request(app.getHttpServer()).get('/v1/games/crash/state').expect(200)).body;
      cp = Number((await db.query<{ crash_point: string }>('SELECT crash_point::text FROM crash_round WHERE id = $1', [st.round.id])).rows[0]!.crash_point);
    }

    const a = await user('crashA');
    const b = await user('crashB');
    const c = await user('crashC');
    await post(a.agent, '/v1/games/crash/bet', { currency: 'USDT', amount: '10' }).expect(201);
    await post(b.agent, '/v1/games/crash/bet', { currency: 'USDT', amount: '10', autoCashout: 1.1 }).expect(201);
    await post(c.agent, '/v1/games/crash/bet', { currency: 'USDT', amount: '10' }).expect(201);
    await post(c.agent, '/v1/games/crash/bet', { currency: 'USDT', amount: '1' }).expect(409);
    await post(a.agent, '/v1/games/crash/cashout', {}, null).expect(409); // not started

    await step(CRASH_BETTING_MS);
    await post(a.agent, '/v1/games/crash/bet', { currency: 'USDT', amount: '1' }).expect(409); // betting closed
    const { crashTimeFor, crashMultiplierAt } = await import('@nocta/fair');
    const startedAt = now;
    // Advance to roughly 1.15x (below the crash point) and cash A out.
    now = startedAt + crashTimeFor(1.15);
    await crash.tick();
    const outA = (await post(a.agent, '/v1/games/crash/cashout', {}, null).expect(200)).body;
    expect(outA.multiplier).toBe(crashMultiplierAt(now - startedAt));
    expect(BigInt(outA.payout)).toBe(USDT('10') * BigInt(Math.round(outA.multiplier * 100)) / 100n);

    // B's auto cash-out at 1.1 was paid at exactly 1.1 by the tick.
    const bRow = (await db.query<{ payout: string; multiplier: string }>("SELECT payout::text, multiplier::text FROM game_round WHERE user_id = $1 AND game_code = 'crash'", [b.id])).rows[0]!;
    expect(Number(bRow.multiplier)).toBe(1.1);
    expect(BigInt(bRow.payout)).toBe(USDT('11'));

    // Crash, then C has lost and the seed is revealed and verifiable.
    now = startedAt + crashTimeFor(cp) + 10;
    await crash.tick();
    await post(c.agent, '/v1/games/crash/cashout', {}, null).expect(409);
    st = (await request(app.getHttpServer()).get('/v1/games/crash/state').expect(200)).body;
    expect(st.round.status).toBe('crashed');
    expect(st.round.crashPoint).toBe(cp);
    expect(verifyChainLink(st.round.seed, st.chain.commitment, 50)).not.toBeNull();
    expect(crashPoint(st.round.seed, st.chain.salt, 0.01)).toBe(cp);
    expect(await usdt(c.agent)).toBe(USDT('90'));
    expect(await usdt(b.agent)).toBe(USDT('101'));
    expect(st.history[0].crashPoint).toBe(cp);

    // The next round opens only after the pause.
    await step(1000);
    expect((await request(app.getHttpServer()).get('/v1/games/crash/state').expect(200)).body.round.id).toBe(st.round.id);
    await step(3000);
    expect((await request(app.getHttpServer()).get('/v1/games/crash/state').expect(200)).body.round.status).toBe('betting');
  });
});

describe('ledger integrity after all games', () => {
  it('every transaction sums to zero and cached balances match the entries', async () => {
    const bad = await db.query('SELECT transaction_id FROM ledger_entry GROUP BY transaction_id, currency_code HAVING sum(amount) <> 0');
    expect(bad.rowCount).toBe(0);
    const drift = await db.query(
      `SELECT b.account_id FROM account_balance b LEFT JOIN (SELECT account_id, sum(amount) s FROM ledger_entry GROUP BY account_id) e ON e.account_id = b.account_id
        WHERE b.balance <> coalesce(e.s, 0)`);
    expect(drift.rowCount).toBe(0);
    const rounds = await db.query(
      `SELECT r.id FROM game_round r WHERE r.status = 'settled' AND r.payout > 0 AND NOT EXISTS (
         SELECT 1 FROM ledger_transaction t WHERE t.reference_id = r.id AND t.kind = 'payout')`);
    expect(rounds.rowCount).toBe(0);
  });
});

describe('slots, keno, wheel and the climbing games', () => {
  it('settles slots on the server, charges the bonus price as the stake, and verifies after the reveal', async () => {
    const u = await user('slots', '1000');
    const before = await usdt(u.agent);
    const bets: { game: 'market' | 'yarn' | 'catwalk'; buy: boolean; r: { stake: string; payout: string; nonce: number; outcome: { total: number } } }[] = [];
    for (const [game, buy] of [['market', false], ['yarn', false], ['catwalk', false], ['market', true], ['yarn', true]] as const) {
      const body = game === 'catwalk' ? { currency: 'USDT', amount: '0.5' } : { currency: 'USDT', amount: '0.5', buy };
      bets.push({ game, buy, r: (await post(u.agent, `/v1/games/${game}/bet`, body).expect(201)).body });
    }
    expect(bets.map((b) => b.r.stake)).toEqual(['0.5', '0.5', '0.5', '50', '35'].map((x) => USDT(x).toString()));
    expect(await usdt(u.agent)).toBe(before + bets.reduce((s, b) => s + BigInt(b.r.payout) - BigInt(b.r.stake), 0n));
    const rot = (await post(u.agent, '/v1/games/seeds/rotate', { clientSeed: 'slots-next' }, null).expect(200)).body.revealed;
    const play = { market, yarn, catwalk };
    for (const b of bets) {
      const again = play[b.game]({ serverSeed: rot.serverSeed, clientSeed: rot.clientSeed, nonce: b.r.nonce }, b.buy);
      expect(b.r.outcome).toMatchObject(JSON.parse(JSON.stringify(again)));
      expect(BigInt(b.r.payout)).toBe((USDT('0.5') * BigInt(again.total)) / 100n);
      const v = (await request(app.getHttpServer()).post('/v1/fair/verify').set('x-nocta-csrf', '1').send({ game: b.game, buy: b.buy, serverSeed: rot.serverSeed, clientSeed: rot.clientSeed, nonce: b.r.nonce }).expect(200)).body;
      expect(v.total).toBe(again.total);
    }
  });

  it('refuses slot stakes whose top prize or price is above the limits', async () => {
    const u = await user('slotlimits', '100');
    // 5,000x of 21 USDT is above the slot ceiling of 100,000 USDT.
    expect((await post(u.agent, '/v1/games/market/bet', { currency: 'USDT', amount: '21' }).expect(400)).body.message).toContain('100000');
    expect((await post(u.agent, '/v1/games/market/bet', { currency: 'USDT', amount: '11', buy: true }).expect(400)).body.message).toContain('cost');
    await post(u.agent, '/v1/games/yarn/bet', { currency: 'USDT', amount: '2', buy: true }).expect(400); // 140 USDT, more than the balance
    expect(await usdt(u.agent)).toBe(USDT('100'));
  });

  it('settles keno and wheel, and rejects bad picks', async () => {
    const u = await user('keno');
    const k = (await post(u.agent, '/v1/games/keno/bet', { currency: 'USDT', amount: '1', picks: [1, 2, 3, 4, 5], risk: 'medium' }).expect(201)).body;
    const w = (await post(u.agent, '/v1/games/wheel/bet', { currency: 'USDT', amount: '1', segments: 20, risk: 'low' }).expect(201)).body;
    const s = await serverSeed(u.id);
    const kr = keno({ ...s, nonce: k.nonce }, [1, 2, 3, 4, 5], 'medium', 0.01);
    expect(k.outcome).toMatchObject({ drawn: kr.drawn, hits: kr.hits });
    expect(k.multiplier).toBeCloseTo(kr.multiplier, 6);
    const wr = wheel({ ...s, nonce: w.nonce }, 20, 'low', 0.01);
    expect(w).toMatchObject({ multiplier: wr.multiplier, outcome: { segment: wr.segment } });
    await post(u.agent, '/v1/games/keno/bet', { currency: 'USDT', amount: '1', picks: [1, 1], risk: 'low' }).expect(400);
    await post(u.agent, '/v1/games/keno/bet', { currency: 'USDT', amount: '1', picks: [41], risk: 'low' }).expect(400);
    await post(u.agent, '/v1/games/wheel/bet', { currency: 'USDT', amount: '1', segments: 11, risk: 'low' }).expect(400);
  });

  it('climbs towers, hides rows ahead, refuses a repeated move, and pays on cash out', async () => {
    const u = await user('towers');
    const start = (await post(u.agent, '/v1/games/ladder/towers/start', { currency: 'USDT', amount: '1', level: 'easy' }).expect(201)).body;
    const layout = towersLayout({ ...(await serverSeed(u.id)), nonce: start.nonce }, 'easy');
    const safe = (row: number) => String([0, 1, 2, 3].find((t) => !layout[row]!.includes(t)));
    const url = `/v1/games/ladder/towers/${start.id}`;
    await post(u.agent, `${url}/cashout`, {}, null).expect(400);
    await post(u.agent, '/v1/games/seeds/rotate', { clientSeed: 'peek' }, null).expect(409);
    const one = (await post(u.agent, `${url}/step`, { action: safe(0), step: 0 }, null).expect(200)).body;
    expect(one).toMatchObject({ status: 'active', steps: 1, multiplier: 1.32, view: { traps: [layout[0]] } });
    expect(one.view.layout).toBeUndefined();
    await post(u.agent, `${url}/step`, { action: safe(1), step: 0 }, null).expect(409);
    await post(u.agent, `${url}/step`, { action: 'go', step: 1 }, null).expect(400);
    expect((await u.agent.get('/v1/games/ladder/towers/active').expect(200)).body.round).toMatchObject({ id: start.id, steps: 1 });
    const before = await usdt(u.agent);
    const out = (await post(u.agent, `${url}/cashout`, {}, null).expect(200)).body;
    expect(out).toMatchObject({ status: 'settled', multiplier: 1.32, payout: USDT('1.32').toString(), view: { layout } });
    expect(await usdt(u.agent)).toBe(before + USDT('1.32'));
    await post(u.agent, `${url}/step`, { action: safe(1), step: 1 }, null).expect(409);
  });

  it('plays hilo and street cat to a loss, and the history can be replayed', async () => {
    const u = await user('climb');
    for (const game of ['hilo', 'street'] as const) {
      let r = (await post(u.agent, `/v1/games/ladder/${game}/start`, { currency: 'USDT', amount: '1', level: 'expert' }).expect(201)).body;
      for (let i = 0; r.status === 'active' && i < 51; i++) {
        const action = game === 'street' ? 'go' : Object.keys(r.next).sort((a, b) => r.next[b] - r.next[a])[0]!; // the longest shot
        const res = await post(u.agent, `/v1/games/ladder/${game}/${r.id}/step`, { action, step: r.actions.length }, null);
        if (res.status === 400) { r = (await post(u.agent, `/v1/games/ladder/${game}/${r.id}/cashout`, {}, null).expect(200)).body; break; }
        r = res.body;
      }
      expect(r.status).toBe('settled');
      const row = (await u.agent.get(`/v1/games/history?game=${game}`).expect(200)).body[0];
      expect(row.actions).toEqual(r.actions);
      const again = ladder({ ...(await serverSeed(u.id)), nonce: row.nonce }, game, 'expert', row.actions, 0.01);
      expect(BigInt(row.payout)).toBe((USDT('1') * BigInt(Math.round(again.multiplier * 100))) / 100n);
    }
    await post(u.agent, '/v1/games/ladder/mines/start', { currency: 'USDT', amount: '1' }).expect(400);
  });
});

describe('the second batch: slots, one-tap games, climbs and video poker', () => {
  it('settles the newer slots and verifies them after the reveal', async () => {
    const u = await user('slots2', '2000');
    const before = await usdt(u.agent);
    const plays = { triple: (i: Parameters<typeof triple>[0]) => triple(i), haul, ways, temple, storm, ember, abyss };
    const bets: { game: keyof typeof plays; buy: boolean; r: { stake: string; payout: string; nonce: number; outcome: object } }[] = [];
    for (const [game, buy] of [['triple', true], ['haul', false], ['haul', true], ['ways', false], ['ways', true], ['temple', false], ['temple', true], ['storm', false], ['storm', true], ['ember', false], ['ember', true], ['abyss', false], ['abyss', true]] as const) {
      bets.push({ game, buy, r: (await post(u.agent, `/v1/games/slot/${game}/bet`, { currency: 'USDT', amount: '1', buy }).expect(201)).body });
    }
    expect(bets[0]!.r.stake).toBe(USDT('1').toString()); // nothing to buy in Triple Paw
    expect(bets[2]!.r.stake).toBe(USDT(String(HAUL_BUY_PRICE)).toString());
    expect(await usdt(u.agent)).toBe(before + bets.reduce((s, b) => s + BigInt(b.r.payout) - BigInt(b.r.stake), 0n));
    const rot = (await post(u.agent, '/v1/games/seeds/rotate', { clientSeed: 'slots2-next' }, null).expect(200)).body.revealed;
    for (const b of bets) {
      const again = plays[b.game]({ serverSeed: rot.serverSeed, clientSeed: rot.clientSeed, nonce: b.r.nonce }, b.buy);
      expect(b.r.outcome).toMatchObject(JSON.parse(JSON.stringify(again)));
      expect(BigInt(b.r.payout)).toBe((USDT('1') * BigInt(again.total)) / 100n);
      const v = (await request(app.getHttpServer()).post('/v1/fair/verify').set('x-nocta-csrf', '1').send({ game: b.game, buy: b.buy, serverSeed: rot.serverSeed, clientSeed: rot.clientSeed, nonce: b.r.nonce }).expect(200)).body;
      expect(v.total).toBe(again.total);
    }
    await post(u.agent, '/v1/games/slot/market/bet', { currency: 'USDT', amount: '1' }).expect(400); // has its own route
  });

  it('settles every one-tap game and rejects options it does not have', async () => {
    const u = await user('quick', '1000');
    const s = await serverSeed(u.id);
    for (const game of QUICK_GAMES) {
      const pick = quickOptions(game).at(-1)!;
      const before = await usdt(u.agent);
      const r = (await post(u.agent, `/v1/games/quick/${game}/bet`, { currency: 'USDT', amount: '2', pick }).expect(201)).body;
      const again = quick({ ...s, nonce: r.nonce }, game, pick, 0.01);
      expect(r.outcome).toMatchObject(JSON.parse(JSON.stringify(again.outcome)));
      expect(BigInt(r.payout)).toBe((USDT('2') * BigInt(Math.round(again.multiplier * 100))) / 100n);
      expect(await usdt(u.agent)).toBe(before - USDT('2') + BigInt(r.payout));
      await post(u.agent, `/v1/games/quick/${game}/bet`, { currency: 'USDT', amount: '2', pick: 'nope' }).expect(400);
    }
    // 1,000x of 11 USDT is above the most one round can win.
    await post(u.agent, '/v1/games/quick/crates/bet', { currency: 'USDT', amount: '11', pick: 'moon' }).expect(400);
  });

  it('plays video poker: one draw, hidden replacements, and a replayable hand', async () => {
    const u = await user('poker');
    const start = (await post(u.agent, '/v1/games/poker/start', { currency: 'USDT', amount: '1' }).expect(201)).body;
    const input = { ...(await serverSeed(u.id)), nonce: start.nonce };
    expect(start).toMatchObject({ status: 'active', cards: poker(input).cards });
    await post(u.agent, '/v1/games/poker/start', { currency: 'USDT', amount: '1' }).expect(409);
    expect((await u.agent.get('/v1/games/poker/active').expect(200)).body.round).toMatchObject({ id: start.id, cards: start.cards });
    await post(u.agent, `/v1/games/poker/${start.id}/draw`, { hold: [0, 0] }, null).expect(400);
    await post(u.agent, `/v1/games/poker/${start.id}/draw`, { hold: [5] }, null).expect(400);
    const other = await user('poker2');
    await post(other.agent, `/v1/games/poker/${start.id}/draw`, { hold: [] }, null).expect(404);
    const before = await usdt(u.agent);
    const end = (await post(u.agent, `/v1/games/poker/${start.id}/draw`, { hold: [0, 2] }, null).expect(200)).body;
    const again = poker(input, [0, 2]);
    expect(end).toMatchObject({ status: 'settled', cards: again.cards, hold: [0, 2], hand: again.hand, multiplier: again.multiplier });
    expect(await usdt(u.agent)).toBe(before + USDT('1') * BigInt(again.multiplier));
    await post(u.agent, `/v1/games/poker/${start.id}/draw`, { hold: [] }, null).expect(409);
    expect((await u.agent.get('/v1/games/history?game=poker').expect(200)).body[0].actions).toEqual(['0', '2']);
    await post(u.agent, '/v1/games/poker/start', { currency: 'USDT', amount: '200' }).expect(400); // 800x would pass the ceiling
  });

  it('plays balloon, cups, paw paper scissors and snake alley to an end, and hides what is ahead', async () => {
    const u = await user('climb2');
    for (const game of LADDER_GAMES.slice(3)) {
      let r = (await post(u.agent, `/v1/games/ladder/${game}/start`, { currency: 'USDT', amount: '1', level: 'medium' }).expect(201)).body;
      expect(r.view.burst).toBeUndefined();
      expect(r.view.layout).toBeUndefined();
      await post(u.agent, `/v1/games/ladder/${game}/${r.id}/step`, { action: 'higher', step: 0 }, null).expect(400);
      for (let i = 0; r.status === 'active' && i < 50; i++) r = (await post(u.agent, `/v1/games/ladder/${game}/${r.id}/${r.steps >= 2 ? 'cashout' : 'step'}`, { action: Object.keys(r.next)[0], step: r.actions.length }, null).expect(200)).body;
      expect(r.status).toBe('settled');
      const row = (await u.agent.get(`/v1/games/history?game=${game}`).expect(200)).body[0];
      const again = ladder({ ...(await serverSeed(u.id)), nonce: row.nonce }, game, 'medium', row.actions, 0.01);
      expect(BigInt(row.payout)).toBe((USDT('1') * BigInt(Math.round(again.multiplier * 100))) / 100n);
    }
  });
});
