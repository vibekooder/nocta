import { z } from 'zod';
import { REAL_MONEY_MODE, realMoneyBlockers } from './real-money.js';

/** An empty line in .env counts as not set. */
const optional = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), schema.optional());

/**
 * Environment contract. PLATFORM_MODE accepts only "sandbox": there is deliberately no
 * value that enables real-money behaviour. Adding one is a Phase 8 decision that needs
 * licensing, audits and legal sign-off first.
 */
export const EnvSchema = z.object({
  PLATFORM_MODE: z.literal('sandbox', { error: 'PLATFORM_MODE must be "sandbox". Real-money mode does not exist in this build.' }),
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  /** Interface the API binds to. Loopback by default: the web app proxies /api to it. */
  API_HOST: z.string().default('127.0.0.1'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_ORIGIN: z.url().default('http://localhost:3000'),
  /** Origin of the separate admin app. Admin routes accept writes only from here. */
  ADMIN_ORIGIN: z.url().default('http://localhost:3002'),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(120),
  /** Sepolia JSON-RPC endpoint for the watch-only deposit watcher. Must answer chain id 11155111. */
  EVM_SEPOLIA_RPC: z.url().default('https://ethereum-sepolia-rpc.publicnode.com'),
  /**
   * Extended PUBLIC key (xpub at m/44'/60'/0'/0) for Sepolia deposit addresses. Unset = Sepolia
   * deposits stay off. A key that carries a private key is refused at start-up.
   */
  SEPOLIA_XPUB: optional(z.string().trim().min(1)),
  /** How often the Sepolia watcher polls, in ms. 0 disables the timer (tests drive it by hand). */
  SEPOLIA_POLL_MS: z.coerce.number().int().min(0).default(15000),
  /** Address of the testnet signer (apps/signer) on this machine. Unset = Sepolia withdrawals stay off. */
  SIGNER_URL: optional(z.url().refine((u) => ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(u).hostname), 'SIGNER_URL must be on this machine')),
  /** Shared with the signer; proves a signing request comes from this API. */
  SIGNER_SECRET: optional(z.string().min(32, 'SIGNER_SECRET must be at least 32 characters (openssl rand -hex 32)')),
  /** How often withdrawals are sent and followed, in ms. 0 disables the timer (tests drive it by hand). */
  PAYOUT_TICK_MS: z.coerce.number().int().min(0).default(15000),
  /**
   * Request header that carries the visitor's country (ISO code), for example cf-ipcountry. Set it only
   * when the edge in front of the site always overwrites that header; a visitor could forge it otherwise.
   */
  GEO_COUNTRY_HEADER: optional(z.string().regex(/^[a-z0-9-]+$/, 'GEO_COUNTRY_HEADER must be a lower-case header name')),
  /** Needed for real money, which this build refuses. See config/real-money.ts. */
  LICENCE_ISSUER: optional(z.string().min(2)),
  LICENCE_NUMBER: optional(z.string().min(2)),
  PAYMENT_PROVIDER_CONTRACT: optional(z.string().min(5)),
  /** 32-byte hex key used to encrypt 2FA secrets at rest (AES-256-GCM). */
  APP_ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i, 'APP_ENCRYPTION_KEY must be 64 hex characters (generate with: openssl rand -hex 32)'),
  /** Public URL of the web app, used in email links. */
  PUBLIC_WEB_URL: z.url().default('http://localhost:3000'),
  /** Simulated chain block time in ms. 0 disables the background ticker (tests drive it by hand). */
  SIM_BLOCK_MS: z.coerce.number().int().min(0).default(3000),
  /** Crash room tick in ms. 0 disables the background loop (tests drive it by hand). */
  CRASH_TICK_MS: z.coerce.number().int().min(0).default(200),
  /** How often the live stream looks for new bets and chat events, in ms. 0 disables the timer (tests drive it by hand). */
  LIVE_TICK_MS: z.coerce.number().int().min(0).default(1000),
  /** Raika's demo bots in the live bets feed. Every bot row is labelled and none is ever stored or counted. */
  LIVE_BOTS: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  /** How often expired bonuses are swept, in ms. 0 disables the timer (tests). */
  BONUS_SWEEP_MS: z.coerce.number().int().min(0).default(60000),
  /** How often races, challenges and the raffle are opened, checked and paid, in ms. 0 disables the timer (tests drive it by hand). */
  COMPETE_TICK_MS: z.coerce.number().int().min(0).default(10_000),
  /** Run the ledger reconciliation when the last run is older than this, in ms. 0 disables the schedule. */
  RECONCILE_EVERY_MS: z.coerce.number().int().min(0).default(86_400_000),
  /** Manual adjustments worth at least this many US dollars need a second staff member's approval. */
  ADJUSTMENT_REVIEW_USD: z.coerce.number().min(0).default(250),
  /**
   * Who may use the sandbox tools (mailbox, approve own withdrawal, mine a block).
   * "machine": only requests from this computer, for local development.
   * "account": any signed-in player, limited to their own emails and withdrawals. Use this for a
   * public sandbox, where every request arrives through the local web proxy.
   */
  SANDBOX_TOOLS: z.enum(['machine', 'account']).default('machine'),
  COOKIE_SECURE: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
});
export type Env = z.infer<typeof EnvSchema>;

/** Hostnames of well-known mainnet RPC endpoints, refused outright. */
const MAINNET_RPC_PATTERNS = [/mainnet/i, /eth\.llamarpc/i, /cloudflare-eth/i, /polygon-rpc\.com/i, /api\.mainnet-beta\.solana/i];

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  if (source.PLATFORM_MODE === REAL_MONEY_MODE) {
    const rest = EnvSchema.partial().safeParse({ ...source, PLATFORM_MODE: 'sandbox' });
    const blockers = realMoneyBlockers(rest.success ? rest.data : {});
    throw new Error(`Real-money mode refuses to start. PLATFORM_MODE must be "sandbox".\n${blockers.map((b) => `  - ${b.message}`).join('\n')}`);
  }
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment:\n${issues}`);
  }
  if (Boolean(parsed.data.SIGNER_URL) !== Boolean(parsed.data.SIGNER_SECRET)) throw new Error('Invalid environment:\n  Set SIGNER_URL and SIGNER_SECRET together, or neither.');
  if (parsed.data.SIGNER_URL && !parsed.data.SEPOLIA_XPUB) throw new Error('Invalid environment:\n  SIGNER_URL needs SEPOLIA_XPUB: withdrawals on Sepolia are limited to what arrived there.');
  for (const [key, value] of Object.entries(parsed.data)) {
    if (key.endsWith('_RPC') && typeof value === 'string' && MAINNET_RPC_PATTERNS.some((p) => p.test(value))) {
      throw new Error(`${key} points at a mainnet endpoint. Only testnets are allowed in sandbox mode.`);
    }
  }
  return parsed.data;
}

export const ENV = Symbol('ENV');
