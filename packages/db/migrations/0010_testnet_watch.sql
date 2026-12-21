-- Phase 8: watch-only testnet deposits (Ethereum Sepolia). The server only ever holds an
-- extended PUBLIC key, so it can derive deposit addresses and watch them but can never move
-- funds. Testnet coins have no value; withdrawals stay on the simulated network until the
-- custody gate is met.

-- Where each watcher has scanned up to, so a restart resumes instead of rescanning.
CREATE TABLE chain_cursor (
  network_code    text PRIMARY KEY REFERENCES network(code),
  last_block      bigint NOT NULL CHECK (last_block >= 0),
  last_hash       text NOT NULL,
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- Block a deposit was seen in. Credit only if the receipt still points at the same block.
ALTER TABLE chain_deposit ADD COLUMN block_number bigint;
ALTER TABLE chain_deposit ADD COLUMN block_hash text;
-- 'dropped' = the transaction was reorganised out or failed before reaching its confirmations.
ALTER TABLE chain_deposit DROP CONSTRAINT chain_deposit_status_check;
ALTER TABLE chain_deposit ADD CONSTRAINT chain_deposit_status_check
  CHECK (status IN ('detected', 'confirming', 'credited', 'below_minimum', 'dropped'));
-- Real chain deposits always record their block.
ALTER TABLE chain_deposit ADD CONSTRAINT chain_deposit_block_known
  CHECK (network_code = 'simulated' OR (block_number IS NOT NULL AND block_hash IS NOT NULL));

-- Derivation index for addresses made from the extended public key: one per address, never reused.
CREATE SEQUENCE deposit_derivation_seq MINVALUE 0 START 0;
ALTER TABLE deposit_address ADD CONSTRAINT deposit_address_index_unique UNIQUE (network_code, derivation_index);

-- A routing flag: some networks accept deposits but not withdrawals (no custody yet).
ALTER TABLE currency_network ADD COLUMN withdrawals_enabled boolean NOT NULL DEFAULT true;
UPDATE currency_network SET withdrawals_enabled = (network_code = 'simulated');
