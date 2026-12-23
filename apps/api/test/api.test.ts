import 'reflect-metadata';
import { diceRoll, hashServerSeed, minesLayout } from '@nocta/fair';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { loadEnv } from '../src/config/env.js';
import { TEST_DATABASE_URL } from './db-url.js';

const baseEnv = {
  PLATFORM_MODE: 'sandbox', COMPETE_TICK_MS: '0',
  DATABASE_URL: TEST_DATABASE_URL,
  CRASH_TICK_MS: '0',
  BONUS_SWEEP_MS: '0',
  REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379',
  RATE_LIMIT_PER_MINUTE: '100000',
  APP_ENCRYPTION_KEY: 'ab'.repeat(32),
};

describe('environment guard', () => {
  it('refuses to boot outside sandbox mode', () => {
    expect(() => loadEnv({ ...baseEnv, PLATFORM_MODE: 'production' })).toThrow(/sandbox/);
    expect(() => loadEnv({ ...baseEnv, PLATFORM_MODE: undefined })).toThrow(/sandbox/);
  });
  it('refuses mainnet RPC endpoints', () => {
    expect(() => loadEnv({ ...baseEnv, EVM_SEPOLIA_RPC: 'https://eth-mainnet.example.com' })).toThrow(/mainnet/);
    expect(() => loadEnv({ ...baseEnv, EVM_SEPOLIA_RPC: 'https://ethereum-sepolia-rpc.publicnode.com' })).not.toThrow();
  });
});

describe('HTTP API', () => {
  let app: INestApplication;
  const serverSeed = 'c'.repeat(64);

  beforeAll(async () => {
    app = await createApp(loadEnv(baseEnv));
    app.useLogger(false);
    await app.init();
  });
  afterAll(() => app.close());

  it('GET /health reports database and redis', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toEqual({ status: 'ok', mode: 'sandbox', database: 'ok', redis: 'ok' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('GET /v1/currencies lists the five sandbox currencies', async () => {
    const res = await request(app.getHttpServer()).get('/v1/currencies').expect(200);
    expect(res.body.currencies.map((c: { code: string }) => c.code)).toEqual(['BTC', 'ETH', 'SOL', 'USDC', 'USDT']);
    for (const c of res.body.currencies) expect(c.displayCode.startsWith('t')).toBe(true);
  });

  it('POST /v1/fair/verify matches the shared library', async () => {
    const input = { serverSeed, clientSeed: 'abc', nonce: 7 };
    const dice = await request(app.getHttpServer()).post('/v1/fair/verify').set('x-nocta-csrf', '1').send({ game: 'dice', ...input }).expect(200);
    expect(dice.body).toEqual({ game: 'dice', serverSeedHash: hashServerSeed(serverSeed), roll: diceRoll(input) });
    const mines = await request(app.getHttpServer()).post('/v1/fair/verify').set('x-nocta-csrf', '1').send({ game: 'mines', mines: 5, ...input }).expect(200);
    expect(mines.body.mines).toEqual(minesLayout(input, 5));
  });

  it('rejects invalid input with field-level errors', async () => {
    const res = await request(app.getHttpServer()).post('/v1/fair/verify').set('x-nocta-csrf', '1').send({ game: 'dice', serverSeed: 'nope', clientSeed: '', nonce: -1 }).expect(400);
    const paths = res.body.issues.map((i: { path: string }) => i.path);
    expect(paths).toEqual(expect.arrayContaining(['serverSeed', 'clientSeed', 'nonce']));
    await request(app.getHttpServer()).post('/v1/fair/verify').set('x-nocta-csrf', '1').send({ game: 'slots', serverSeed, clientSeed: 'a', nonce: 0 }).expect(400);
  });

  it('serves OpenAPI docs', async () => {
    await request(app.getHttpServer()).get('/docs').expect(200);
  });
});

describe('rate limiting', () => {
  it('returns 429 once the per-minute limit is exceeded', async () => {
    const app = await createApp(loadEnv({ ...baseEnv, RATE_LIMIT_PER_MINUTE: '3' }));
    app.useLogger(false);
    await app.init();
    const server = app.getHttpServer();
    // A fresh client address (the API trusts X-Forwarded-For from loopback), so earlier tests do not share this bucket.
    const ip = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
    const reads: number[] = [];
    for (let i = 0; i < 6; i++) reads.push((await request(server).get('/health').set('x-forwarded-for', ip)).status);
    const writes: number[] = [];
    const body = { game: 'dice', serverSeed: 'a'.repeat(64), clientSeed: 'x', nonce: 0 };
    for (let i = 0; i < 6; i++) writes.push((await request(server).post('/v1/fair/verify').set('x-forwarded-for', ip).set('x-nocta-csrf', '1').send(body)).status);
    await app.close();
    expect(reads).not.toContain(429); // reads get 10x the write budget
    expect(writes).toContain(429);
  });
});
