-- The player site says "play money" instead of "sandbox". Wording only.
UPDATE promotion SET name = 'Play-money starter' WHERE name = 'Sandbox starter';
UPDATE promotion SET terms = replace(terms, 'Sandbox test funds only.', 'Play money only.') WHERE terms LIKE '%Sandbox test funds only.%';
