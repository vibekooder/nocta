import { createHmac, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { encodeFunctionData, parseAbi, parseEther, parseUnits } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { CHAIN_ID, Journal, parseRequest, Refused, USDC, type Limits } from './policy.js';

const ERC20 = parseAbi(['function transfer(address to, uint256 amount) returns (bool)']);
const MAX_BODY = 4096;
const MAX_SKEW_MS = 60_000;

export interface SignerConfig { privateKey: `0x${string}`; secret: string; journalFile: string; limits: Limits }

/** Same recipe as the API's client: HMAC-SHA256 over "timestamp.method.path.body". */
export function requestMac(secret: string, timestamp: string, method: string, path: string, body: string) {
  return createHmac('sha256', secret).update(`${timestamp}.${method}.${path}.${body}`).digest('hex');
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): SignerConfig {
  const privateKey = env.SIGNER_PRIVATE_KEY ?? '';
  if (!/^0x[0-9a-fA-F]{64}$/.test(privateKey)) throw new Error('SIGNER_PRIVATE_KEY must be 0x and 64 hex characters. Use a new key that has only ever held test coins.');
  const secret = env.SIGNER_SECRET ?? '';
  if (secret.length < 32) throw new Error('SIGNER_SECRET must be at least 32 characters (openssl rand -hex 32)');
  if (!env.SIGNER_JOURNAL_FILE) throw new Error('SIGNER_JOURNAL_FILE is required: the record of what was signed must survive a restart');
  return {
    privateKey: privateKey as `0x${string}`, secret, journalFile: env.SIGNER_JOURNAL_FILE,
    limits: {
      perTx: { ETH: parseEther(env.SIGNER_MAX_ETH_PER_TX ?? '0.05'), USDC: parseUnits(env.SIGNER_MAX_USDC_PER_TX ?? '100', 6) },
      perDay: { ETH: parseEther(env.SIGNER_MAX_ETH_PER_DAY ?? '0.2'), USDC: parseUnits(env.SIGNER_MAX_USDC_PER_DAY ?? '500', 6) },
      maxGasCost: parseEther(env.SIGNER_MAX_GAS_ETH ?? '0.02'),
    },
  };
}

async function readBody(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req as AsyncIterable<Buffer>) {
    size += c.length;
    if (size > MAX_BODY) throw new Refused('the request is too large');
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Two routes: GET /address and POST /sign. Neither ever returns or logs the key. */
export function createSigner(config: SignerConfig, log: (line: string) => void = () => undefined): Server {
  const account = privateKeyToAccount(config.privateKey);
  const journal = new Journal(config.journalFile, config.limits, account.address);

  const authentic = (req: IncomingMessage, body: string) => {
    const ts = String(req.headers['x-signer-timestamp'] ?? '');
    const mac = String(req.headers['x-signer-mac'] ?? '');
    if (!/^\d{13}$/.test(ts) || !/^[0-9a-f]{64}$/.test(mac) || Math.abs(Date.now() - Number(ts)) > MAX_SKEW_MS) return false;
    const expected = requestMac(config.secret, ts, req.method ?? '', req.url ?? '', body);
    return timingSafeEqual(Buffer.from(mac, 'hex'), Buffer.from(expected, 'hex'));
  };

  return createServer((req, res) => {
    const reply = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    void (async () => {
      const body = await readBody(req);
      if (!authentic(req, body)) return reply(401, { code: 'unauthorised' });
      if (req.method === 'GET' && req.url === '/address') return reply(200, { address: account.address, chainId: CHAIN_ID });
      if (req.method !== 'POST' || req.url !== '/sign') return reply(404, { code: 'not_found' });
      let json: unknown;
      try { json = JSON.parse(body); } catch { throw new Refused('the body is not JSON'); }
      const r = parseRequest(json);
      journal.authorise(r);
      const token = r.asset === 'USDC';
      const rawTx = await account.signTransaction({
        chainId: CHAIN_ID, type: 'eip1559', nonce: r.nonce, gas: BigInt(r.gas),
        maxFeePerGas: BigInt(r.maxFeePerGas), maxPriorityFeePerGas: BigInt(r.maxPriorityFeePerGas),
        to: token ? USDC : (r.to as `0x${string}`), value: token ? 0n : BigInt(r.amount),
        ...(token ? { data: encodeFunctionData({ abi: ERC20, functionName: 'transfer', args: [r.to as `0x${string}`, BigInt(r.amount)] }) } : {}),
      });
      log(`signed payout ${r.payoutId}: ${r.amount} ${r.asset} (smallest unit) to ${r.to}, nonce ${r.nonce}`);
      return reply(200, { rawTx });
    })().catch((e: unknown) => {
      if (e instanceof Refused) { log(`refused: ${e.message}`); return reply(422, { code: 'refused', message: e.message }); }
      log(`error: ${e instanceof Error ? e.message : 'unknown'}`);
      return reply(500, { code: 'error' });
    });
  });
}
