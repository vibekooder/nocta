# Nocta

A premium, provably fair crypto casino platform, built **sandbox-only**. Demo funds, testnets and simulated chains; there is no real-money code path in this build.

## What is here (Phases 1 to 4)

| Path | What it is |
| --- | --- |
| `apps/web` | Next.js 16 player app: accounts and security settings, sandbox wallet, nine playable games, bet history, seed management and verifier, responsible-gambling limits and reality checks |
| `apps/api` | NestJS 12 API: auth, wallet and ledger, game engine (`/v1/games`), seeds, shared Crash room, responsible gambling (`/v1/rg`). Every endpoint is documented at `/docs` |
| `packages/fair` | Provably fair maths for all games, shared by server and the public verifier |
| `packages/db` | PostgreSQL schema as plain SQL migrations, migration runner, ledger invariant tests |
| `packages/ui` | Design tokens (Tailwind v4 theme) and React components |
| `docs/threat-model.md` | Threat model and security testing plan |

## Run it on localhost

Requirements: Node 22+, pnpm 10 (`corepack enable`), and Docker Desktop (or your own PostgreSQL 16 and Redis 7).

```bash
cp .env.example .env
pnpm install
pnpm db:up          # starts PostgreSQL and Redis in Docker
pnpm build
pnpm db:migrate     # applies packages/db/migrations
pnpm dev            # web on http://localhost:3000, API on http://localhost:4000
```

API docs: http://localhost:4000/docs

## Tests

```bash
pnpm test           # needs PostgreSQL and Redis running (pnpm db:up)
```

API tests create and reset their own database, `nocta_api_test`, on the same server, so they never touch dev data.

## Sandbox guardrails

- `PLATFORM_MODE` accepts only `sandbox`; the API refuses to boot otherwise.
- Mainnet RPC endpoints are refused at boot, and the `network` table rejects non-testnet rows.
- Sandbox currencies display as tBTC, tETH, tUSDT, tUSDC, tSOL, and every page shows a demo-funds banner.
- Every bet is settled on the server from the player's committed seed pair; stakes and payouts are ledger postings in the same database transaction.
- Responsible-gambling limits and breaks are checked by the API before every bet and sandbox deposit.
- Ledger tables are append-only and every transaction must balance to zero, enforced by PostgreSQL.
