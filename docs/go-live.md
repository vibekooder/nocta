# Phase 8: go-live readiness

Date: 2026-12-21. This build still has **no real-money code path** (checked again 2026-12-23). Phase 8 builds what a real-money launch needs around the money, and records the outside approvals that must come first. Turning real money on is a separate, reviewed release, not a setting.

## Why nothing here can switch real money on

- `PLATFORM_MODE` accepts only `sandbox`. The API refuses to start with any other value (test: `sandbox-only guarantee` in `apps/api/test/compliance.test.ts`).
- The `network` table rejects rows that are not testnets (`is_testnet` CHECK). Mainnet RPC URLs are refused at start-up, and the Sepolia watcher refuses a node that answers any chain id other than 11155111.
- The API holds no private keys. A separate signer (`apps/signer`) holds one **testnet** key and can sign only for Sepolia.
- `PLATFORM_MODE=real` stops the API with a list of what is missing. The list always includes that this build has no mainnet payments, licence notice or real identity checks, so settings alone cannot unlock it (`apps/api/src/config/real-money.ts`).

## What Phase 8 adds

| Piece | Where | What it does |
| --- | --- | --- |
| Go-live gates | Console: Go-live readiness. Table `compliance_gate`. | Ten approvals with an owner each. A gate can be marked met only with evidence (a document, certificate or report reference). Every change is in the audit log. |
| Jurisdiction rules | Console: Jurisdictions. Table `jurisdiction_rule`. | Allow or block a country, set its minimum age and the KYC tier needed to deposit and withdraw. A blocked player cannot bet, deposit or get a deposit address, but can still withdraw. |
| Regulator reports | Console: Reports. `GET /v1/admin/reports/:kind` | CSV exports: daily GGR per currency, transactions at or above a USD threshold, self-exclusions, responsible-gambling limits. Up to 366 days per export. Cells that start with `=`, `+`, `-` or `@` are escaped so spreadsheets do not run them. |
| Sepolia deposits (watch-only) | `apps/api/src/chain/`. Env `SEPOLIA_XPUB`. | Real testnet deposits end to end: address derivation, block scanning, confirmations, reorg handling, ledger credit. See below. |
| Testnet watcher status | Console: Go-live readiness | Last block scanned and last error. |

## Sepolia watch-only deposits

1. Create a wallet you control (any BIP-39 wallet) and export the **extended public key** at `m/44'/60'/0'/0`. Set it as `SEPOLIA_XPUB`. Never put the mnemonic or an `xprv` on the server; the API refuses keys that can sign.
2. On start-up the API enables ETH on Ethereum Sepolia for deposits only. Each player gets their own address (`deposit_address.derivation_index`, from a sequence; indexes are never reused).
3. Every `SEPOLIA_POLL_MS` (default 15 s) one API instance (Redis lock) scans up to 25 new blocks for plain ETH transfers to player addresses. It stores each one with its block number and hash. The scan position is kept in `chain_cursor`. If the last scanned block was replaced, it steps back 12 blocks and rescans.
4. When a deposit has 12 confirmations, the watcher checks the transaction receipt. It credits the deposit only if the receipt succeeded and sits in the same block that was recorded. Otherwise the deposit is marked `dropped`; if the transaction is mined again later, the rescan brings it back.
5. The credit is one ledger posting from the `chain_clearing` house account, so reconciliation covers it. The database allows each chain output to be credited once.

Test USDC, held deposits and Sepolia withdrawals were added later; `docs/payments.md` describes them. The funds in the deposit addresses stay in the wallet that owns the xpub. Sweeping is not built.

Not covered yet: Bitcoin signet and Solana devnet.

Tests: `apps/api/test/sepolia.test.ts` runs the watcher against an in-memory chain: address derivation against the standard test vector, 12-confirmation credit, no double credit under concurrent polls, a reorged transaction dropped, dust ignored, no faucet on Sepolia, blocked jurisdictions, wrong chain id refused, and the ledger reconciles afterwards.

## The gates

| Gate | Owner | What "met" means |
| --- | --- | --- |
| Gambling licence | Founder, legal counsel | A licence for online casino games, covering crypto payments, in each target market. |
| Target jurisdictions | Founder, legal counsel | The list of allowed and blocked countries, entered on the Jurisdictions page. |
| AML programme | MLRO | Written AML/CTF policy, a named MLRO, transaction monitoring rules, sanctions screening, suspicious-activity reporting. |
| KYC provider | Compliance | A contract with a real KYC vendor replacing the sandbox mock, with document and liveness checks. |
| Custody and payments | Founder, finance | A licensed custodian or audited in-house custody (HSM/MPC), plus the payment-provider approvals. |
| RNG certification | Testing lab | Certification of the provably fair engine and game maths by an accredited lab. |
| Penetration test | Outside security firm | A pentest with every high finding fixed and retested. |
| Key and secrets review | Security | Production secrets in a vault, key rotation, no shared credentials. |
| Safer gambling | Compliance | Limits, breaks, self-exclusion and reality checks reviewed against the regulator's rules; links to national self-exclusion schemes. |
| Legal sign-off | Legal counsel | Terms, privacy policy, bonus terms and marketing reviewed for each market. |

When every gate is met, the real-money release still needs: mainnet adapters behind custody, removal of the faucet and sandbox tools, `PLATFORM_MODE` values added in a reviewed change, and a fresh security review of that diff.

## Still open

- Target jurisdictions have not been chosen; the gates are all `not_started`.
- The first super admin is waiting for the owner's account to be registered with 2FA.
