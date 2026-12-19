-- Nocta core schema: identity, sandbox currencies, double-entry ledger, RBAC, audit log,
-- responsible-gambling limits. Money is NUMERIC(38,0) in each currency's smallest unit.
-- Later phases add wallet, games, rewards, affiliates and support tables in new migrations.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

-- ============================================================ identity
CREATE TABLE app_user (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email           citext NOT NULL UNIQUE,
  username        citext UNIQUE CHECK (username ~ '^[A-Za-z0-9_]{3,20}$'),
  email_verified_at timestamptz,
  date_of_birth   date,
  country_code    char(2),
  status          text NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'suspended', 'self_excluded', 'closed')),
  kyc_tier        smallint NOT NULL DEFAULT 0 CHECK (kyc_tier BETWEEN 0 AND 2),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE credential (
  user_id         uuid PRIMARY KEY REFERENCES app_user(id) ON DELETE CASCADE,
  password_hash   text NOT NULL CHECK (password_hash LIKE '$argon2id$%'),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- One-time tokens are stored only as SHA-256 hashes.
CREATE TABLE email_verification (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  token_hash      bytea NOT NULL UNIQUE,
  expires_at      timestamptz NOT NULL,
  used_at         timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE password_reset (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  token_hash      bytea NOT NULL UNIQUE,
  expires_at      timestamptz NOT NULL,
  used_at         timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- TOTP secret is encrypted by the application (AES-256-GCM) before storage.
CREATE TABLE totp_secret (
  user_id         uuid PRIMARY KEY REFERENCES app_user(id) ON DELETE CASCADE,
  secret_ciphertext bytea NOT NULL,
  confirmed_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE recovery_code (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  code_hash       text NOT NULL,
  used_at         timestamptz
);

CREATE TABLE device (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  fingerprint_hash bytea NOT NULL,
  label           text,
  first_seen_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at    timestamptz NOT NULL DEFAULT now(),
  trusted         boolean NOT NULL DEFAULT false,
  UNIQUE (user_id, fingerprint_hash)
);

CREATE TABLE session (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  device_id       uuid REFERENCES device(id) ON DELETE SET NULL,
  token_hash      bytea NOT NULL UNIQUE,
  ip              inet,
  user_agent      text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_used_at    timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL,
  revoked_at      timestamptz
);
CREATE INDEX session_user_active ON session (user_id) WHERE revoked_at IS NULL;

CREATE TABLE security_event (
  id              bigserial PRIMARY KEY,
  user_id         uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  kind            text NOT NULL, -- login, login_failed, password_changed, 2fa_enabled, new_device ...
  ip              inet,
  metadata        jsonb NOT NULL DEFAULT '{}',
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX security_event_user ON security_event (user_id, created_at DESC);

-- ============================================================ KYC and jurisdictions
CREATE TABLE jurisdiction_rule (
  country_code    char(2) PRIMARY KEY,
  allowed         boolean NOT NULL,
  min_age         smallint NOT NULL DEFAULT 18 CHECK (min_age >= 18),
  kyc_tier_to_deposit  smallint NOT NULL DEFAULT 1,
  kyc_tier_to_withdraw smallint NOT NULL DEFAULT 1,
  note            text
);

CREATE TABLE kyc_case (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  target_tier     smallint NOT NULL CHECK (target_tier BETWEEN 1 AND 2),
  status          text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'in_review', 'approved', 'rejected')),
  provider        text NOT NULL DEFAULT 'mock',
  provider_ref    text,
  reviewer_id     uuid REFERENCES app_user(id),
  decision_note   text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  decided_at      timestamptz
);

-- ============================================================ currencies and networks
CREATE TABLE currency (
  code            text PRIMARY KEY,             -- BTC, ETH, USDT, USDC, SOL
  name            text NOT NULL,
  decimals        smallint NOT NULL CHECK (decimals BETWEEN 0 AND 18),
  display_code    text NOT NULL,                -- tBTC etc. while in sandbox
  enabled         boolean NOT NULL DEFAULT true
);

CREATE TABLE network (
  code            text PRIMARY KEY,             -- bitcoin-signet, ethereum-sepolia ...
  name            text NOT NULL,
  family          text NOT NULL CHECK (family IN ('bitcoin', 'evm', 'solana', 'simulated')),
  chain_id        bigint,
  is_testnet      boolean NOT NULL CHECK (is_testnet), -- mainnets cannot be inserted in sandbox
  confirmations   integer NOT NULL CHECK (confirmations >= 1)
);

CREATE TABLE currency_network (
  currency_code   text NOT NULL REFERENCES currency(code),
  network_code    text NOT NULL REFERENCES network(code),
  token_address   text,
  min_deposit     numeric(38,0) NOT NULL CHECK (min_deposit >= 0),
  min_withdrawal  numeric(38,0) NOT NULL CHECK (min_withdrawal > 0),
  max_withdrawal  numeric(38,0) NOT NULL,
  withdrawal_fee  numeric(38,0) NOT NULL CHECK (withdrawal_fee >= 0),
  enabled         boolean NOT NULL DEFAULT true,
  PRIMARY KEY (currency_code, network_code),
  CHECK (max_withdrawal >= min_withdrawal)
);

-- ============================================================ ledger
CREATE TABLE ledger_account (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id   uuid REFERENCES app_user(id),
  kind            text NOT NULL CHECK (kind IN (
                    'user_available', 'user_locked', 'user_bonus',
                    'house_bankroll', 'house_fees', 'promotions_expense',
                    'affiliate_payable', 'sandbox_faucet', 'chain_clearing')),
  currency_code   text NOT NULL REFERENCES currency(code),
  allow_negative  boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind LIKE 'user_%') = (owner_user_id IS NOT NULL)),
  CHECK (NOT allow_negative OR kind IN ('sandbox_faucet', 'chain_clearing', 'house_bankroll'))
);
CREATE UNIQUE INDEX ledger_account_user_unique ON ledger_account (owner_user_id, kind, currency_code) WHERE owner_user_id IS NOT NULL;
CREATE UNIQUE INDEX ledger_account_house_unique ON ledger_account (kind, currency_code) WHERE owner_user_id IS NULL;

CREATE TABLE ledger_transaction (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind            text NOT NULL CHECK (kind IN (
                    'faucet', 'deposit', 'withdrawal_lock', 'withdrawal_release', 'withdrawal_complete',
                    'bet', 'payout', 'bonus', 'bonus_conversion', 'cashback', 'affiliate_commission',
                    'adjustment', 'reversal')),
  idempotency_key text UNIQUE,
  reference_type  text,
  reference_id    uuid,
  reverses_id     uuid REFERENCES ledger_transaction(id),
  memo            text,
  created_by      uuid REFERENCES app_user(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'reversal') = (reverses_id IS NOT NULL))
);
CREATE UNIQUE INDEX ledger_one_reversal ON ledger_transaction (reverses_id) WHERE reverses_id IS NOT NULL;

CREATE TABLE ledger_entry (
  id              bigserial PRIMARY KEY,
  transaction_id  uuid NOT NULL REFERENCES ledger_transaction(id),
  account_id      uuid NOT NULL REFERENCES ledger_account(id),
  currency_code   text NOT NULL REFERENCES currency(code),
  amount          numeric(38,0) NOT NULL CHECK (amount <> 0), -- credit > 0, debit < 0
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ledger_entry_account ON ledger_entry (account_id, id);
CREATE INDEX ledger_entry_tx ON ledger_entry (transaction_id);

-- Cached balance, maintained only by the trigger below, inside the posting transaction.
CREATE TABLE account_balance (
  account_id      uuid PRIMARY KEY REFERENCES ledger_account(id),
  balance         numeric(38,0) NOT NULL DEFAULT 0,
  allow_negative  boolean NOT NULL,
  version         bigint NOT NULL DEFAULT 0,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT balance_not_negative CHECK (allow_negative OR balance >= 0)
);

CREATE FUNCTION ledger_account_init_balance() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO account_balance (account_id, allow_negative) VALUES (NEW.id, NEW.allow_negative);
  RETURN NEW;
END $$;
CREATE TRIGGER ledger_account_init AFTER INSERT ON ledger_account
  FOR EACH ROW EXECUTE FUNCTION ledger_account_init_balance();

-- Entry currency must match its account's currency; then apply it to the cached balance.
CREATE FUNCTION ledger_entry_apply() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE acct_currency text;
BEGIN
  SELECT currency_code INTO acct_currency FROM ledger_account WHERE id = NEW.account_id;
  IF acct_currency IS DISTINCT FROM NEW.currency_code THEN
    RAISE EXCEPTION 'ledger entry currency % does not match account currency %', NEW.currency_code, acct_currency;
  END IF;
  UPDATE account_balance
     SET balance = balance + NEW.amount, version = version + 1, updated_at = now()
   WHERE account_id = NEW.account_id;
  RETURN NEW;
END $$;
CREATE TRIGGER ledger_entry_apply BEFORE INSERT ON ledger_entry
  FOR EACH ROW EXECUTE FUNCTION ledger_entry_apply();

-- Every transaction must balance to zero per currency, checked at COMMIT.
CREATE FUNCTION ledger_check_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE bad record;
BEGIN
  SELECT currency_code, SUM(amount) AS total INTO bad
    FROM ledger_entry WHERE transaction_id = NEW.transaction_id
   GROUP BY currency_code HAVING SUM(amount) <> 0 LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'ledger transaction % is unbalanced in % by %', NEW.transaction_id, bad.currency_code, bad.total;
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER ledger_entry_balanced AFTER INSERT ON ledger_entry
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ledger_check_balanced();

-- Append-only: ledger rows can never be changed or removed. Fix mistakes with a reversal.
CREATE FUNCTION reject_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP;
END $$;
CREATE TRIGGER ledger_entry_immutable BEFORE UPDATE OR DELETE ON ledger_entry
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER ledger_transaction_immutable BEFORE UPDATE OR DELETE ON ledger_transaction
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER ledger_entry_no_truncate BEFORE TRUNCATE ON ledger_entry
  FOR EACH STATEMENT EXECUTE FUNCTION reject_mutation();

-- Stored responses for idempotent write requests.
CREATE TABLE idempotency_key (
  key             text NOT NULL,
  user_id         uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  request_hash    bytea NOT NULL,
  response_status smallint,
  response_body   jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);

-- ============================================================ responsible gambling
CREATE TABLE rg_limit (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  kind            text NOT NULL CHECK (kind IN ('deposit', 'loss', 'wager', 'session_minutes')),
  period          text NOT NULL CHECK (period IN ('day', 'week', 'month', 'session')),
  currency_code   text REFERENCES currency(code),  -- NULL for session_minutes
  amount          numeric(38,0) NOT NULL CHECK (amount > 0),
  effective_at    timestamptz NOT NULL DEFAULT now(), -- increases take effect after a 24 h cooldown
  created_at      timestamptz NOT NULL DEFAULT now(),
  superseded_at   timestamptz
);
CREATE INDEX rg_limit_active ON rg_limit (user_id, kind) WHERE superseded_at IS NULL;

CREATE TABLE rg_exclusion (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  kind            text NOT NULL CHECK (kind IN ('cooling_off', 'self_exclusion')),
  starts_at       timestamptz NOT NULL DEFAULT now(),
  ends_at         timestamptz,  -- NULL = permanent self-exclusion
  reason          text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR ends_at > starts_at),
  CHECK (kind = 'self_exclusion' OR ends_at IS NOT NULL)
);
-- Exclusions cannot be shortened or lifted early.
CREATE TRIGGER rg_exclusion_immutable BEFORE UPDATE OR DELETE ON rg_exclusion
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();

-- ============================================================ RBAC and audit
CREATE TABLE role (
  code            text PRIMARY KEY,
  description     text NOT NULL
);
CREATE TABLE permission (
  code            text PRIMARY KEY,
  description     text NOT NULL
);
CREATE TABLE role_permission (
  role_code       text NOT NULL REFERENCES role(code) ON DELETE CASCADE,
  permission_code text NOT NULL REFERENCES permission(code) ON DELETE CASCADE,
  PRIMARY KEY (role_code, permission_code)
);
CREATE TABLE user_role (
  user_id         uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  role_code       text NOT NULL REFERENCES role(code),
  granted_by      uuid REFERENCES app_user(id),
  granted_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_code)
);

-- Hash-chained audit log: each row stores sha256(prev_hash || canonical row), so any
-- edit or deletion breaks the chain. Rows are append-only.
CREATE TABLE audit_log (
  id              bigserial PRIMARY KEY,
  actor_user_id   uuid REFERENCES app_user(id),
  action          text NOT NULL,
  target_type     text,
  target_id       text,
  ip              inet,
  details         jsonb NOT NULL DEFAULT '{}',
  created_at      timestamptz NOT NULL DEFAULT now(),
  prev_hash       bytea,
  row_hash        bytea NOT NULL
);

CREATE FUNCTION audit_log_chain() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(727275);
  SELECT row_hash INTO NEW.prev_hash FROM audit_log ORDER BY id DESC LIMIT 1;
  NEW.row_hash := digest(
    coalesce(encode(NEW.prev_hash, 'hex'), '') || '|' ||
    coalesce(NEW.actor_user_id::text, '') || '|' || NEW.action || '|' ||
    coalesce(NEW.target_type, '') || '|' || coalesce(NEW.target_id, '') || '|' ||
    NEW.details::text || '|' || to_char(NEW.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
    'sha256');
  RETURN NEW;
END $$;
CREATE TRIGGER audit_log_chain BEFORE INSERT ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_chain();
CREATE TRIGGER audit_log_immutable BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();

-- ============================================================ seed data (sandbox)
INSERT INTO currency (code, name, decimals, display_code) VALUES
  ('BTC',  'Bitcoin (test)',  8,  'tBTC'),
  ('ETH',  'Ether (test)',    18, 'tETH'),
  ('USDT', 'Tether (test)',   6,  'tUSDT'),
  ('USDC', 'USD Coin (test)', 6,  'tUSDC'),
  ('SOL',  'Solana (test)',   9,  'tSOL');

INSERT INTO network (code, name, family, chain_id, is_testnet, confirmations) VALUES
  ('bitcoin-signet',   'Bitcoin Signet',   'bitcoin',   NULL,     true, 2),
  ('ethereum-sepolia', 'Ethereum Sepolia', 'evm',       11155111, true, 12),
  ('polygon-amoy',     'Polygon Amoy',     'evm',       80002,    true, 128),
  ('solana-devnet',    'Solana Devnet',    'solana',    NULL,     true, 1),
  ('simulated',        'Simulated chain',  'simulated', NULL,     true, 3);

INSERT INTO currency_network (currency_code, network_code, min_deposit, min_withdrawal, max_withdrawal, withdrawal_fee) VALUES
  ('BTC',  'bitcoin-signet',   10000,               50000,                 100000000,               2000),
  ('ETH',  'ethereum-sepolia', 1000000000000000,    5000000000000000,      5000000000000000000,     500000000000000),
  ('USDT', 'ethereum-sepolia', 1000000,             10000000,              10000000000,             2000000),
  ('USDT', 'polygon-amoy',     1000000,             5000000,               10000000000,             200000),
  ('USDC', 'ethereum-sepolia', 1000000,             10000000,              10000000000,             2000000),
  ('USDC', 'polygon-amoy',     1000000,             5000000,               10000000000,             200000),
  ('USDC', 'solana-devnet',    1000000,             5000000,               10000000000,             100000),
  ('SOL',  'solana-devnet',    10000000,            50000000,              500000000000,            5000000),
  ('BTC',  'simulated', 1, 1, 100000000000, 0), ('ETH',  'simulated', 1, 1, 100000000000000000000, 0),
  ('USDT', 'simulated', 1, 1, 100000000000, 0), ('USDC', 'simulated', 1, 1, 100000000000, 0),
  ('SOL',  'simulated', 1, 1, 1000000000000, 0);

-- House-side accounts per currency.
INSERT INTO ledger_account (kind, currency_code, allow_negative)
SELECT k.kind, c.code, k.kind IN ('sandbox_faucet', 'chain_clearing', 'house_bankroll')
  FROM currency c
 CROSS JOIN (VALUES ('house_bankroll'), ('house_fees'), ('promotions_expense'),
                    ('affiliate_payable'), ('sandbox_faucet'), ('chain_clearing')) AS k(kind);

INSERT INTO role (code, description) VALUES
  ('super_admin', 'Full access, including role management'),
  ('finance',     'Deposits, withdrawals, ledger adjustments'),
  ('risk',        'Risk alerts, KYC review, account restrictions'),
  ('support',     'Support tickets, read-only user view'),
  ('marketing',   'Promotions, bonuses, VIP, affiliates'),
  ('analyst',     'Read-only analytics');

INSERT INTO permission (code, description) VALUES
  ('users.read', 'View users'), ('users.restrict', 'Suspend or restrict users'),
  ('kyc.review', 'Approve or reject KYC'), ('finance.read', 'View financial activity'),
  ('withdrawals.approve', 'Approve or reject withdrawals'), ('ledger.adjust', 'Post manual adjustments'),
  ('games.configure', 'Change game configuration'), ('promotions.manage', 'Manage promotions and bonuses'),
  ('affiliates.manage', 'Manage affiliates and commissions'), ('risk.manage', 'Manage risk rules and alerts'),
  ('support.manage', 'Answer support tickets'), ('analytics.read', 'View analytics'),
  ('audit.read', 'View audit log'), ('roles.manage', 'Grant and revoke admin roles');

INSERT INTO role_permission (role_code, permission_code)
SELECT 'super_admin', code FROM permission
UNION ALL SELECT 'finance', unnest(ARRAY['users.read','finance.read','withdrawals.approve','ledger.adjust','analytics.read'])
UNION ALL SELECT 'risk', unnest(ARRAY['users.read','users.restrict','kyc.review','finance.read','risk.manage','audit.read'])
UNION ALL SELECT 'support', unnest(ARRAY['users.read','support.manage'])
UNION ALL SELECT 'marketing', unnest(ARRAY['users.read','promotions.manage','affiliates.manage','analytics.read'])
UNION ALL SELECT 'analyst', unnest(ARRAY['analytics.read']);
