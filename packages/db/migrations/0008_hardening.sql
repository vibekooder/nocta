-- Phase 7: hardening. Ledger reconciliation runs and four-eyes approval for large manual
-- balance adjustments.

-- ------------------------------------------------------------------ reconciliation
-- Each run recomputes every cached balance from ledger entries and checks the ledger's
-- invariants. Runs are kept as an append-only record.
CREATE TABLE reconciliation_run (
  id                    bigserial PRIMARY KEY,
  started_at            timestamptz NOT NULL DEFAULT now(),
  finished_at           timestamptz NOT NULL,
  ok                    boolean NOT NULL,
  accounts_checked      integer NOT NULL,
  transactions_checked  integer NOT NULL,
  issues                jsonb NOT NULL DEFAULT '[]',
  triggered_by          uuid REFERENCES app_user(id)
);
CREATE INDEX reconciliation_run_recent ON reconciliation_run (id DESC);
CREATE TRIGGER reconciliation_run_immutable BEFORE UPDATE OR DELETE ON reconciliation_run
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();

-- ------------------------------------------------------------------ four-eyes adjustments
-- Manual adjustments at or above the review threshold wait here until a second staff member
-- approves them. The requester can never be the approver.
CREATE TABLE adjustment_request (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES app_user(id),
  currency_code   text NOT NULL REFERENCES currency(code),
  direction       text NOT NULL CHECK (direction IN ('credit', 'debit')),
  amount          numeric(38,0) NOT NULL CHECK (amount > 0),
  usd_value       numeric(20,2) NOT NULL,
  reason          text NOT NULL,
  requested_by    uuid NOT NULL REFERENCES app_user(id),
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_by      uuid REFERENCES app_user(id),
  decided_at      timestamptz,
  decision_note   text,
  transaction_id  uuid REFERENCES ledger_transaction(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (decided_by IS NULL OR decided_by <> requested_by),
  CHECK (decided_by IS NULL OR decided_by <> user_id),
  CHECK ((status = 'pending') = (decided_by IS NULL)),
  CHECK ((status = 'approved') = (transaction_id IS NOT NULL))
);
CREATE INDEX adjustment_request_pending ON adjustment_request (created_at) WHERE status = 'pending';
CREATE INDEX adjustment_request_user ON adjustment_request (user_id, created_at DESC);
