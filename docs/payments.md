# Payments

Deposits and withdrawals work end to end on **Ethereum Sepolia**, a public test network, for ETH and Circle's test USDC. Coins there have no value. Real money is locked; see "The real-money lock" below and `docs/go-live.md`.

## How money moves

**Deposit.** Each player gets their own address, derived from an extended public key (`SEPOLIA_XPUB`). The watcher finds ETH and USDC transfers to it, waits for 12 confirmations, checks the receipt and credits the ledger once. A deposit is **held** instead of credited when the account is restricted, the country is not allowed or has no rule, the identity level is too low, the player is on a break, a deposit limit is exceeded, or deposits are paused. Staff release held deposits on the Payments page with a note.

**Withdrawal.**

1. The player needs a verified identity, two-factor authentication and coins that came from outside. Faucet coins cannot leave.
2. Large amounts, new accounts, recent security changes, first-time addresses, a high 24-hour total or a different country send the request to review. Staff cannot approve their own.
3. The API records the payout with its nonce and asks the signer for a signature. The signed transaction is stored before it is sent, so a crash or a lost reply can only resend the same transaction, never pay twice.
4. A transaction that is stuck for 10 minutes is replaced with a higher fee and the same nonce.
5. After the confirmations, the receipt decides. Success closes the withdrawal. Failure returns the amount and the fee to the player. When the outcome is unknown, the coins stay locked and staff see it.

**Signer** (`apps/signer`). A separate process that holds the testnet hot-wallet key. It listens on loopback only, checks an HMAC on each request, knows only Sepolia, signs only ETH and USDC transfers, and has its own per-transaction and daily limits that the API cannot raise. The API never sees the key.

**Safety checks.** Reconciliation compares the ledger with the chain: recent deposits and withdrawals exist with the same amounts, and nothing left the hot wallet that Raika did not record. A mismatch pauses withdrawals. Only staff can resume them.

## Turning it on

Use a new wallet that has only ever held test coins.

1. API `.env`: `SEPOLIA_XPUB` (extended public key at `m/44'/60'/0'/0`), `SIGNER_URL=http://127.0.0.1:4100`, `SIGNER_SECRET` (`openssl rand -hex 32`).
2. `apps/signer/.env` from its `.env.example`: a new testnet private key and the same `SIGNER_SECRET`. The two files should belong to different system users.
3. Start the signer: `pnpm --filter @nocta/signer build && pnpm --filter @nocta/signer start`.
4. Send Sepolia ETH and test USDC from a public faucet to the hot-wallet address shown on the console's Payments page.
5. On the Jurisdictions page, allow the countries that may deposit. A country without a rule cannot deposit from outside.

## Provider or own custody

**Recommendation: a licensed payment provider first, own custody later if volume justifies it.** Checked on 2026-12-23; terms change, so confirm them before signing.

| | Payment provider | Own custody |
| --- | --- | --- |
| Who holds keys and coins | The provider | Raika, with a custody platform |
| Cost | CoinGate lists 1% for [gaming platforms](https://coingate.com/solutions/igaming) | Fireblocks lists [$999 a month for up to 6 months, then from $36,000 a year](https://www.fireblocks.com/pricing) |
| Work left for Raika | Adapter, contract, operator checks | Key ceremonies, sweeping, transaction screening, Travel Rule, incident response, possibly its own crypto licence |

Ask **CoinGate** first. It says it is authorised in Lithuania under MiCA, and it offers [an address per customer](https://coingate.com/payment-channels), payouts and [a sandbox](https://developer.coingate.com/reference/environments.md). Its site does not say which gambling licence it accepts. [BVNK](https://www.bvnk.com/eu/gaming) serves gaming too but asks for at least $500,000 a month and six months of trading.

What the owner has to provide:

- a company with a gambling licence that covers online play on this website, and its issuer and number
- a signed contract with the provider, and a sandbox API token before the adapter is built
- a real identity-check vendor and an AML officer (gates in `docs/go-live.md`)

The provider adapter is not built. It needs a sandbox token to be tested against.

## The real-money lock

`PLATFORM_MODE` accepts only `sandbox`. Any attempt at `real` stops the API with a list of what is missing: licence issuer and number, provider contract, demo bots off, location checks, secure cookies, and the fact that this build has no mainnet payments, no licence notice and no real identity checks. Filling in the settings does not remove the last item, so the lock can only be opened by a reviewed code change. The console shows the same list under Go-live readiness.

## Not covered

- Coins stay in the players' deposit addresses. Moving them to the hot wallet is done by hand from the wallet behind the xpub.
- ETH sent by a smart contract (an internal transfer) is not detected.
- Location is checked only when `GEO_COUNTRY_HEADER` names a header that the edge always overwrites. Otherwise the country is what the player typed.
- Identity checks are still the sandbox mock.
- Bitcoin, Solana and USDT exist only on the simulated chain.

## How it was tested

- `apps/signer/test`, `apps/api/test/payments.test.ts` and `apps/api/test/sepolia.test.ts` cover lost replies, restarts, reorganisations, stuck and failed transactions, limits, holds and foreign use of the hot wallet.
- One run of the whole path through the web pages against a local Ethereum node with Sepolia's chain id and the code of the real USDC contract copied from Sepolia. It has not been run on public Sepolia, which needs a funded test wallet.
