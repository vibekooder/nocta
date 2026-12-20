-- Phase 3: sandbox wallet. Deposit addresses, observed chain deposits, withdrawal requests.
-- Every balance change still goes through ledger_transaction / ledger_entry.

CREATE TABLE deposit_address (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  currency_code   text NOT NULL,
  network_code    text NOT NULL,
  address         text NOT NULL,
  derivation_index integer,
  created_at      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (currency_code, network_code) REFERENCES currency_network (currency_code, network_code),
  UNIQUE (user_id, currency_code, network_code),
  UNIQUE (network_code, address)
);

CREATE TABLE chain_deposit (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deposit_address_id uuid NOT NULL REFERENCES deposit_address(id),
  user_id         uuid NOT NULL REFERENCES app_user(id),
  currency_code   text NOT NULL REFERENCES currency(code),
  network_code    text NOT NULL REFERENCES network(code),
  tx_hash         text NOT NULL,
  output_index    integer NOT NULL DEFAULT 0,
  amount          numeric(38,0) NOT NULL CHECK (amount > 0),
  confirmations   integer NOT NULL DEFAULT 0 CHECK (confirmations >= 0),
  required_confirmations integer NOT NULL CHECK (required_confirmations >= 1),
  status          text NOT NULL DEFAULT 'detected'
                  CHECK (status IN ('detected', 'confirming', 'credited', 'below_minimum')),
  ledger_transaction_id uuid REFERENCES ledger_transaction(id),
  detected_at     timestamptz NOT NULL DEFAULT now(),
  credited_at     timestamptz,
  UNIQUE (network_code, tx_hash, output_index),           -- a chain output is credited at most once
  CHECK ((status = 'credited') = (ledger_transaction_id IS NOT NULL))
);
CREATE INDEX chain_deposit_user ON chain_deposit (user_id, detected_at DESC);
CREATE INDEX chain_deposit_pending ON chain_deposit (status) WHERE status IN ('detected', 'confirming');

CREATE TABLE withdrawal_request (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES app_user(id),
  currency_code   text NOT NULL,
  network_code    text NOT NULL,
  to_address      text NOT NULL,
  amount          numeric(38,0) NOT NULL CHECK (amount > 0),   -- what the recipient receives
  fee             numeric(38,0) NOT NULL CHECK (fee >= 0),
  status          text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'review', 'approved', 'broadcast', 'completed', 'rejected', 'cancelled')),
  risk_flags      text[] NOT NULL DEFAULT '{}',
  tx_hash         text,
  confirmations   integer NOT NULL DEFAULT 0,
  required_confirmations integer NOT NULL,
  lock_transaction_id uuid NOT NULL REFERENCES ledger_transaction(id),
  settle_transaction_id uuid REFERENCES ledger_transaction(id),
  reviewed_by     uuid REFERENCES app_user(id),
  review_note     text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (currency_code, network_code) REFERENCES currency_network (currency_code, network_code)
);
CREATE INDEX withdrawal_user ON withdrawal_request (user_id, created_at DESC);
CREATE INDEX withdrawal_open ON withdrawal_request (status) WHERE status IN ('pending', 'review', 'approved', 'broadcast');

-- Sandbox deposits come from the faucet; cap a single simulated deposit per currency.
ALTER TABLE currency_network ADD COLUMN sandbox_max_deposit numeric(38,0);
UPDATE currency_network SET sandbox_max_deposit = CASE currency_code
  WHEN 'BTC' THEN 100000000            -- 1 tBTC
  WHEN 'ETH' THEN 10000000000000000000 -- 10 tETH
  WHEN 'SOL' THEN 1000000000000        -- 1,000 tSOL
  ELSE 100000000000                    -- 100,000 tUSDT / tUSDC
END;
-- Withdrawals above this need manual review (risk rule, sandbox default).
ALTER TABLE currency_network ADD COLUMN review_threshold numeric(38,0);
UPDATE currency_network SET review_threshold = max_withdrawal / 10;
-- Only the simulated network is live in the sandbox for now; testnet adapters plug in later.
UPDATE currency_network SET enabled = (network_code = 'simulated');

-- Give the simulated network realistic limits and fees, copied from each currency's testnet row.
UPDATE currency_network s SET
  min_deposit = t.min_deposit, min_withdrawal = t.min_withdrawal, max_withdrawal = t.max_withdrawal,
  withdrawal_fee = t.withdrawal_fee, review_threshold = t.max_withdrawal / 10
FROM (SELECT DISTINCT ON (currency_code) * FROM currency_network WHERE network_code <> 'simulated'
      ORDER BY currency_code, withdrawal_fee) t
WHERE s.network_code = 'simulated' AND s.currency_code = t.currency_code;
