-- Payments on public test networks: deposits that can be held for a check, withdrawals that are
-- really signed and sent (Ethereum Sepolia), what each one cost, and per-network pause switches.
-- Still sandbox only: network.is_testnet stays CHECKed, so no mainnet can be stored.

-- ------------------------------------------------------------------ ledger
-- Gas the house pays to send withdrawals.
ALTER TABLE ledger_account DROP CONSTRAINT ledger_account_kind_check;
ALTER TABLE ledger_account ADD CONSTRAINT ledger_account_kind_check CHECK (kind IN (
  'user_available', 'user_locked', 'user_bonus', 'house_bankroll', 'house_fees', 'promotions_expense',
  'affiliate_payable', 'sandbox_faucet', 'chain_clearing', 'network_costs'));
ALTER TABLE ledger_account DROP CONSTRAINT ledger_account_negative_kinds;
ALTER TABLE ledger_account ADD CONSTRAINT ledger_account_negative_kinds CHECK (NOT allow_negative OR kind IN (
  'sandbox_faucet', 'chain_clearing', 'house_bankroll', 'promotions_expense', 'network_costs'));
INSERT INTO ledger_account (kind, currency_code, allow_negative) SELECT 'network_costs', code, true FROM currency;

ALTER TABLE ledger_transaction DROP CONSTRAINT ledger_transaction_kind_check;
ALTER TABLE ledger_transaction ADD CONSTRAINT ledger_transaction_kind_check CHECK (kind IN (
  'faucet', 'deposit', 'withdrawal_lock', 'withdrawal_release', 'withdrawal_complete',
  'bet', 'payout', 'bonus', 'bonus_conversion', 'bonus_forfeit', 'cashback', 'rakeback', 'level_up',
  'affiliate_accrual', 'affiliate_commission', 'adjustment', 'reversal', 'race', 'challenge', 'raffle', 'network_cost'));

-- ------------------------------------------------------------------ deposits
-- 'held' = confirmed on chain, but the player may not deposit right now (break, limit, country,
-- identity level). The money is recorded and waits for staff; it is never silently kept or lost.
ALTER TABLE chain_deposit DROP CONSTRAINT chain_deposit_status_check;
ALTER TABLE chain_deposit ADD CONSTRAINT chain_deposit_status_check
  CHECK (status IN ('detected', 'confirming', 'credited', 'below_minimum', 'dropped', 'held'));
ALTER TABLE chain_deposit
  ADD COLUMN hold_reasons text[] NOT NULL DEFAULT '{}',
  ADD COLUMN released_by  uuid REFERENCES app_user(id),
  ADD COLUMN release_note text;
ALTER TABLE chain_deposit ADD CONSTRAINT chain_deposit_hold_reason CHECK (status <> 'held' OR cardinality(hold_reasons) > 0);
CREATE INDEX chain_deposit_held ON chain_deposit (detected_at) WHERE status = 'held';

-- ------------------------------------------------------------------ withdrawals
-- 'sending' = a payout exists and may already be on its way, so it can no longer be cancelled.
-- 'failed'  = the chain rejected it for good and the player's funds were released.
ALTER TABLE withdrawal_request DROP CONSTRAINT withdrawal_request_status_check;
ALTER TABLE withdrawal_request ADD CONSTRAINT withdrawal_request_status_check
  CHECK (status IN ('pending', 'review', 'approved', 'sending', 'broadcast', 'completed', 'rejected', 'cancelled', 'failed'));
DROP INDEX withdrawal_open;
CREATE INDEX withdrawal_open ON withdrawal_request (status) WHERE status IN ('pending', 'review', 'approved', 'sending', 'broadcast');

-- One payout per withdrawal, one payout per wallet nonce. Together they make paying twice impossible:
-- a retry reuses the same nonce, and the chain accepts a nonce once.
CREATE TABLE chain_payout (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  withdrawal_id   uuid NOT NULL UNIQUE REFERENCES withdrawal_request(id),
  network_code    text NOT NULL REFERENCES network(code),
  from_address    text NOT NULL,
  nonce           bigint NOT NULL CHECK (nonce >= 0),
  gas_limit       bigint NOT NULL CHECK (gas_limit > 0),
  -- The first fee offer. Stored before signing, so a repeated request to the signer is identical.
  max_fee_per_gas numeric(38,0) NOT NULL,
  max_priority_fee_per_gas numeric(38,0) NOT NULL,
  status          text NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'signed', 'submitted', 'confirmed', 'failed')),
  tx_hash         text,                       -- the transaction that was mined
  network_cost    numeric(38,0) CHECK (network_cost >= 0),
  cost_transaction_id uuid REFERENCES ledger_transaction(id),
  last_error      text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (network_code, from_address, nonce),
  UNIQUE (network_code, tx_hash),
  CHECK (status NOT IN ('confirmed', 'failed') OR (tx_hash IS NOT NULL AND network_cost IS NOT NULL))
);
CREATE INDEX chain_payout_open ON chain_payout (created_at) WHERE status IN ('created', 'signed', 'submitted');

-- Every signed version of a payout, stored before it is broadcast. A stuck transaction is replaced
-- by one with the same nonce and a higher fee, and either of them may be the one that is mined.
CREATE TABLE chain_payout_tx (
  tx_hash         text PRIMARY KEY,
  payout_id       uuid NOT NULL REFERENCES chain_payout(id),
  raw_tx          text NOT NULL,
  max_fee_per_gas numeric(38,0) NOT NULL,
  max_priority_fee_per_gas numeric(38,0) NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chain_payout_tx_payout ON chain_payout_tx (payout_id, created_at DESC);

-- ------------------------------------------------------------------ pause switches
CREATE TABLE payment_control (
  network_code        text PRIMARY KEY REFERENCES network(code),
  deposits_paused     boolean NOT NULL DEFAULT false,
  withdrawals_paused  boolean NOT NULL DEFAULT false,
  reason              text,
  updated_by          uuid REFERENCES app_user(id),   -- NULL = paused by a safety check
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT (deposits_paused OR withdrawals_paused) OR length(coalesce(reason, '')) >= 5)
);
INSERT INTO payment_control (network_code) SELECT code FROM network;

-- USDC on Sepolia: Circle's own test token.
-- https://developers.circle.com/stablecoins/usdc-contract-addresses
UPDATE currency_network SET token_address = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238'
 WHERE currency_code = 'USDC' AND network_code = 'ethereum-sepolia';
