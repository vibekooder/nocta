# Phase 7 security report

Date: 2026-12-21. Scope: the sandbox build (player site, staff console, API, database). Nothing here touches real money; `PLATFORM_MODE=sandbox` is the only mode that exists.

## Summary

| Area | Result |
| --- | --- |
| Automated tests | fair 31, db 11, api 80. All pass. |
| Concurrency (100-way) on every money path | No overspend, no double posting. Ledger reconciles afterwards. |
| Ledger reconciliation | 7 invariant checks. Runs daily and on demand. Failures go to the audit log. |
| Dependency audit (`pnpm audit`, all deps) | No known vulnerabilities. |
| SAST (Semgrep: JavaScript, TypeScript, secrets rules, 426 rules) | 1 real finding, fixed. 7 warnings reviewed as false positives. 480 informational (untranslated JSX text). |
| DAST (OWASP ZAP baseline) | Runs in CI on every push (`.github/workflows/security.yml`). |
| Load test (autocannon, 15 s per route, one API process) | See below. No errors. Ledger balanced after 2,263 bets in 15 s. |
| Insider controls | Four-eyes on manual adjustments of $250 or more (new), withdrawals and roles already four-eyes or self-blocked. |

## Changes made in Phase 7

1. **Four-eyes manual adjustments.** An adjustment worth `ADJUSTMENT_REVIEW_USD` (default $250) or more is stored as a pending `adjustment_request`. It posts nothing until a different staff member with `ledger.adjust` approves it. The requester and the player can never approve it (database `CHECK` and service check). A debit is re-checked against the player's balance at approval time. Concurrent approvals post exactly once (row lock; test fires 10 at once).
2. **Ledger reconciliation** (`apps/api/src/ops/reconciliation.service.ts`, table `reconciliation_run`, append-only). In one repeatable-read snapshot it checks:
   - every cached balance equals the sum of its entries;
   - every transaction sums to zero per currency and has at least two legs;
   - no negative balance where none is allowed;
   - every currency sums to zero across all accounts;
   - locked funds equal open withdrawals plus fees, per player;
   - each credited deposit was posted exactly once.

   It runs when the last run is older than `RECONCILE_EVERY_MS` (default 24 h; checked hourly, Redis lock so only one instance runs it). Staff can run it from the console. A failing run writes `reconciliation.failed` to the audit log and shows on the overview.
3. **AES-GCM tag length pinned** (Semgrep `gcm-no-tag-length`, the only ERROR finding). `decrypt` accepted whatever tag length was in the blob. A truncated tag makes forging ciphertext much easier. Encryption and decryption now fix `authTagLength: 16` and reject blobs shorter than IV + tag. Test: `encryption at rest` in `apps/api/test/hardening.test.ts`.
4. **Security CI** (`.github/workflows/security.yml`): `pnpm audit --audit-level high`, Semgrep (fails on ERROR), and an OWASP ZAP baseline scan of the running player site. It runs on every push, on pull requests and weekly.
5. **Concurrency tests** (`apps/api/test/hardening.test.ts`). Each case runs 100 requests at once unless noted:
   - dice bets on one balance;
   - withdrawals that only 9 can fit;
   - sandbox deposits sharing one idempotency key;
   - admin adjustments sharing one idempotency key;
   - 50 rakeback claims;
   - 50 bonus activations.

   Each test checks the exact final balance. A full reconciliation passes after all of them.

## Semgrep warnings reviewed (no change needed)

| Rule | Where | Why it's safe |
| --- | --- | --- |
| `no-replaceall` | admin games and risk pages | `String.replaceAll` is supported by every browser Next 16 targets. |
| `no-stringify-keys` | `lib/api.ts` in web and admin | These lines read error fields from the API response. Nothing user-controlled is used as an object key for writing. |
| `html-in-template-string` | `cli/grant-role.ts` | This is a terminal usage message, not HTML. |

## Load test (local, one API process, Postgres 16, 50 connections)

| Route | Throughput | p50 | p99 | Errors |
| --- | --- | --- | --- | --- |
| `GET /v1/games/feed` (public) | 1,528 req/s | 32 ms | 54 ms | 0 |
| `GET /v1/wallet` (signed in) | 1,444 req/s | 33 ms | 59 ms | 0 |
| `GET /v1/rewards` (VIP wager computed live) | 405 req/s | 122 ms | 158 ms | 0 |
| `POST /v1/games/dice/bet` (one player, 20 connections) | 151 req/s | 144 ms | 223 ms | 0 |

Bets from a single player are serialised on that player's balance row by design. That is the double-spend protection, so 151 bets/s is per player, not a site limit.

The live VIP wager sum is the slowest read but still well inside budget at sandbox scale. The daily rollup mentioned in Phase 5 is not needed yet. Revisit when `game_round` passes a few million rows.

## Still open before any real-money step (Phase 8 and beyond)

- External penetration test and a custody / key-management review (planned, needs outside parties).
- ZAP active scan against a dedicated staging host. CI runs the passive baseline only.
- Breached-password check (k-anonymity range API) and Turnstile on sign-up. Both need outside services that the sandbox does not call.
- Column-level encryption of PII beyond 2FA secrets. Real KYC documents only arrive with a real KYC vendor.
- Edge WAF in front of the public host. Today it is nginx with per-IP rate limits in the API.
