-- Phase 8: real-money readiness, without real money. This records the outside approvals a
-- real-money launch would need and lets staff manage jurisdiction rules. Nothing here can turn
-- on real money: PLATFORM_MODE only accepts "sandbox", and no mainnet network can be inserted
-- (network.is_testnet CHECK). A launch needs a new build, not a database change.

CREATE TABLE compliance_gate (
  code            text PRIMARY KEY,
  title           text NOT NULL,
  description     text NOT NULL,
  owner           text NOT NULL,                       -- who outside engineering delivers it
  sort            integer NOT NULL,
  status          text NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'in_progress', 'met')),
  evidence        text,                                -- reference to the document, certificate or report
  updated_by      uuid REFERENCES app_user(id),
  updated_at      timestamptz,
  CHECK (status <> 'met' OR length(coalesce(evidence, '')) >= 5)
);

INSERT INTO compliance_gate (code, title, description, owner, sort) VALUES
  ('licence', 'Gambling licence', 'A licence for online casino games from the regulator of each target market, covering crypto payments.', 'Founder and legal counsel', 10),
  ('jurisdictions', 'Target jurisdictions and blocked list', 'Markets to serve chosen, each one''s rules (age, KYC tiers, advertising) set, and every other country blocked.', 'Legal counsel', 20),
  ('aml_programme', 'AML/CFT programme and MLRO', 'Written AML policy, risk assessment, appointed money-laundering reporting officer, suspicious-activity reporting route.', 'Compliance officer', 30),
  ('kyc_vendor', 'KYC and sanctions-screening vendor', 'Contract with an identity-verification vendor (document, liveness, PEP and sanctions screening) and its integration tested.', 'Compliance officer and engineering', 40),
  ('custody', 'Custody or payment provider', 'Contract with a regulated custody or crypto payment provider holding keys under a policy engine; no private keys on app servers.', 'Founder and finance', 50),
  ('rng_certification', 'Game and RNG certification', 'Independent test lab report on game maths, RTP and the provably fair RNG.', 'Test lab', 60),
  ('pentest', 'External penetration test', 'Independent penetration test of web, staff console and API, with every high finding fixed and retested.', 'Security firm', 70),
  ('key_review', 'Custody and key-management review', 'Independent review of wallet architecture, key ceremonies, withdrawal policy and incident response.', 'Security firm', 80),
  ('safer_gambling', 'Safer-gambling policy', 'Approved responsible-gambling policy, staff training and the regulator''s self-exclusion scheme connected where required.', 'Compliance officer', 90),
  ('legal_signoff', 'Terms, privacy and legal sign-off', 'Player terms, privacy notice, bonus terms and data-processing agreements approved by counsel.', 'Legal counsel', 100);

INSERT INTO permission (code, description) VALUES ('compliance.manage', 'Manage jurisdictions and go-live gates');
INSERT INTO role_permission (role_code, permission_code) VALUES ('super_admin', 'compliance.manage');
-- Risk staff can read compliance reports (AML large transactions, self-exclusion register).
INSERT INTO role_permission (role_code, permission_code) VALUES ('risk', 'analytics.read') ON CONFLICT DO NOTHING;
