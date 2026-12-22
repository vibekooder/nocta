-- Sixteen more Raika originals: four slots, seven one-tap games, four climb-and-cash-out games and video poker.
-- Slot returns come from simulating packages/fair (see its tests), so their edge is a rounded figure.
-- Video poker's edge is the return with the best possible holds.

UPDATE game SET sort_order = sort_order + 10 WHERE code NOT IN ('market', 'yarn', 'catwalk');
INSERT INTO game (code, name, kind, house_edge, sort_order, max_payout_factor) VALUES
  ('temple',  'Cat Temple',         'instant',   0.04,   4, 10),
  ('haul',    'Golden Haul',        'instant',   0.04,   5, 10),
  ('ways',    'Rooftop Ways',       'instant',   0.04,   6, 10),
  ('triple',  'Triple Paw',         'instant',   0.04,   7, 10),
  ('race',    'Cat Race',           'instant',   0.01,  41, 1),
  ('crates',  'Crates',             'instant',   0.01,  42, 1),
  ('balloon', 'Balloon',            'multistep', 0.01,  43, 1),
  ('alley',   'Snake Alley',        'multistep', 0.01,  44, 1),
  ('rps',     'Paw Paper Scissors', 'multistep', 0.01,  45, 1),
  ('cups',    'Fish Cups',          'multistep', 0.01,  46, 1),
  ('gems',    'Gems',               'instant',   0.01,  47, 1),
  ('scratch', 'Lucky Scratch',      'instant',   0.01,  48, 1),
  ('bigsix',  'Big Six',            'instant',   0.01,  49, 1),
  ('poker',   'Video Poker',        'multistep', 0.0046, 50, 10),
  ('sicbo',   'Sic Bo',             'instant',   0.01,  51, 1),
  ('versus',  'Cat vs Dog',         'instant',   0.01,  52, 1);
-- Low-edge table games count for less towards bonus wagering, like blackjack, baccarat and roulette.
UPDATE game SET wagering_weight = 0.1 WHERE code IN ('poker', 'sicbo', 'versus');
