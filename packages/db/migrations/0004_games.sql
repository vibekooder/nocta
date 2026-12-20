-- Phase 4: games, provably fair seed pairs, shared crash rounds, responsible-gambling settings.
-- Stakes and payouts are ledger postings (kinds 'bet' and 'payout'); rows here describe the rounds.

CREATE TABLE game (
  code            text PRIMARY KEY,
  name            text NOT NULL,
  kind            text NOT NULL CHECK (kind IN ('instant', 'multistep', 'shared')),
  house_edge      numeric(6,5) NOT NULL CHECK (house_edge >= 0 AND house_edge < 0.2),
  enabled         boolean NOT NULL DEFAULT true,
  sort_order      smallint NOT NULL DEFAULT 0
);

INSERT INTO game (code, name, kind, house_edge, sort_order) VALUES
  ('dice',      'Dice',      'instant',   0.01,    1),
  ('crash',     'Crash',     'shared',    0.01,    2),
  ('mines',     'Mines',     'multistep', 0.01,    3),
  ('plinko',    'Plinko',    'instant',   0.01,    4),
  ('limbo',     'Limbo',     'instant',   0.01,    5),
  ('blackjack', 'Blackjack', 'multistep', 0.00500, 6),  -- informational: the edge comes from the rules
  ('roulette',  'Roulette',  'instant',   0.02703, 7),  -- single zero, 1/37
  ('coinflip',  'Coinflip',  'instant',   0.01,    8),
  ('baccarat',  'Baccarat',  'instant',   0.01060, 9);  -- banker bet; player 1.24%, tie 14.4%

-- Per-currency stake limits, shared by every game. max_payout caps a single round's return.
CREATE TABLE bet_limit (
  currency_code   text PRIMARY KEY REFERENCES currency(code),
  min_bet         numeric(38,0) NOT NULL CHECK (min_bet > 0),
  max_bet         numeric(38,0) NOT NULL,
  max_payout      numeric(38,0) NOT NULL,
  CHECK (max_bet >= min_bet AND max_payout >= max_bet)
);
INSERT INTO bet_limit (currency_code, min_bet, max_bet, max_payout) VALUES
  ('BTC',  1000,                 10000000,                100000000),               -- 0.00001 .. 0.1, max win 1
  ('ETH',  100000000000000,      1000000000000000000,     10000000000000000000),    -- 0.0001 .. 1, max win 10
  ('SOL',  10000000,             100000000000,            1000000000000),           -- 0.01 .. 100, max win 1,000
  ('USDT', 100000,               1000000000,              10000000000),             -- 0.1 .. 1,000, max win 10,000
  ('USDC', 100000,               1000000000,              10000000000);

-- One active seed pair per user. The server seed is encrypted until it is revealed by rotation.
CREATE TABLE seed_pair (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  server_seed_enc bytea NOT NULL,
  server_seed_hash text NOT NULL CHECK (server_seed_hash ~ '^[0-9a-f]{64}$'),
  client_seed     text NOT NULL CHECK (length(client_seed) BETWEEN 1 AND 64),
  nonce           integer NOT NULL DEFAULT 0 CHECK (nonce >= 0),  -- next nonce to use
  revealed_seed   text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  revealed_at     timestamptz,
  CHECK ((revealed_at IS NULL) = (revealed_seed IS NULL))
);
CREATE UNIQUE INDEX seed_pair_one_active ON seed_pair (user_id) WHERE revealed_at IS NULL;
CREATE INDEX seed_pair_user ON seed_pair (user_id, created_at DESC);

-- Shared crash rounds come from a pre-committed hash chain.
CREATE TABLE crash_chain (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  terminal_seed_enc bytea NOT NULL,
  commitment      text NOT NULL,     -- sha256 of the first round's seed, published before play
  salt            text NOT NULL,     -- public, fixed before the first round
  length          integer NOT NULL CHECK (length > 0),
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE crash_round (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chain_id        uuid NOT NULL REFERENCES crash_chain(id),
  round_index     integer NOT NULL CHECK (round_index >= 0),
  status          text NOT NULL DEFAULT 'betting' CHECK (status IN ('betting', 'running', 'crashed')),
  crash_point     numeric(14,2) NOT NULL CHECK (crash_point >= 1),  -- hidden from clients until crashed
  seed_enc        bytea NOT NULL,
  revealed_seed   text,
  betting_ends_at timestamptz NOT NULL,
  started_at      timestamptz,
  crashed_at      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (chain_id, round_index),
  CHECK ((status = 'crashed') = (revealed_seed IS NOT NULL))
);
CREATE UNIQUE INDEX crash_round_one_open ON crash_round ((true)) WHERE status <> 'crashed';

CREATE TABLE game_round (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES app_user(id),
  game_code       text NOT NULL REFERENCES game(code),
  currency_code   text NOT NULL REFERENCES currency(code),
  seed_pair_id    uuid REFERENCES seed_pair(id),
  nonce           integer,
  crash_round_id  uuid REFERENCES crash_round(id),
  stake           numeric(38,0) NOT NULL CHECK (stake > 0),
  payout          numeric(38,0) NOT NULL DEFAULT 0 CHECK (payout >= 0),
  multiplier      numeric(14,4),
  status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'settled')),
  params          jsonb NOT NULL DEFAULT '{}',
  state           jsonb NOT NULL DEFAULT '{}',   -- multistep games: actions taken so far
  outcome         jsonb,
  house_edge      numeric(6,5) NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  settled_at      timestamptz,
  CHECK ((game_code = 'crash') = (crash_round_id IS NOT NULL)),
  CHECK ((game_code = 'crash') = (seed_pair_id IS NULL)),
  CHECK ((seed_pair_id IS NULL) = (nonce IS NULL)),
  CHECK ((status = 'settled') = (settled_at IS NOT NULL))
);
CREATE UNIQUE INDEX game_round_nonce ON game_round (seed_pair_id, nonce) WHERE seed_pair_id IS NOT NULL;
CREATE UNIQUE INDEX game_round_crash_once ON game_round (crash_round_id, user_id) WHERE crash_round_id IS NOT NULL;
CREATE UNIQUE INDEX game_round_one_active ON game_round (user_id, game_code) WHERE status = 'active' AND game_code <> 'crash';
CREATE INDEX game_round_user ON game_round (user_id, created_at DESC);
CREATE INDEX game_round_crash ON game_round (crash_round_id) WHERE crash_round_id IS NOT NULL;

CREATE TABLE round_action (
  id              bigserial PRIMARY KEY,
  round_id        uuid NOT NULL REFERENCES game_round(id),
  action          text NOT NULL,
  payload         jsonb NOT NULL DEFAULT '{}',
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX round_action_round ON round_action (round_id, id);
CREATE TRIGGER round_action_immutable BEFORE UPDATE OR DELETE ON round_action
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();

-- Responsible gambling. A NULL amount is a scheduled removal of the limit.
ALTER TABLE rg_limit ALTER COLUMN amount DROP NOT NULL;
CREATE TABLE rg_setting (
  user_id         uuid PRIMARY KEY REFERENCES app_user(id) ON DELETE CASCADE,
  reality_check_minutes integer CHECK (reality_check_minutes IN (15, 30, 60, 120)),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
