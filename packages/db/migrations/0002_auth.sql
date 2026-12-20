-- Phase 2: accounts. Terms acceptance, outbound email outbox, login lockout, jurisdictions.

ALTER TABLE app_user
  ADD COLUMN terms_version   text,
  ADD COLUMN terms_accepted_at timestamptz,
  ADD COLUMN password_changed_at timestamptz;

-- Outbound email. In sandbox nothing leaves the machine: the outbox is the mailbox,
-- readable through the sandbox-only /v1/dev/mailbox endpoint.
CREATE TABLE email_outbox (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid REFERENCES app_user(id) ON DELETE SET NULL,
  to_address      citext NOT NULL,
  template        text NOT NULL,
  subject         text NOT NULL,
  body_text       text NOT NULL,
  action_url      text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  sent_at         timestamptz
);
CREATE INDEX email_outbox_recent ON email_outbox (created_at DESC);

-- Session must be tied to a device the user can see and revoke.
ALTER TABLE device ADD COLUMN user_agent text;
ALTER TABLE device ADD COLUMN last_ip inet;

-- Countries where online gambling by this operator is not offered. Draft list for the
-- sandbox; the real list comes from the licence and legal review (Phase 8).
INSERT INTO jurisdiction_rule (country_code, allowed, min_age, note) VALUES
  ('US', false, 21, 'Restricted: state-by-state licensing'),
  ('GB', false, 18, 'Requires UKGC licence'),
  ('FR', false, 18, 'Requires ANJ licence'),
  ('NL', false, 18, 'Requires KSA licence'),
  ('AU', false, 18, 'Interactive Gambling Act'),
  ('ES', false, 18, 'Requires DGOJ licence'),
  ('IT', false, 18, 'Requires ADM licence'),
  ('EE', true,  21, 'Estonia: minimum age 21'),
  ('DE', false, 18, 'Requires GGL licence'),
  ('KP', false, 18, 'Sanctioned'),
  ('IR', false, 18, 'Sanctioned'),
  ('CU', false, 18, 'Sanctioned'),
  ('SY', false, 18, 'Sanctioned');
