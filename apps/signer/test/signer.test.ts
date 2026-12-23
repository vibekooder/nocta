import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decodeFunctionData, parseAbi, parseTransaction, recoverTransactionAddress } from 'viem';
import { generatePrivateKey, privateKeyToAddress } from 'viem/accounts';
import { afterEach, describe, expect, it } from 'vitest';
import { CHAIN_ID, USDC } from '../src/policy.js';
import { createSigner, loadConfig, requestMac } from '../src/server.js';

const SECRET = 's'.repeat(40);
const KEY = generatePrivateKey();
const TO = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const servers: Server[] = [];
afterEach(() => { for (const s of servers.splice(0)) s.close(); });

async function start(file = join(mkdtempSync(join(tmpdir(), 'signer-')), 'journal.jsonl')) {
  const s = createSigner(loadConfig({ SIGNER_PRIVATE_KEY: KEY, SIGNER_SECRET: SECRET, SIGNER_JOURNAL_FILE: file }));
  servers.push(s);
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  const send = async (body: object, secret = SECRET, ts = String(Date.now())) => {
    const text = JSON.stringify(body);
    const res = await fetch(`${url}/sign`, { method: 'POST', body: text, headers: { 'x-signer-timestamp': ts, 'x-signer-mac': requestMac(secret, ts, 'POST', '/sign', text) } });
    return { status: res.status, body: (await res.json()) as { rawTx: `0x02${string}`; code: string; message: string } };
  };
  return { file, send };
}
const req = (over: object = {}) => ({
  payoutId: id(1), nonce: 0, asset: 'ETH', to: TO, amount: '10000000000000000', gas: '21000', maxFeePerGas: '2000000000', maxPriorityFeePerGas: '1000000000', ...over,
});

describe('testnet signer', () => {
  it('signs ETH and USDC transfers for Sepolia only', async () => {
    const { send } = await start();
    const eth = (await send(req({ chainId: 1 }))).body.rawTx; // a chain id in the request is ignored
    expect(parseTransaction(eth)).toMatchObject({ chainId: CHAIN_ID, to: TO.toLowerCase(), value: 10n ** 16n });
    expect(await recoverTransactionAddress({ serializedTransaction: eth })).toBe(privateKeyToAddress(KEY));
    const usdc = parseTransaction((await send(req({ payoutId: id(2), nonce: 1, asset: 'USDC', amount: '5000000', gas: '80000' }))).body.rawTx);
    expect(usdc.to).toBe(USDC.toLowerCase());
    expect(usdc.value ?? 0n).toBe(0n);
    expect(decodeFunctionData({ abi: parseAbi(['function transfer(address to, uint256 amount) returns (bool)']), data: usdc.data! }).args).toEqual([TO, 5_000_000n]);
  });

  it('refuses callers without the secret, and old requests', async () => {
    const { send } = await start();
    expect((await send(req(), 'x'.repeat(40))).status).toBe(401);
    expect((await send(req(), SECRET, String(Date.now() - 120_000))).status).toBe(401);
  });

  it('allows a retry or fee bump of the same payout, and nothing else, also after a restart', async () => {
    const first = await start();
    const a = await first.send(req());
    expect((await first.send(req())).body.rawTx).toBe(a.body.rawTx);
    expect((await first.send(req({ maxFeePerGas: '3000000000' }))).status).toBe(200);
    const again = await start(first.file);
    for (const change of [{ to: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC' }, { amount: '1' }, { nonce: 5 }, { payoutId: id(9) }]) {
      expect(await again.send(req({ maxFeePerGas: '4000000000', ...change }))).toMatchObject({ status: 422, body: { code: 'refused' } });
    }
    expect((await again.send(req({ maxFeePerGas: '4000000000' }))).status).toBe(200);
    expect(readFileSync(first.file, 'utf8')).not.toContain(KEY.slice(2));
  });

  it('enforces its own limits per payout, per 24 hours and on fees, also for parallel requests', async () => {
    const { send } = await start();
    expect((await send(req({ amount: '50000000000000001' }))).body.message).toMatch(/per payout/);
    expect((await send(req({ maxFeePerGas: '2000000000000' }))).body.message).toMatch(/network fee/);
    const all = await Promise.all(Array.from({ length: 6 }, (_, i) => send(req({ payoutId: id(i + 10), nonce: i, amount: '50000000000000000' }))));
    expect(all.filter((r) => r.status === 200)).toHaveLength(4); // 4 x 0.05 = the 0.2 a day
  });

  it('refuses to send to nobody, to itself or to the token contract', async () => {
    const { send } = await start();
    for (const to of [`0x${'0'.repeat(40)}`, privateKeyToAddress(KEY), USDC, 'nope']) expect((await send(req({ to }))).status).toBe(422);
  });

  it('does not start with a damaged journal or weak settings', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'signer-')), 'journal.jsonl');
    writeFileSync(file, '{"payoutId": broken\n');
    await expect(start(file)).rejects.toThrow();
    expect(() => loadConfig({ SIGNER_PRIVATE_KEY: KEY, SIGNER_SECRET: 'short', SIGNER_JOURNAL_FILE: file })).toThrow(/SIGNER_SECRET/);
    expect(() => loadConfig({ SIGNER_PRIVATE_KEY: '0x1', SIGNER_SECRET: SECRET, SIGNER_JOURNAL_FILE: file })).toThrow(/SIGNER_PRIVATE_KEY/);
  });
});
