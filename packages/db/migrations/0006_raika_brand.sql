-- Rebrand to Raika: the no-deposit starter code becomes RAIKA10. NOCTA10 stays in the table
-- (existing grants reference it and keep the exact terms they accepted) but is no longer offered.
-- Both codes share a family, so a player who used one cannot claim the other.
ALTER TABLE promotion ADD COLUMN family text;
UPDATE promotion SET family = code;
ALTER TABLE promotion ALTER COLUMN family SET NOT NULL;

INSERT INTO promotion (code, name, kind, match_pct, amount_usd, min_deposit_usd, wagering_multiple, valid_days, terms_version, terms, family)
SELECT 'RAIKA10', name, kind, match_pct, amount_usd, min_deposit_usd, wagering_multiple, valid_days, '2026-12-b', terms, 'STARTER'
  FROM promotion WHERE code = 'NOCTA10';
UPDATE promotion SET active = false, family = 'STARTER' WHERE code = 'NOCTA10';
