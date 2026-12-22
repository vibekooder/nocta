-- Eight more Raika originals: three slots, keno, wheel, and three climb-and-cash-out games.
-- Slot returns come from simulating packages/fair (see its tests), so their edge is a rounded figure.

-- A slot's top prize is thousands of times the bet, so slots get a higher ceiling per round than the
-- per-currency maximum win. Stakes whose top prize would pass the ceiling are refused.
ALTER TABLE game ADD COLUMN max_payout_factor integer NOT NULL DEFAULT 1 CHECK (max_payout_factor BETWEEN 1 AND 100);

UPDATE game SET sort_order = sort_order + 10;
INSERT INTO game (code, name, kind, house_edge, sort_order, max_payout_factor) VALUES
  ('market',  'Midnight Market', 'instant',   0.04, 1, 10),
  ('yarn',    'Yarn Burst',      'instant',   0.04, 2, 10),
  ('catwalk', 'Cat Walk',        'instant',   0.04, 3, 10),
  ('keno',    'Keno',            'instant',   0.01, 21, 1),
  ('wheel',   'Wheel',           'instant',   0.01, 22, 1),
  ('hilo',    'Hilo',            'multistep', 0.01, 23, 1),
  ('towers',  'Towers',          'multistep', 0.01, 24, 1),
  ('street',  'Street Cat',      'multistep', 0.01, 25, 1);
