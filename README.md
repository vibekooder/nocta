# Nocta

A premium, provably fair crypto casino platform, built **sandbox-only**. Demo funds, testnets and simulated chains; there is no real-money code path in this build.

## What is here (Phase 1)

| Path | What it is |
| --- | --- |
| `apps/web` | Next.js 16 player app: app shell (sidebar, top bar, mobile bottom nav), homepage, casino, provably fair verifier, responsible gambling, design system |
| `apps/api` | NestJS 12 API: `/health`, `/v1/currencies`, `/v1/fair/verify`, OpenAPI docs at `/docs`, Redis rate limiting, sandbox-only environment guard |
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

## Sandbox guardrails

- `PLATFORM_MODE` accepts only `sandbox`; the API refuses to boot otherwise.
- Mainnet RPC endpoints are refused at boot, and the `network` table rejects non-testnet rows.
- Sandbox currencies display as tBTC, tETH, tUSDT, tUSDC, tSOL, and every page shows a demo-funds banner.
- Ledger tables are append-only and every transaction must balance to zero, enforced by PostgreSQL.
