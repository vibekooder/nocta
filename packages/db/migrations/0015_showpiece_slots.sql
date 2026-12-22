-- Three showpiece slots, first in the lobby. Their edge is a rounded figure from simulating packages/fair.

UPDATE game SET sort_order = sort_order + 3;
INSERT INTO game (code, name, kind, house_edge, sort_order, max_payout_factor) VALUES
  ('storm', 'Stormclaw',   'instant', 0.04, 1, 10),
  ('ember', 'Ember Wyrm',  'instant', 0.04, 2, 10),
  ('abyss', 'Abyss Eight', 'instant', 0.04, 3, 10);
