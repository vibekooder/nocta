-- Blackjack gained split, double after split and insurance. The house edge of these rules with best play is
-- 0.570% (exact, infinite deck). Rakeback is computed from this number, so it has to match.
UPDATE game SET house_edge = 0.00570 WHERE code = 'blackjack';
