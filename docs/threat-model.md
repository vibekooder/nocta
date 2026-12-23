# Nocta threat model (Phase 1)

Status: draft, 2026-12-19. Scope: the sandbox build. Reviewed again at the end of every phase and before any real-money step.

## Assets

| Asset | Why it matters |
| --- | --- |
| Player balances (ledger) | Direct financial loss and trust |
| House bankroll | Insolvency |
| Server seeds (active) | Knowing one predicts every outcome on that seed pair |
| Signing keys (custody) | Theft of all hot-wallet funds |
| Personal data and KYC documents | Regulatory exposure, identity theft |
| Admin accounts | Full control of users and funds |
| Audit log | Evidence for regulators and disputes |

## Trust boundaries

1. Browser to edge: everything from the client is untrusted, including amounts, outcomes, limits and timestamps.
2. Edge to API: authenticated by session cookie; the API re-validates every field.
3. API to PostgreSQL: the only writer of balances is the ledger, through the database triggers in `packages/db/migrations`.
4. Worker to chain: testnets or the simulated chain only; mainnet chain ids and RPC hosts are refused at boot.
5. Admin console to API: separate app, admin 2FA required, every sensitive action written to the hash-chained audit log.

## Threats and controls (STRIDE)

| # | Category | Threat | Control | Verified by |
| --- | --- | --- | --- | --- |
| S1 | Spoofing | Account takeover by credential stuffing | Argon2id, breached-password check, TOTP 2FA, rate limits per IP and account, new-device emails | Auth tests (Phase 2) |
| S2 | Spoofing | Session theft | httpOnly, Secure, SameSite=Lax cookies; sessions stored hashed; device list with revoke | Auth tests (Phase 2) |
| T1 | Tampering | Client sends forged amount, outcome or balance | Server computes everything; Zod validation on every DTO; client sends intents only | API tests |
| T2 | Tampering | Ledger edited to hide a movement | Append-only triggers on ledger tables; reversals only; nightly re-derivation of balances | `packages/db/test/ledger.test.ts` |
| T3 | Tampering | Outcome manipulated or predicted | CSPRNG server seed, hash committed before play, encrypted at rest, revealed only after rotation | `packages/fair/test/fair.test.ts` |
| R1 | Repudiation | Admin denies an action | Hash-chained, append-only audit log | Ledger/audit tests |
| I1 | Disclosure | Seed or key leak via logs or API | Secrets never logged; keys held by KMS or custody provider, never in app env or frontend | Gitleaks in CI, code review |
| I2 | Disclosure | KYC document exposure | Private bucket, short-lived signed URLs, column encryption for PII | Phase 2 tests |
| D1 | Denial of service | Request floods | Edge WAF, Redis-backed rate limits, WebSocket quotas | API rate-limit test |
| E1 | Elevation | Support agent performs finance actions | RBAC with least privilege; four-eyes approval for large adjustments and withdrawals | RBAC tests (Phase 6), four-eyes tests (Phase 7) |
| F1 | Fraud | Double spend through parallel requests | Row locks, `CHECK (balance >= 0)`, idempotency keys, daily ledger reconciliation | 100-way concurrency tests (`apps/api/test/hardening.test.ts`) |
| F2 | Fraud | Bonus and affiliate abuse | Device and IP clustering, velocity rules, self-referral detection | Phase 5 tests |
| F3 | Fraud | Withdrawal to attacker address after takeover | 2FA on withdrawal, manual review of first-time addresses, recent security changes and large amounts | Phase 3 tests, `apps/api/test/payments.test.ts` |
| F4 | Fraud | Paying a withdrawal twice after a crash or lost reply | One payout per withdrawal, one per nonce, signed transaction stored before it is sent, coins stay locked while the outcome is unknown | `apps/api/test/payments.test.ts` |
| F5 | Fraud | A compromised API drains the hot wallet | Separate signer process with its own limits and journal, Sepolia only, HMAC on every request | `apps/signer/test/signer.test.ts` |
| F6 | Fraud | Hot-wallet key used outside Raika | Reconciliation compares the wallet's nonce with recorded payouts and pauses withdrawals | `apps/api/test/payments.test.ts` |

## Security testing plan

- Every pull request: typecheck, unit and integration tests, Gitleaks secret scan.
- Phase 3 onward: property tests on ledger postings, concurrency tests on every money path.
- Phase 7 (done, see `docs/security-report.md`): Semgrep SAST, OWASP ZAP baseline, dependency audit in CI; load tests; 100-way concurrency tests; ledger reconciliation. External penetration test is still open.
- Before any real-money step: custody and key-management review, licensing and legal sign-off.
