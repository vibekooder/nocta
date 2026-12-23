-- Daily and weekly races, weekly challenges and the weekly raffle. Every prize is a reward_claim
-- backed by a ledger posting from promotions_expense, so cost reports and the reconciliation
-- cover them like any other reward. Only stored rounds count; the house cats have none.

ALTER TABLE ledger_transaction DROP CONSTRAINT ledger_transaction_kind_check;
ALTER TABLE ledger_transaction ADD CONSTRAINT ledger_transaction_kind_check CHECK (kind IN (
  'faucet', 'deposit', 'withdrawal_lock', 'withdrawal_release', 'withdrawal_complete',
  'bet', 'payout', 'bonus', 'bonus_conversion', 'bonus_forfeit', 'cashback', 'rakeback', 'level_up',
  'affiliate_accrual', 'affiliate_commission', 'adjustment', 'reversal', 'race', 'challenge', 'raffle'));

ALTER TABLE reward_claim DROP CONSTRAINT reward_claim_kind_check;
ALTER TABLE reward_claim ADD CONSTRAINT reward_claim_kind_check
  CHECK (kind IN ('rakeback', 'cashback', 'level_up', 'race', 'challenge', 'raffle'));
ALTER TABLE reward_claim ADD COLUMN note text;

-- What the next race or raffle will offer. A running one keeps the prizes it started with.
CREATE TABLE competition_config (
  kind            text PRIMARY KEY CHECK (kind IN ('daily', 'weekly', 'raffle')),
  enabled         boolean NOT NULL DEFAULT true,
  prizes_usd      numeric(12,2)[] NOT NULL CHECK (cardinality(prizes_usd) BETWEEN 1 AND 50 AND 0 < ALL (prizes_usd)),
  ticket_usd      numeric(12,2) CHECK (ticket_usd > 0),
  CHECK ((kind = 'raffle') = (ticket_usd IS NOT NULL))
);
INSERT INTO competition_config (kind, prizes_usd, ticket_usd) VALUES
  ('daily',  '{200,100,60,40,30,20,15,15,10,10}', NULL),
  ('weekly', '{1000,500,300,200,150,100,75,75,50,50}', NULL),
  ('raffle', '{500,200,100,50,50,25,25,25,15,10}', 50);

CREATE TABLE race (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind            text NOT NULL CHECK (kind IN ('daily', 'weekly')),
  starts_at       timestamptz NOT NULL,
  ends_at         timestamptz NOT NULL,
  prizes_usd      numeric(12,2)[] NOT NULL,
  status          text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'settled')),
  settled_at      timestamptz,
  UNIQUE (kind, starts_at),
  CHECK (ends_at > starts_at),
  CHECK ((status = 'settled') = (settled_at IS NOT NULL))
);
CREATE INDEX race_open ON race (ends_at) WHERE status = 'open';

CREATE TABLE race_result (
  race_id         uuid NOT NULL REFERENCES race(id),
  place           smallint NOT NULL CHECK (place > 0),
  user_id         uuid NOT NULL REFERENCES app_user(id),
  wagered_usd     numeric(20,2) NOT NULL,
  prize_usd       numeric(12,2) NOT NULL,
  reward_claim_id uuid NOT NULL REFERENCES reward_claim(id),
  PRIMARY KEY (race_id, place),
  UNIQUE (race_id, user_id)
);

CREATE TABLE challenge_template (
  id              serial PRIMARY KEY,
  game_code       text NOT NULL REFERENCES game(code),
  min_multiplier  numeric(12,2) NOT NULL CHECK (min_multiplier >= 20),
  min_stake_usd   numeric(12,2) NOT NULL CHECK (min_stake_usd > 0),
  prize_usd       numeric(12,2) NOT NULL CHECK (prize_usd > 0),
  active          boolean NOT NULL DEFAULT true
);

-- One row per template and week, so the cost of a week is known before it starts.
CREATE TABLE challenge (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id     integer NOT NULL REFERENCES challenge_template(id),
  game_code       text NOT NULL REFERENCES game(code),
  min_multiplier  numeric(12,2) NOT NULL,
  min_stake_usd   numeric(12,2) NOT NULL,
  prize_usd       numeric(12,2) NOT NULL,
  starts_at       timestamptz NOT NULL,
  ends_at         timestamptz NOT NULL,
  status          text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'won', 'expired')),
  winner_id       uuid REFERENCES app_user(id),
  round_id        uuid REFERENCES game_round(id),
  reward_claim_id uuid REFERENCES reward_claim(id),
  won_at          timestamptz,
  UNIQUE (template_id, ends_at),
  CHECK ((status = 'won') = (winner_id IS NOT NULL AND round_id IS NOT NULL AND reward_claim_id IS NOT NULL AND won_at IS NOT NULL))
);
CREATE INDEX challenge_open ON challenge (ends_at) WHERE status = 'open';
CREATE INDEX game_round_high ON game_round (game_code, settled_at) WHERE status = 'settled' AND multiplier >= 20;

CREATE TABLE raffle (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  starts_at       timestamptz NOT NULL UNIQUE,
  ends_at         timestamptz NOT NULL,
  prizes_usd      numeric(12,2)[] NOT NULL,
  ticket_usd      numeric(12,2) NOT NULL CHECK (ticket_usd > 0),
  server_seed_enc bytea NOT NULL,
  server_seed_hash text NOT NULL,
  revealed_seed   text,
  total_tickets   integer,
  status          text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'drawn')),
  drawn_at        timestamptz,
  CHECK (ends_at > starts_at),
  CHECK ((status = 'drawn') = (revealed_seed IS NOT NULL AND total_tickets IS NOT NULL AND drawn_at IS NOT NULL))
);

-- Ticket ranges as they stood at the draw: a player holds first_ticket up to first_ticket + tickets - 1.
CREATE TABLE raffle_entry (
  raffle_id       uuid NOT NULL REFERENCES raffle(id),
  user_id         uuid NOT NULL REFERENCES app_user(id),
  first_ticket    integer NOT NULL CHECK (first_ticket > 0),
  tickets         integer NOT NULL CHECK (tickets > 0),
  PRIMARY KEY (raffle_id, user_id)
);
CREATE TABLE raffle_win (
  raffle_id       uuid NOT NULL REFERENCES raffle(id),
  place           smallint NOT NULL CHECK (place > 0),
  ticket          integer NOT NULL,
  user_id         uuid NOT NULL REFERENCES app_user(id),
  prize_usd       numeric(12,2) NOT NULL,
  reward_claim_id uuid NOT NULL REFERENCES reward_claim(id),
  PRIMARY KEY (raffle_id, place),
  UNIQUE (raffle_id, ticket)
);

CREATE TRIGGER race_result_immutable BEFORE UPDATE OR DELETE ON race_result FOR EACH ROW EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER raffle_entry_immutable BEFORE UPDATE OR DELETE ON raffle_entry FOR EACH ROW EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER raffle_win_immutable BEFORE UPDATE OR DELETE ON raffle_win FOR EACH ROW EXECUTE FUNCTION reject_mutation();

INSERT INTO challenge_template (game_code, min_multiplier, min_stake_usd, prize_usd) VALUES
  ('storm',  200, 0.5, 150),
  ('ember',  200, 0.5, 150),
  ('abyss',  200, 0.5, 150),
  ('market', 100, 0.5, 75),
  ('limbo',  500, 0.5, 60),
  ('crash',  100, 0.5, 50),
  ('plinko', 100, 0.5, 40),
  ('keno',   100, 0.5, 40);
