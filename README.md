# Raika (raika.wtf)

A premium, provably fair crypto casino platform, built **sandbox-only**. Demo funds, testnets and simulated chains; there is no real-money code path in this build.

## What is here (Phases 1 to 8)

| Path | What it is |
| --- | --- |
| `apps/web` | Next.js 16 player app: accounts and security settings, sandbox wallet, 36 playable games (ten of them slots) with auto bet and hotkeys, races, challenges and a weekly raffle, bet history, seed management and verifier, responsible-gambling limits and reality checks, VIP and rewards, promotions, affiliate dashboard, help centre (`/help`) and support tickets (`/support`) |
| `apps/admin` | Next.js staff console on port 3002: overview, players (status, notes, KYC tier, balance adjustments), withdrawal review, risk flags, promotions, games and bet limits, support tickets, help articles, audit log with chain check, staff roles, adjustment approvals, payments (pause switches, held deposits, hot wallet), reconciliation, regulator reports, jurisdiction rules, go-live readiness |
| `apps/signer` | Testnet signer: a separate process that holds the Sepolia hot-wallet key and enforces its own limits |
| `apps/api` | NestJS 12 API: auth, wallet and ledger, game engine (`/v1/games`), seeds, shared Crash room, responsible gambling (`/v1/rg`), VIP rewards, bonuses and affiliates (`/v1/rewards`, `/v1/bonuses`, `/v1/affiliate`), support (`/v1/help`, `/v1/support`) and the admin API (`/v1/admin`). Every endpoint is documented at `/docs` |
| `packages/fair` | Provably fair maths for all games, shared by server and the public verifier |
| `packages/db` | PostgreSQL schema as plain SQL migrations, migration runner, ledger invariant tests |
| `packages/ui` | Design tokens (Tailwind v4 theme) and React components |
| `docs/threat-model.md` | Threat model and security testing plan |
| `docs/security-report.md` | Phase 7 results: scans, load test, concurrency tests, reconciliation |
| `docs/go-live.md` | Phase 8: what stands between this sandbox and a real-money launch, and what is already in place |

## Run it on localhost

Requirements: Node 22+, pnpm 10 (`corepack enable`), and Docker Desktop (or your own PostgreSQL 16 and Redis 7).

```bash
cp .env.example .env
pnpm install
pnpm db:up          # starts PostgreSQL and Redis in Docker
pnpm build
pnpm db:migrate     # applies packages/db/migrations
pnpm dev            # web on :3000, admin on :3002, API on :4000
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

## Slots and the newer originals

The rules live in `packages/fair` (`storm.ts`, `ember.ts`, `abyss.ts`, `market.ts`, `yarn.ts`, `catwalk.ts`, `temple.ts`, `haul.ts`, `ways.ts`, `triple.ts`, `keno.ts`, `quick.ts`, `ladder.ts`, `poker.ts`) as pure functions of the seed pair, so the API settles them and the verifier replays them from the same code.

- **Midnight Market** (6x5, pays anywhere, tumbles, lantern multipliers, free spins), **Yarn Burst** (7x7 clusters, rising chain) and **Cat Walk** (ten lines, walking wild). **Cat Temple** (growing symbol in free spins), **Golden Haul** (coins that lock and respin), **Rooftop Ways** (1,024 ways) and **Triple Paw** (three reels) follow the same pattern. Names, rules, pays and art are Raika's own.
- **Showpiece slots:** **Stormclaw** (6x5, pays anywhere, lightning makes multiplier orbs), **Ember Wyrm** (4,096 ways, burning wild reels) and **Abyss Eight** (7x7 clusters, cells that double). They are drawn on a WebGL2 canvas by `apps/web/components/epic`: `gl.ts` and `shaders.ts` draw, `stage.ts` runs the board, particles and camera, and each game's `*-stage.ts` adds its character. The browser only plays back the round the server settled. Without WebGL2 the result shows without animation, and reduced motion jumps to the end.
- **Slot returns are simulated, not derived.** After changing a weight or a pay, simulate at least 10 million rounds, keep the return near 96%, and update `game.house_edge` if it moves. The unit test only catches large shifts.
- **Buying free spins** charges the full price as the stake, so limits, rakeback and wagering count what was really paid.
- **Slot ceiling:** `game.max_payout_factor` lets a slot round pay up to 10 times the currency's maximum win. Bets whose top prize would pass that are refused, so no slot win is cut short.
- **One-tap games** (Cat Race, Crates, Gems, Lucky Scratch, Big Six, Sic Bo, Cat vs Dog) are paytables in `quick.ts` behind `/v1/games/quick/:game/bet`. Tests add up every outcome to check the return exactly.
- **Video Poker** is jacks or better with one draw. Its shown return assumes perfect play.
- **Hilo, Towers, Street Cat, Balloon, Snake Alley, Paw Paper Scissors and Fish Cups** share one start, step and cash-out API (`/v1/games/ladder/:game`). A step carries the number of moves already made, so a double tap cannot move twice.

## Rewards (Phase 5)

- **VIP tiers** rise with lifetime wagered volume in USD equivalent, using fixed sandbox reference rates (`currency.usd_rate`). Bronze, Silver, Gold, Platinum, Diamond.
- **Rakeback** pays the tier's share of the house edge on bets since the last claim; **cashback** pays the tier's share of net losses over the last 7 days; **level-up rewards** are paid once per tier in USDT. All are recomputed on the server at claim time and posted from `promotions_expense`.
- **Blackjack** has split (once), double after split and insurance; rounds from before rule set 2 still verify with `rules: 1`.
- **Crash** pushes every room change over `/v1/live/stream`. The page polls only while the stream is down.
- **Races, challenges and the raffle** (`compete/`) run on a timer (`COMPETE_TICK_MS`, default 10 s, 0 turns it off). Periods are UTC days and weeks from Monday. Places come from settled rounds, prizes are one ledger posting from `promotions_expense` plus a `reward_claim` each, and the raffle seed is committed when it opens and revealed at the draw. Staff set prizes on the admin console's Races & raffle page; changes count from the next period.
- **Bonuses** sit in a separate `user_bonus` balance and move to available only after weighted wagering (table games count 10%). They expire, can be forfeited, are limited to one per account and one per device, and are blocked during a responsible-gambling break. The exact terms accepted are stored with each grant.
- **Affiliates** earn 25% of lifetime net gaming revenue (GGR minus rewards and completed bonuses) from players who signed up through their `/r/<code>` link, so negative months carry over. Self-referral from the same device is refused; the same IP is flagged in `fraud_flag`.
- Known limits: wager totals are computed live from `game_round` (fine for the sandbox; a daily rollup table comes with hardening in Phase 7), and promotions are seeded by migration until the admin panel in Phase 6.
- Ledger tables are append-only and every transaction must balance to zero, enforced by PostgreSQL.

## Admin console (Phase 6)

Staff are normal Raika accounts that hold one or more roles (`super_admin`, `finance`, `risk`, `support`, `marketing`, `analyst`). Admin sign-in is separate from the player session: it needs password plus a 2FA code every time, uses its own cookie (`raika_admin`, SameSite strict), ends after 30 idle minutes or 12 hours, and only accepts requests from `ADMIN_ORIGIN` (default `http://localhost:3002`).

Give the first staff member a role from the command line (they must turn on 2FA in their player settings before they can sign in):

```bash
cd apps/api && set -a && . ../../.env && set +a
node dist/cli/grant-role.js you@example.com super_admin
```

After that, roles are managed on the Staff page. Every admin action is written to the hash-chained audit log inside the same transaction; the Audit page can recompute the chain. A staff member cannot approve their own withdrawal, adjust their own balance, change their own status or remove their own `super_admin`.

## Hardening (Phase 7)

- **Ledger reconciliation** recomputes every balance from the ledger and checks seven invariants once a day (`RECONCILE_EVERY_MS`), or on demand from the console's Reconciliation page.
- **Four-eyes adjustments:** manual adjustments worth `ADJUSTMENT_REVIEW_USD` (default $250) or more wait under Adjustment approvals until a second staff member approves them.
- **Security CI** (`.github/workflows/security.yml`): dependency audit, Semgrep and an OWASP ZAP baseline scan on every push and weekly.

## Live bets and chat

- **One stream per page:** `GET /v1/live/stream` (server-sent events) carries settled bets, chat, all-time totals and the online count. `GET /v1/live` returns the same snapshot as JSON. The stream works through the Next.js proxy and nginx without extra settings.
- **Real bets only from the database:** the feed reads committed rounds from `game_round`. Player names are masked, and slot rounds appear 6 seconds late so a running animation is not spoiled.
- **House cats** (`apps/api/src/live/bots.ts`, `cats.ts`) are automated. They play demo rounds in the feed, going silent when players are busy, and chat: small talk, facts from real totals, a welcome when someone says hello, and a straight answer when someone asks if they are bots. They never claim a win or push anyone to play. Every row and message has `bot: true` / `kind: 'bot'` and shows the cat icon, which the feed and chat headers explain at all times. Keep both: without them, players cannot tell who is real. They have no account and no ledger entries, so they are never in totals, big wins, the online count or any report. `LIVE_BOTS=false` turns them off.
- **Online count** is real, and the site shows it only from 5 people up (`SHOW_ONLINE_FROM`).
- **Chat** needs a verified email and a username. Links are refused, messages are rate limited, and it is paused during a responsible-gambling break. The announcer, Raika, has the same icon and posts real wins of 20x or more and Crash rounds past 25x, and runs a word puzzle without a prize.
- **Moderation** is the console's Live chat page (`support.manage`): remove a message or mute a player. Both are audited. Messages are deleted after 30 days.

## Go-live readiness (Phase 8)

Real money stays off. Phase 8 builds what a launch needs around the money, and tracks the outside approvals. Details in [`docs/go-live.md`](docs/go-live.md).

- **Go-live gates** (console: Go-live readiness): licence, jurisdictions, AML programme, KYC vendor, custody, RNG certification, pentest, key review, safer gambling and legal sign-off, each with an owner and evidence.
- **Jurisdiction rules** (console: Jurisdictions): block a country, set its minimum age and KYC tiers. Players in a blocked country cannot play or deposit, but can still withdraw.
- **Regulator reports** (console: Reports): daily GGR, large transactions, self-exclusions and RG limits as CSV.
- **Sepolia testnet deposits and withdrawals:** ETH and test USDC, with a separate signer for withdrawals. Setup, limits and the provider recommendation are in `docs/payments.md`.

## Brand

Raika's mark is the face of a white cat with ginger patches (`packages/ui/src/logo.tsx`, `apps/web/public/icon.svg`). The UI uses a deep navy canvas, ginger orange (`#FF8A1F`) as the action colour, Unbounded for display type and Inter for body text. Game tiles, icons and the hero cat are original 3D renders in `apps/web/public/art`, modelled in code in `tools/art/scenes.js`; change a scene and run `tools/art/render.mjs` to regenerate them. Internal package names (`@nocta/*`), cookies, headers and database names keep the original `nocta` prefix so existing sessions and environments keep working.

## Public sandbox at raika.talutech.ee

Runs on the talutech VPS (nginx + Let's Encrypt in front, systemd services `raika-api` on 127.0.0.1:4000, `raika-web` on 127.0.0.1:3200 and `raika-admin` on 127.0.0.1:3202, Postgres and Redis from apt, code in `/opt/raika/app` owned by user `raika`). The public `.env` sets `SANDBOX_TOOLS=account` (each player sees only their own sandbox mailbox) and `COOKIE_SECURE=true`. The VPS cannot pull this private repo, so updates go from a checkout on a machine with SSH access:

```bash
rsync -a --delete --exclude node_modules --exclude .next --exclude dist --exclude .turbo --exclude .env --exclude .git ./ root@VPS:/opt/raika/app/
ssh root@VPS "chown -R raika:raika /opt/raika/app && sudo -u raika -H bash -c 'cd /opt/raika/app && set -a && . ./.env && set +a && npx -y pnpm@10.28.0 install --frozen-lockfile && npx pnpm@10.28.0 build && npx pnpm@10.28.0 db:migrate' && systemctl restart raika-api raika-web raika-admin"
```

The admin console is not published through nginx. Reach it with an SSH tunnel: `ssh -L 3202:127.0.0.1:3202 root@VPS`, then open http://localhost:3202 (the VPS `.env` sets `ADMIN_ORIGIN=http://localhost:3202`).
