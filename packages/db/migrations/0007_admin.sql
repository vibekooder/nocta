-- Phase 6: admin console. Staff are ordinary accounts that hold roles (user_role, seeded in
-- 0001). They sign in to the admin app with a separate, short-lived session and must have
-- two-factor authentication on. Every admin action is written to the hash-chained audit_log.

-- ------------------------------------------------------------------ admin sessions
CREATE TABLE admin_session (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  token_hash      bytea NOT NULL UNIQUE,
  ip              inet,
  user_agent      text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_used_at    timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL,
  revoked_at      timestamptz
);
CREATE INDEX admin_session_user ON admin_session (user_id);

-- ------------------------------------------------------------------ staff notes on players
CREATE TABLE user_note (
  id              bigserial PRIMARY KEY,
  user_id         uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  author_id       uuid NOT NULL REFERENCES app_user(id),
  body            text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX user_note_user ON user_note (user_id, created_at DESC);
CREATE TRIGGER user_note_immutable BEFORE UPDATE OR DELETE ON user_note
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();

-- ------------------------------------------------------------------ risk flags get a workflow
ALTER TABLE fraud_flag
  ADD COLUMN status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  ADD COLUMN resolved_by uuid REFERENCES app_user(id),
  ADD COLUMN resolved_at timestamptz,
  ADD COLUMN resolution_note text;
CREATE INDEX fraud_flag_open ON fraud_flag (created_at DESC) WHERE status = 'open';

-- ------------------------------------------------------------------ support
CREATE TABLE support_ticket (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  subject         text NOT NULL CHECK (length(subject) BETWEEN 3 AND 120),
  category        text NOT NULL CHECK (category IN ('account', 'wallet', 'games', 'bonuses', 'responsible_gambling', 'other')),
  status          text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'answered', 'closed')),
  assigned_to     uuid REFERENCES app_user(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_ticket_user ON support_ticket (user_id, updated_at DESC);
CREATE INDEX support_ticket_status ON support_ticket (status, updated_at DESC);

CREATE TABLE ticket_message (
  id              bigserial PRIMARY KEY,
  ticket_id       uuid NOT NULL REFERENCES support_ticket(id) ON DELETE CASCADE,
  author_id       uuid NOT NULL REFERENCES app_user(id),
  from_staff      boolean NOT NULL,
  body            text NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ticket_message_ticket ON ticket_message (ticket_id, id);
CREATE TRIGGER ticket_message_immutable BEFORE UPDATE OR DELETE ON ticket_message
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();

CREATE TABLE faq_article (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{3,60}$'),
  category        text NOT NULL CHECK (category IN ('account', 'wallet', 'games', 'bonuses', 'responsible_gambling', 'other')),
  title           text NOT NULL CHECK (length(title) BETWEEN 3 AND 140),
  body            text NOT NULL CHECK (length(body) BETWEEN 1 AND 8000),
  published       boolean NOT NULL DEFAULT false,
  sort            integer NOT NULL DEFAULT 100,
  updated_by      uuid REFERENCES app_user(id),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

INSERT INTO faq_article (slug, category, title, body, published, sort) VALUES
  ('is-this-real-money', 'account', 'Is this real money?',
   'No. Raika runs in sandbox mode. Every balance is test currency with no value, deposits come from a test faucet, and nothing can be cashed out to a real wallet.', true, 10),
  ('how-do-i-get-test-funds', 'wallet', 'How do I get test funds?',
   'Verify your email and identity (the identity check is simulated), then open Wallet, choose Deposit and send a test deposit. It is credited after a few simulated confirmations.', true, 20),
  ('how-is-a-game-fair', 'games', 'How do I know a game is fair?',
   'Each bet uses a server seed committed in advance (you see its hash), your own client seed and a nonce. After you change seeds, the server seed is revealed and you can recompute every outcome on the Provably fair page.', true, 30),
  ('how-do-bonuses-work', 'bonuses', 'How do bonuses work?',
   'A bonus sits in a separate bonus balance. It moves to your available balance once you have wagered the required amount. Table games count 10% towards wagering. You can forfeit a bonus at any time.', true, 40),
  ('take-a-break', 'responsible_gambling', 'How can I take a break?',
   'Go to Settings, then Limits. You can set deposit, loss and wager limits, take a break, or self-exclude. Breaks and exclusions cannot be shortened once started.', true, 50);

-- ------------------------------------------------------------------ permissions
INSERT INTO permission (code, description) VALUES ('faq.manage', 'Edit help articles');
INSERT INTO role_permission (role_code, permission_code) VALUES ('super_admin', 'faq.manage'), ('support', 'faq.manage');
