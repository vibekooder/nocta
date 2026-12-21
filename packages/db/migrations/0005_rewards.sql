-- Phase 5: VIP tiers, reward claims (rakeback, cashback, level-up), bonuses with wagering, affiliates.
-- Every credit to a player is a ledger posting from promotions_expense or affiliate_payable.

-- Sandbox reference rates, used only to compare wagers across currencies for VIP progress.
-- They are configuration for the sandbox, not market data.
ALTER TABLE currency ADD COLUMN usd_rate numeric(20,8) NOT NULL DEFAULT 1 CHECK (usd_rate > 0);
UPDATE currency SET usd_rate = CASE code WHEN 'BTC' THEN 60000 WHEN 'ETH' THEN 3000 WHEN 'SOL' THEN 150 ELSE 1 END;

-- promotions_expense is a cost account: it pays rewards out, so it carries a debit (negative) balance.
ALTER TABLE ledger_account DROP CONSTRAINT ledger_account_check1;
ALTER TABLE ledger_account ADD CONSTRAINT ledger_account_negative_kinds
  CHECK (NOT allow_negative OR kind IN ('sandbox_faucet', 'chain_clearing', 'house_bankroll', 'promotions_expense'));
UPDATE ledger_account SET allow_negative = true WHERE kind = 'promotions_expense';
UPDATE account_balance b SET allow_negative = true FROM ledger_account a WHERE a.id = b.account_id AND a.kind = 'promotions_expense';
ALTER TABLE ledger_transaction DROP CONSTRAINT ledger_transaction_kind_check;
ALTER TABLE ledger_transaction ADD CONSTRAINT ledger_transaction_kind_check CHECK (kind IN (
  'faucet', 'deposit', 'withdrawal_lock', 'withdrawal_release', 'withdrawal_complete',
  'bet', 'payout', 'bonus', 'bonus_conversion', 'bonus_forfeit', 'cashback', 'rakeback', 'level_up',
  'affiliate_accrual', 'affiliate_commission', 'adjustment', 'reversal'));

-- ------------------------------------------------------------------ VIP
CREATE TABLE vip_tier (
  level           smallint PRIMARY KEY,
  name            text NOT NULL UNIQUE,
  min_wager_usd   numeric(20,2) NOT NULL CHECK (min_wager_usd >= 0),
  rakeback_pct    numeric(5,2) NOT NULL CHECK (rakeback_pct BETWEEN 0 AND 50),   -- share of the house edge returned
  cashback_pct    numeric(5,2) NOT NULL CHECK (cashback_pct BETWEEN 0 AND 25),   -- share of net losses returned
  level_up_usd    numeric(20,2) NOT NULL DEFAULT 0 CHECK (level_up_usd >= 0)     -- one-time reward, paid in tUSDT
);
INSERT INTO vip_tier (level, name, min_wager_usd, rakeback_pct, cashback_pct, level_up_usd) VALUES
  (0, 'Bronze',   0,       5,    0,    0),
  (1, 'Silver',   1000,    7.5,  5,    5),
  (2, 'Gold',     10000,   10,   7.5,  25),
  (3, 'Platinum', 50000,   12.5, 10,   100),
  (4, 'Diamond',  250000,  15,   12.5, 500);

-- Wagering contribution per game toward bonus requirements (low-edge table games count less).
ALTER TABLE game ADD COLUMN wagering_weight numeric(4,2) NOT NULL DEFAULT 1 CHECK (wagering_weight BETWEEN 0 AND 1);
UPDATE game SET wagering_weight = 0.1 WHERE code IN ('blackjack', 'baccarat', 'roulette');

-- ------------------------------------------------------------------ claims
CREATE TABLE reward_claim (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES app_user(id),
  kind            text NOT NULL CHECK (kind IN ('rakeback', 'cashback', 'level_up')),
  currency_code   text NOT NULL REFERENCES currency(code),
  amount          numeric(38,0) NOT NULL CHECK (amount > 0),
  period_start    timestamptz,
  period_end      timestamptz NOT NULL,          -- rounds created before this are covered by the claim
  tier_level      smallint REFERENCES vip_tier(level),
  rate_pct        numeric(5,2),
  ledger_transaction_id uuid NOT NULL REFERENCES ledger_transaction(id),
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reward_claim_user ON reward_claim (user_id, kind, currency_code, period_end DESC);
CREATE UNIQUE INDEX reward_claim_level_once ON reward_claim (user_id, tier_level) WHERE kind = 'level_up';
CREATE TRIGGER reward_claim_immutable BEFORE UPDATE OR DELETE ON reward_claim FOR EACH ROW EXECUTE FUNCTION reject_mutation();

-- ------------------------------------------------------------------ bonuses
CREATE TABLE promotion (
  code            text PRIMARY KEY CHECK (code ~ '^[A-Z0-9]{3,20}$'),
  name            text NOT NULL,
  kind            text NOT NULL CHECK (kind IN ('no_deposit', 'deposit_match')),
  match_pct       numeric(5,2) CHECK (match_pct > 0 AND match_pct <= 200),
  amount_usd      numeric(20,2) NOT NULL CHECK (amount_usd > 0),  -- fixed credit, or the cap for a match
  min_deposit_usd numeric(20,2) NOT NULL DEFAULT 0,
  wagering_multiple numeric(6,2) NOT NULL CHECK (wagering_multiple >= 0),
  valid_days      integer NOT NULL CHECK (valid_days > 0),
  terms_version   text NOT NULL,
  terms           text NOT NULL,
  active          boolean NOT NULL DEFAULT true,
  starts_at       timestamptz NOT NULL DEFAULT now(),
  ends_at         timestamptz,
  CHECK ((kind = 'deposit_match') = (match_pct IS NOT NULL))
);
INSERT INTO promotion (code, name, kind, match_pct, amount_usd, min_deposit_usd, wagering_multiple, valid_days, terms_version, terms) VALUES
  ('WELCOME', 'Welcome match', 'deposit_match', 100, 100, 10, 25, 14, '2026-12-a',
   '100% of one deposit made in the last 24 hours, up to 100 USD equivalent, credited to your bonus balance. Wager 25 times the bonus within 14 days to release it to your balance (blackjack, baccarat and roulette count 10%). One per player and device. Sandbox test funds only.'),
  ('NOCTA10', 'Sandbox starter', 'no_deposit', NULL, 10, 0, 40, 7, '2026-12-a',
   '10 USD equivalent in tUSDT credited to your bonus balance. Wager 40 times the bonus within 7 days to release it (blackjack, baccarat and roulette count 10%). One per player and device. Sandbox test funds only.');

CREATE TABLE bonus_grant (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES app_user(id),
  promotion_code  text NOT NULL REFERENCES promotion(code),
  currency_code   text NOT NULL REFERENCES currency(code),
  amount          numeric(38,0) NOT NULL CHECK (amount > 0),
  wagering_required numeric(38,0) NOT NULL CHECK (wagering_required >= 0),
  wagered         numeric(38,0) NOT NULL DEFAULT 0 CHECK (wagered >= 0),
  status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'forfeited', 'expired')),
  deposit_id      uuid UNIQUE REFERENCES chain_deposit(id),       -- a deposit backs at most one match
  terms_version   text NOT NULL,
  terms           text NOT NULL,                                   -- the exact terms accepted
  expires_at      timestamptz NOT NULL,
  grant_transaction_id uuid NOT NULL REFERENCES ledger_transaction(id),
  close_transaction_id uuid REFERENCES ledger_transaction(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  closed_at       timestamptz,
  UNIQUE (user_id, promotion_code),
  CHECK ((status = 'active') = (closed_at IS NULL))
);
CREATE INDEX bonus_grant_active ON bonus_grant (user_id, currency_code) WHERE status = 'active';

-- ------------------------------------------------------------------ affiliates
CREATE TABLE affiliate (
  user_id         uuid PRIMARY KEY REFERENCES app_user(id),
  code            text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9]{4,20}$'),
  commission_pct  numeric(5,2) NOT NULL DEFAULT 25 CHECK (commission_pct BETWEEN 0 AND 50),
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE referral_click (
  id              bigserial PRIMARY KEY,
  affiliate_id    uuid NOT NULL REFERENCES affiliate(user_id),
  ip_hash         bytea,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX referral_click_aff ON referral_click (affiliate_id, created_at);

CREATE TABLE referral_attribution (
  user_id         uuid PRIMARY KEY REFERENCES app_user(id),   -- one attribution per player, ever
  affiliate_id    uuid NOT NULL REFERENCES affiliate(user_id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (user_id <> affiliate_id)
);
CREATE INDEX referral_attribution_aff ON referral_attribution (affiliate_id);

CREATE TABLE affiliate_payout (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_id    uuid NOT NULL REFERENCES affiliate(user_id),
  currency_code   text NOT NULL REFERENCES currency(code),
  amount          numeric(38,0) NOT NULL CHECK (amount > 0),
  ngr_basis       numeric(38,0) NOT NULL,      -- lifetime NGR of referred players at the time of payout
  ledger_transaction_id uuid NOT NULL REFERENCES ledger_transaction(id),
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX affiliate_payout_aff ON affiliate_payout (affiliate_id, currency_code);

CREATE TABLE fraud_flag (
  id              bigserial PRIMARY KEY,
  user_id         uuid REFERENCES app_user(id),
  kind            text NOT NULL,
  detail          jsonb NOT NULL DEFAULT '{}',
  created_at      timestamptz NOT NULL DEFAULT now()
);
