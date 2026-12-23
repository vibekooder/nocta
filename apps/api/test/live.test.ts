import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { HOUSE_CATS, type ChatMessage, type CrashEvent, type FeedRow, type LiveSnapshot } from '@nocta/contracts';
import { Secret, TOTP } from 'otpauth';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { loadEnv } from '../src/config/env.js';
import { CrashService } from '../src/games/crash.service.js';
import { botRound } from '../src/live/bots.js';
import { conversation, replyTo } from '../src/live/cats.js';
import { FeedService } from '../src/live/feed.service.js';
import { LiveService } from '../src/live/live.service.js';
import { RedisService } from '../src/redis/redis.service.js';
import { ChainSimulatorService } from '../src/wallet/chain-simulator.service.js';
import { TEST_DATABASE_URL } from './db-url.js';

const base = {
  PLATFORM_MODE: 'sandbox', COMPETE_TICK_MS: '0', DATABASE_URL: TEST_DATABASE_URL, CRASH_TICK_MS: '0', BONUS_SWEEP_MS: '0', LIVE_TICK_MS: '0', SIM_BLOCK_MS: '0',
  REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379', RATE_LIMIT_PER_MINUTE: '100000', APP_ENCRYPTION_KEY: 'ef'.repeat(32), // the same key as games.test.ts, which may have started the Crash chain
};
const db = new pg.Pool({ connectionString: TEST_DATABASE_URL });
let app: NestExpressApplication;
let live: LiveService;
let url: string;
const run = Date.now().toString(36);
const PASSWORD = 'correct horse battery';
type Agent = ReturnType<typeof request.agent>;
let n = 0;

async function user(name: string, opts: { username?: string | null; verified?: boolean } = {}) {
  const email = `lv-${name}.${run}@example.test`;
  await request(app.getHttpServer()).post('/v1/auth/register').set('x-nocta-csrf', '1')
    .send({ email, password: PASSWORD, dateOfBirth: '1990-01-01', countryCode: 'CA', acceptTerms: true }).expect(201);
  const username = opts.username === undefined ? `${name}_${run}`.slice(0, 20) : opts.username;
  await db.query('UPDATE app_user SET email_verified_at = CASE WHEN $2 THEN now() END, username = $3 WHERE email = $1', [email, opts.verified !== false, username]);
  const agent = request.agent(app.getHttpServer());
  await agent.post('/v1/auth/login').set('x-nocta-csrf', '1').send({ email, password: PASSWORD }).expect(200);
  const id = (await db.query<{ id: string }>('SELECT id FROM app_user WHERE email = $1', [email])).rows[0]!.id;
  return { email, agent, id, username };
}
const say = (a: Agent, body: string) => a.post('/v1/chat/messages').set('x-nocta-csrf', '1').send({ body });
/** Skips the per-player gap between messages. */
const calm = async (id: string) => { await app.get(RedisService).client.del(`chat:gap:${id}`); };

/** Reads the event stream and lets a test wait for one event. */
async function listen() {
  const ctl = new AbortController();
  const res = await fetch(`${url}/v1/live/stream`, { signal: ctl.signal });
  const events: { type: string; data: unknown }[] = [];
  void (async () => {
    let buf = '';
    const dec = new TextDecoder();
    try {
      for await (const chunk of res.body!) {
        buf += dec.decode(chunk as Uint8Array, { stream: true });
        let i: number;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const [, type, data] = /^event: (.+)\ndata: (.+)$/s.exec(buf.slice(0, i))!;
          events.push({ type: type!, data: JSON.parse(data!) });
          buf = buf.slice(i + 2);
        }
      }
    } catch { /* aborted */ }
  })();
  const waitFor = async <T,>(type: string, ok: (d: T) => boolean = () => true): Promise<T> => {
    for (let i = 0; i < 100; i++) {
      const hit = events.find((e) => e.type === type && ok(e.data as T));
      if (hit) return hit.data as T;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error(`No ${type} event arrived`);
  };
  return { res, events, waitFor, close: () => ctl.abort() };
}

beforeAll(async () => {
  app = await createApp(loadEnv({ ...base, LIVE_BOTS: 'false' }));
  app.useLogger(false);
  await app.listen(0, '127.0.0.1');
  url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  live = app.get(LiveService);
  const r = app.get(RedisService).client;
  const stale = await r.keys('live:nocta_api_test:*');
  if (stale.length) await r.del(...stale);
  await r.set('live:nocta_api_test:once:puzzle', '1'); // puzzles only when a test opens one
});
afterAll(async () => { await app.close(); await db.end(); });

describe('live bets', () => {
  it('streams a real settled bet with a masked name, and counts it in the totals', async () => {
    const u = await user('better');
    await u.agent.post('/v1/wallet/sandbox-deposit').set('x-nocta-csrf', '1').set('idempotency-key', `lv-${run}-${n++}`).send({ currency: 'USDT', network: 'simulated', amount: '50' }).expect(201);
    for (let i = 0; i < 3; i++) await app.get(ChainSimulatorService).tick();
    const s = await listen();
    expect(s.res.headers.get('content-type')).toContain('text/event-stream');
    expect(s.res.headers.get('cache-control')).toContain('no-transform');
    const hello = await s.waitFor<LiveSnapshot>('hello');
    expect(hello.online).toBeGreaterThanOrEqual(1);
    const bet = (await u.agent.post('/v1/games/dice/bet').set('x-nocta-csrf', '1').set('idempotency-key', `lv-${run}-${n++}`)
      .send({ currency: 'USDT', amount: '2', target: 50, direction: 'under' }).expect(201)).body;
    await live.tick();
    await live.tick();
    const row = await s.waitFor<FeedRow>('bet', (r) => r.id === bet.id);
    expect(row).toMatchObject({ bot: false, game: 'dice', player: 'be•••', stake: bet.stake, payout: bet.payout });
    expect(JSON.stringify(s.events)).not.toContain(u.username);
    expect(s.events.filter((e) => e.type === 'bet' && (e.data as FeedRow).id === bet.id)).toHaveLength(1);
    s.close();
    const { rows } = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM game_round WHERE status = 'settled'");
    const totals = app.get(FeedService) as unknown as { readTotals(): Promise<{ rounds: number }> };
    expect((await totals.readTotals()).rounds).toBe(rows[0]!.n);
  });

  it('keeps a slot round back until its animation has had time to finish', async () => {
    const u = await user('slots');
    const pair = (await u.agent.get('/v1/games/seeds').expect(200)) && (await db.query<{ id: string }>('SELECT id FROM seed_pair WHERE user_id = $1', [u.id])).rows[0]!.id;
    const add = (nonce: number, age: number) => db.query<{ id: string }>(
      `INSERT INTO game_round (user_id, game_code, currency_code, seed_pair_id, nonce, stake, payout, multiplier, status, house_edge, settled_at)
       VALUES ($1, 'market', 'USDT', $2, $3, 1000000, 0, 0, 'settled', 0.04, now() - make_interval(secs => $4)) RETURNING id`, [u.id, pair, nonce, age]).then((r) => r.rows[0]!.id);
    const fresh = await add(900, 0);
    const done = await add(901, 8);
    const ids = (await app.get(FeedService).latest({ limit: 1000 })).map((r) => r.id);
    expect(ids).toContain(done);
    expect(ids).not.toContain(fresh);
  });

  it('marks every bot round and never stores one', async () => {
    const before = await db.query('SELECT count(*)::int AS n FROM game_round');
    const bots = await createApp(loadEnv({ ...base, LIVE_BOTS: 'true' }));
    bots.useLogger(false);
    await bots.init();
    const s = await listen();
    await s.waitFor('hello');
    const svc = bots.get(LiveService) as unknown as { playBot(): Promise<void>; snapshot(): Promise<LiveSnapshot> };
    for (let i = 0; i < 5; i++) await svc.playBot();
    const row = await s.waitFor<FeedRow>('bet', (r) => r.bot);
    expect(HOUSE_CATS).toContain(row.player);
    expect((await svc.snapshot()).bets.filter((b) => b.bot)).toHaveLength(5);
    expect((await db.query('SELECT count(*)::int AS n FROM game_round')).rows[0].n).toBe(before.rows[0].n);
    const big = (await request(app.getHttpServer()).get('/v1/games/feed?kind=big').expect(200)).body as FeedRow[];
    expect(big.some((r) => r.bot)).toBe(false);
    s.close();
    await bots.close();
  });

  it('plays bot rounds with a return close to the real games', () => {
    let staked = 0;
    let paid = 0;
    for (let i = 0; i < 4000; i++) { const r = botRound(); staked += 1; paid += Math.min(r.multiplier, 50); expect(r.bot).toBe(true); }
    expect(paid / staked).toBeGreaterThan(0.7);
    expect(paid / staked).toBeLessThan(1.25);
  });
});

describe('live chat', () => {
  it('delivers a message to open pages and keeps it in history', async () => {
    const u = await user('chatty');
    const s = await listen();
    await s.waitFor('hello');
    const sent = (await say(u.agent, '  hello \u202e  there ').expect(201)).body as ChatMessage;
    expect(sent).toMatchObject({ kind: 'player', name: u.username, body: 'hello there', staff: false });
    await s.waitFor<ChatMessage>('chat', (m) => m.id === sent.id);
    s.close();
    const snap = (await request(app.getHttpServer()).get('/v1/live').expect(200)).body as LiveSnapshot;
    expect(snap.chat.at(-1)).toEqual(sent);
    expect(JSON.stringify(snap)).not.toContain(u.email);
  });

  it('refuses visitors, unverified or unnamed players, links, long messages and floods', async () => {
    await request(app.getHttpServer()).post('/v1/chat/messages').set('x-nocta-csrf', '1').send({ body: 'hi' }).expect(401);
    expect((await say((await user('unver', { verified: false })).agent, 'hi').expect(403)).body.message).toMatch(/Verify your email/);
    expect((await say((await user('noname', { username: null })).agent, 'hi').expect(403)).body.code).toBe('username_required');
    const u = await user('flood');
    for (const bad of ['', '   ', 'x'.repeat(201), 'free coins at evil.com', 'https://evil.example', 'join t.me/scam']) await say(u.agent, bad).expect(400);
    await say(u.agent, 'one').expect(201);
    expect((await say(u.agent, 'two').expect(429)).body.message).toMatch(/Slow down/);
    await calm(u.id);
    expect((await say(u.agent, 'ONE').expect(429)).body.message).toMatch(/just said/);
  });

  it('reserves team names', async () => {
    const u = await user('imp');
    for (const username of ['RaikaTeam', 'the_admin', 'Support1', 'whiskers']) await u.agent.patch('/v1/me').set('x-nocta-csrf', '1').send({ username }).expect(400);
  });

  it('answers greetings and tells the truth about being automated', async () => {
    expect(replyTo('mari', 'tere kõik')?.body).toContain('Tere, mari');
    expect(replyTo('mari', 'hey all')?.kind).toBe('greeting');
    expect(replyTo('mari', 'heist movie')).toBeNull();
    for (const q of ['are you a bot?', 'is anyone here a real person', 'kas te olete botid']) expect(replyTo('mari', q)?.body).toMatch(/automated/);
    const cats = await createApp(loadEnv({ ...base, LIVE_BOTS: 'true' }));
    cats.useLogger(false);
    await cats.init();
    const u = await user('greeter');
    const s = await listen();
    await s.waitFor('hello');
    const row = (await db.query('SELECT id, email, username, status FROM app_user WHERE id = $1', [u.id])).rows[0];
    await cats.get(LiveService).send({ ...row, kycTier: 0, emailVerified: true, sessionId: '' }, 'hello');
    const reply = await s.waitFor<ChatMessage>('chat', (m) => m.kind === 'bot' && m.body.includes(u.username!));
    expect(HOUSE_CATS).toContain(reply.name);
    s.close();
    await cats.close();
  });

  it('never lets a house cat claim a bet of its own', () => {
    for (let i = 0; i < 400; i++) {
      const lines = conversation({ crash: 3.4, rounds: 1234, crashRounds: 999, top: 250 });
      expect(lines.length).toBeGreaterThan(0);
      for (const l of lines) {
        expect(HOUSE_CATS).toContain(l.name);
        expect(l.body).not.toMatch(/\bI (just )?(won|win|lost|bet|cashed|hit)\b|\bmy (win|bet|balance)\b/i);
        expect(l.body.length).toBeLessThanOrEqual(300);
      }
    }
  });

  it('is paused during a responsible-gambling break', async () => {
    const u = await user('breaker');
    await db.query("INSERT INTO rg_exclusion (user_id, kind, ends_at) VALUES ($1, 'cooling_off', now() + interval '1 day')", [u.id]);
    expect((await say(u.agent, 'hi').expect(403)).body.message).toMatch(/taking a break/);
  });

  it('gives a word puzzle to the first right answer only', async () => {
    const [a, b] = [await user('quick'), await user('slow')];
    await live.openPuzzle('plinko');
    await say(a.agent, 'Plinko').expect(201);
    await say(b.agent, 'plinko').expect(201);
    const chat = ((await request(app.getHttpServer()).get('/v1/live')).body as LiveSnapshot).chat;
    const wins = chat.filter((m) => m.kind === 'bot' && m.body.includes('got it first'));
    expect(wins).toHaveLength(1);
    expect(wins[0]!.body).toContain(a.username);
    expect(wins[0]!.name).toBe('Raika');
  });

  it('lets support staff remove messages and mute players, with an audit trail', async () => {
    const mod = await user('mod');
    await db.query("INSERT INTO user_role (user_id, role_code) VALUES ($1, 'support')", [mod.id]);
    const setup = (await mod.agent.post('/v1/me/2fa/setup').set('x-nocta-csrf', '1').expect(200)).body;
    const totp = new TOTP({ secret: Secret.fromBase32(setup.secret) });
    await mod.agent.post('/v1/me/2fa/enable').set('x-nocta-csrf', '1').send({ code: totp.generate({ timestamp: Date.now() - 30_000 }) }).expect(200);
    const admin = request.agent(app.getHttpServer());
    const post = (path: string, body: object = {}) => admin.post(path).set('x-nocta-csrf', '1').set('origin', 'http://localhost:3002').send(body);
    await post('/v1/admin/auth/login', { email: mod.email, password: PASSWORD, code: totp.generate() }).expect(200);
    expect((await say(mod.agent, 'I am staff').expect(201)).body.staff).toBe(true);

    const u = await user('rude');
    await u.agent.get('/v1/admin/chat').expect(401);
    const m = (await say(u.agent, 'something rude').expect(201)).body as ChatMessage;
    const s = await listen();
    await s.waitFor('hello');
    await post(`/v1/admin/chat/messages/${m.id}/remove`).expect(200);
    await s.waitFor<{ id: number }>('chat-remove', (d) => d.id === m.id);
    s.close();
    await post(`/v1/admin/chat/messages/${m.id}/remove`).expect(404);
    expect(((await request(app.getHttpServer()).get('/v1/live')).body as LiveSnapshot).chat.some((x) => x.id === m.id)).toBe(false);

    await post(`/v1/admin/chat/players/${u.id}/mute`, { minutes: 60, reason: 'Rude in chat' }).expect(200);
    await calm(u.id);
    expect((await say(u.agent, 'hello again').expect(403)).body.message).toMatch(/muted/);
    await post(`/v1/admin/chat/players/${u.id}/mute`, { minutes: 0, reason: 'Apologised' }).expect(200);
    await calm(u.id);
    await say(u.agent, 'sorry').expect(201);
    const audit = await db.query('SELECT action FROM audit_log WHERE actor_user_id = $1 ORDER BY id', [mod.id]);
    expect(audit.rows.map((r) => r.action)).toEqual(expect.arrayContaining(['chat.delete', 'chat.mute', 'chat.unmute']));
  });
});

describe('crash room stream', () => {
  it('sends every change of the room, and the crash point and seed only once it has crashed', async () => {
    const crash = app.get(CrashService);
    let now = Date.now();
    crash.clock = () => now;
    const next = async (ms: number) => { now += ms; await crash.tick(); };
    for (let i = 0; i < 4; i++) await next(3_600_000); // ends whatever round another test left open
    const s = await listen();
    await s.waitFor('hello');
    const u = await user('crasher');
    await u.agent.post('/v1/wallet/sandbox-deposit').set('x-nocta-csrf', '1').set('idempotency-key', `lv-${run}-${n++}`).send({ currency: 'USDT', network: 'simulated', amount: '50' }).expect(201);
    for (let i = 0; i < 3; i++) await app.get(ChainSimulatorService).tick();
    let state = (await u.agent.get('/v1/games/crash/me').expect(200)).body;
    while (state.round.status !== 'betting') { await next(3_600_000); state = (await u.agent.get('/v1/games/crash/me').expect(200)).body; }
    now = Date.parse(state.round.bettingEndsAt) - 1000;
    const bet = (await u.agent.post('/v1/games/crash/bet').set('x-nocta-csrf', '1').set('idempotency-key', `lv-${run}-${n++}`).send({ currency: 'USDT', amount: '2' }).expect(201)).body;
    const placed = await s.waitFor<CrashEvent>('crash', (e) => e.bets.some((b) => b.id === bet.id));
    expect(placed.round).toMatchObject({ status: 'betting', crashPoint: null, seed: null });
    expect(placed.bets.find((b) => b.id === bet.id)!.player).toBe(`${u.username!.slice(0, 2)}•••`);
    await next(1001);
    expect((await s.waitFor<CrashEvent>('crash', (e) => e.round.id === placed.round.id && e.round.status === 'running')).round.seed).toBeNull();
    await next(3_600_000);
    const over = await s.waitFor<CrashEvent>('crash', (e) => e.round.id === placed.round.id && e.round.status === 'crashed');
    expect(over.round.crashPoint).toBeGreaterThanOrEqual(1);
    expect(over.round.seed).toMatch(/^[0-9a-f]{64}$/);
    expect(over.bets.find((b) => b.id === bet.id)).toMatchObject({ status: 'settled', payout: '0', cashedOutAt: null });
    s.close();
    // The clock ran ahead; put the rounds back in the past for tests in other files.
    await db.query("UPDATE crash_round SET crashed_at = now() - interval '1 minute' WHERE crashed_at > now()");
  });
});
