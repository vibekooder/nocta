import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { HDKey } from '@scure/bip32';
import { mnemonicToSeedSync } from '@scure/bip39';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { deriveEvmAddress, parseXpub, toChecksumAddress } from '../src/chain/evm.js';
import { SepoliaWatcherService, type EvmRpc } from '../src/chain/sepolia-watcher.service.js';
import { loadEnv } from '../src/config/env.js';
import { ReconciliationService } from '../src/ops/reconciliation.service.js';
import { TEST_DATABASE_URL } from './db-url.js';

// Well-known public test mnemonic (Hardhat/Anvil). Never holds real funds.
const root = HDKey.fromMasterSeed(mnemonicToSeedSync('test test test test test test test test test test test junk'));
const XPUB = root.derive("m/44'/60'/0'/0").publicExtendedKey;
const ETH = (s: string) => BigInt(Math.round(Number(s) * 1e6)) * 10n ** 12n;

/** A tiny in-memory chain that answers the four RPC calls the watcher makes. */
class FakeChain implements EvmRpc {
  chainId = 11155111n;
  head = 1000;
  blocks = new Map<number, { hash: string; txs: { hash: string; to: string | null; value: bigint }[] }>();
  receipts = new Map<string, { status: string; blockHash: string; blockNumber: string } | null>();
  private seq = 0;
  hashOf(n: number) { return this.blocks.get(n)?.hash ?? `0x${n.toString(16).padStart(64, '0')}`; }
  /** Mines a block at head+1 carrying the given transfers; returns their tx hashes. */
  mine(txs: { to: string | null; value: bigint }[] = []) {
    const n = ++this.head;
    const hash = `0x${(++this.seq).toString(16).padStart(8, '0')}${'ab'.repeat(28)}`;
    const withHashes = txs.map((t) => ({ ...t, hash: `0x${(++this.seq).toString(16).padStart(64, 'c')}` }));
    this.blocks.set(n, { hash, txs: withHashes });
    for (const t of withHashes) this.receipts.set(t.hash, { status: '0x1', blockHash: hash, blockNumber: `0x${n.toString(16)}` });
    return withHashes.map((t) => t.hash);
  }
  mineEmpty(k: number) { for (let i = 0; i < k; i++) this.mine(); }
  async call<T>(method: string, params: unknown[]): Promise<T> {
    const r = (() => {
      switch (method) {
        case 'eth_chainId': return `0x${this.chainId.toString(16)}`;
        case 'eth_blockNumber': return `0x${this.head.toString(16)}`;
        case 'eth_getBlockByNumber': {
          const n = Number(BigInt(params[0] as string));
          if (n > this.head) return null;
          const b = this.blocks.get(n);
          return { number: `0x${n.toString(16)}`, hash: this.hashOf(n),
            transactions: (b?.txs ?? []).map((t) => ({ hash: t.hash, to: t.to, value: `0x${t.value.toString(16)}` })) };
        }
        case 'eth_getTransactionReceipt': return this.receipts.get(params[0] as string) ?? null;
        default: throw new Error(`unexpected ${method}`);
      }
    })();
    return r as T;
  }
}

const base = {
  PLATFORM_MODE: 'sandbox', COMPETE_TICK_MS: '0', DATABASE_URL: TEST_DATABASE_URL, CRASH_TICK_MS: '0', BONUS_SWEEP_MS: '0', SIM_BLOCK_MS: '0',
  RECONCILE_EVERY_MS: '0', SEPOLIA_POLL_MS: '0', REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379',
  RATE_LIMIT_PER_MINUTE: '100000', APP_ENCRYPTION_KEY: 'ab'.repeat(32), WEB_ORIGIN: 'http://localhost:3000', ADMIN_ORIGIN: 'http://localhost:3002',
};
const env = loadEnv({ ...base, SEPOLIA_XPUB: XPUB });
const db = new pg.Pool({ connectionString: env.DATABASE_URL });
const chain = new FakeChain();
let app: INestApplication;
let watcher: SepoliaWatcherService;
const run = Date.now().toString(36);
let n = 0;
type Agent = ReturnType<typeof request.agent>;
const post = (a: Agent, path: string, body: unknown) => a.post(path).set('x-nocta-csrf', '1').set('idempotency-key', `sep-${run}-${n++}`).send(body as object);

async function player(name: string, country = 'CA') {
  const email = `sep-${name}.${run}@example.test`;
  await request(app.getHttpServer()).post('/v1/auth/register').set('x-nocta-csrf', '1')
    .send({ email, password: 'correct horse battery', dateOfBirth: '1990-01-01', countryCode: country, acceptTerms: true }).expect(201);
  await db.query("UPDATE app_user SET email_verified_at = now(), created_at = now() - interval '3 days', kyc_tier = 1 WHERE email = $1", [email]);
  const agent = request.agent(app.getHttpServer());
  await agent.post('/v1/auth/login').set('x-nocta-csrf', '1').send({ email, password: 'correct horse battery' }).expect(200);
  return { agent, id: (await db.query<{ id: string }>('SELECT id FROM app_user WHERE email = $1', [email])).rows[0]!.id };
}
const ethAvailable = async (a: Agent) =>
  BigInt(((await a.get('/v1/wallet').expect(200)).body.currencies as { code: string; available: string }[]).find((c) => c.code === 'ETH')!.available);
const deposit = async (tx: string) =>
  (await db.query<{ status: string; confirmations: number }>("SELECT status, confirmations FROM chain_deposit WHERE network_code = 'ethereum-sepolia' AND tx_hash = $1", [tx])).rows[0];

beforeAll(async () => {
  await db.query("DELETE FROM chain_cursor WHERE network_code = 'ethereum-sepolia'");
  app = await createApp(env, { evmRpc: chain });
  app.useLogger(false);
  await app.init();
  watcher = app.get(SepoliaWatcherService);
  await watcher.poll(); // first poll pins the cursor at the current head
});
afterAll(async () => { await app.close(); await db.end(); });

describe('EVM addresses', () => {
  it('derives the standard addresses from an xpub and refuses private keys', () => {
    const xpub = parseXpub(XPUB);
    expect(deriveEvmAddress(xpub, 0)).toBe('0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266');
    expect(deriveEvmAddress(xpub, 1)).toBe('0x70997970C51812dc3A010C7d01b50e0d17dc79C8');
    expect(toChecksumAddress('0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed')).toBe('0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed');
    expect(() => parseXpub(root.derive("m/44'/60'/0'/0").privateExtendedKey)).toThrow(/private key/);
    expect(() => loadEnv({ ...base, EVM_SEPOLIA_RPC: 'https://eth-mainnet.g.alchemy.com/v2/x' })).toThrow(/mainnet/);
    expect(loadEnv({ ...base, SEPOLIA_XPUB: '' }).SEPOLIA_XPUB).toBeUndefined();
  });
});

describe('Sepolia watch-only deposits', () => {
  it('lists Sepolia for deposits only, after the simulated network', async () => {
    const p = await player('list');
    const eth = (await p.agent.get('/v1/wallet').expect(200)).body.currencies.find((c: { code: string }) => c.code === 'ETH');
    expect(eth.networks.map((x: { code: string }) => x.code)).toEqual(['simulated', 'ethereum-sepolia']);
    expect(eth.networks[1]).toMatchObject({ testnet: true, withdrawals: false, confirmations: 12 });
  });

  it('gives each player one stable address derived from the xpub', async () => {
    const a = await player('addr-a'), b = await player('addr-b');
    const r1 = (await post(a.agent, '/v1/wallet/deposit-address', { currency: 'ETH', network: 'ethereum-sepolia' }).expect(200)).body;
    const r2 = (await post(a.agent, '/v1/wallet/deposit-address', { currency: 'ETH', network: 'ethereum-sepolia' }).expect(200)).body;
    const rb = (await post(b.agent, '/v1/wallet/deposit-address', { currency: 'ETH', network: 'ethereum-sepolia' }).expect(200)).body;
    expect(r1.address).toBe(r2.address);
    expect(r1.address).not.toBe(rb.address);
    const row = (await db.query<{ derivation_index: number }>('SELECT derivation_index FROM deposit_address WHERE address = $1', [r1.address])).rows[0]!;
    expect(r1.address).toBe(deriveEvmAddress(parseXpub(XPUB), row.derivation_index));
  });

  it('credits a transfer once, after 12 confirmations, from chain clearing', async () => {
    const p = await player('credit');
    const { address } = (await post(p.agent, '/v1/wallet/deposit-address', { currency: 'ETH', network: 'ethereum-sepolia' }).expect(200)).body;
    const before = await ethAvailable(p.agent);
    const [tx, other] = chain.mine([{ to: address.toLowerCase(), value: ETH('0.05') }, { to: '0x000000000000000000000000000000000000dEaD', value: ETH('1') }]);
    expect((await watcher.poll()).detected).toBe(1);
    expect(await deposit(other!)).toBeUndefined();
    expect(await deposit(tx!)).toMatchObject({ status: 'confirming', confirmations: 1 });

    chain.mineEmpty(10);
    await watcher.poll();
    expect(await deposit(tx!)).toMatchObject({ status: 'confirming', confirmations: 11 });
    expect(await ethAvailable(p.agent)).toBe(before);

    chain.mineEmpty(1);
    expect((await watcher.poll()).credited).toBe(1);
    expect(await deposit(tx!)).toMatchObject({ status: 'credited', confirmations: 12 });
    expect(await ethAvailable(p.agent)).toBe(before + ETH('0.05'));

    chain.mineEmpty(3);
    await Promise.all([watcher.poll(), watcher.poll(), watcher.poll()]);
    expect(await ethAvailable(p.agent)).toBe(before + ETH('0.05'));
    const memo = (await db.query("SELECT t.memo FROM ledger_transaction t JOIN chain_deposit d ON d.ledger_transaction_id = t.id WHERE d.tx_hash = $1", [tx])).rows[0];
    expect(memo.memo).toBe('Sepolia testnet deposit');
  });

  it('drops a deposit whose transaction was reorganised out, and ignores dust', async () => {
    const p = await player('reorg');
    const { address } = (await post(p.agent, '/v1/wallet/deposit-address', { currency: 'ETH', network: 'ethereum-sepolia' }).expect(200)).body;
    const before = await ethAvailable(p.agent);
    const [tx, dust] = chain.mine([{ to: address, value: ETH('0.02') }, { to: address, value: 1n }]);
    await watcher.poll();
    expect(await deposit(dust!)).toMatchObject({ status: 'below_minimum' });
    chain.receipts.set(tx!, null); // the transaction vanished from the canonical chain
    chain.mineEmpty(12);
    expect((await watcher.poll()).dropped).toBe(1);
    expect(await deposit(tx!)).toMatchObject({ status: 'dropped' });
    chain.mineEmpty(2);
    await watcher.poll();
    expect(await ethAvailable(p.agent)).toBe(before);
  });

  it('never sends: no faucet and no withdrawals on Sepolia', async () => {
    const p = await player('nosend');
    await post(p.agent, '/v1/wallet/sandbox-deposit', { currency: 'ETH', network: 'ethereum-sepolia', amount: '0.1' }).expect(400);
    const w = await post(p.agent, '/v1/wallet/withdrawals', { currency: 'ETH', network: 'ethereum-sepolia', amount: '0.01', address: '0x000000000000000000000000000000000000dEaD' }).expect(400);
    expect(w.body.message).toMatch(/not available/);
  });

  it('refuses an address in a blocked jurisdiction', async () => {
    await db.query("INSERT INTO jurisdiction_rule (country_code, allowed) VALUES ('FR', false) ON CONFLICT (country_code) DO UPDATE SET allowed = false");
    const p = await player('blocked');
    await db.query("UPDATE app_user SET country_code = 'FR' WHERE id = $1", [p.id]);
    const r = await post(p.agent, '/v1/wallet/deposit-address', { currency: 'ETH', network: 'ethereum-sepolia' }).expect(403);
    expect(r.body.code).toBe('jurisdiction_blocked');
    await db.query("DELETE FROM jurisdiction_rule WHERE country_code = 'FR'");
  });

  it('asks for the identity level the country needs, but not for faucet funds', async () => {
    const p = await player('needkyc');
    await db.query('UPDATE app_user SET kyc_tier = 0 WHERE id = $1', [p.id]);
    await db.query("INSERT INTO jurisdiction_rule (country_code, allowed, kyc_tier_to_deposit) VALUES ('CA', true, 1) ON CONFLICT (country_code) DO UPDATE SET kyc_tier_to_deposit = 1");
    try {
      const ask = () => post(p.agent, '/v1/wallet/deposit-address', { currency: 'ETH', network: 'ethereum-sepolia' });
      expect((await ask().expect(403)).body.code).toBe('kyc_required');
      await post(p.agent, '/v1/wallet/sandbox-deposit', { currency: 'USDT', network: 'simulated', amount: '5' }).expect(201);
      await db.query('UPDATE app_user SET kyc_tier = 1 WHERE id = $1', [p.id]);
      expect((await ask()).status).toBeLessThan(300);
    } finally {
      await db.query("DELETE FROM jurisdiction_rule WHERE country_code = 'CA'");
    }
  });

  it('refuses to watch a node on the wrong chain, and the ledger still reconciles', async () => {
    const wrong = new FakeChain();
    wrong.chainId = 1n;
    const other = await createApp(env, { evmRpc: wrong });
    other.useLogger(false);
    await other.init();
    await expect(other.get(SepoliaWatcherService).poll()).rejects.toThrow(/expected Sepolia/);
    await other.close();
    const result = await app.get(ReconciliationService).run(null);
    expect(result.ok).toBe(true);
  });
});
