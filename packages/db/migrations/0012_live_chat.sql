-- Live chat and the live bets stream.

CREATE TABLE chat_message (
  id              bigserial PRIMARY KEY,
  user_id         uuid REFERENCES app_user(id) ON DELETE CASCADE,  -- NULL for the house bot
  kind            text NOT NULL CHECK (kind IN ('player', 'bot')),
  body            text NOT NULL CHECK (length(body) BETWEEN 1 AND 300),
  created_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz,
  deleted_by      uuid REFERENCES app_user(id) ON DELETE SET NULL,
  CHECK ((kind = 'bot') = (user_id IS NULL))
);
CREATE INDEX chat_message_visible ON chat_message (id DESC) WHERE deleted_at IS NULL;
CREATE INDEX chat_message_created ON chat_message (created_at);

CREATE TABLE chat_mute (
  user_id         uuid PRIMARY KEY REFERENCES app_user(id) ON DELETE CASCADE,
  until           timestamptz NOT NULL,
  reason          text NOT NULL,
  muted_by        uuid REFERENCES app_user(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- The live feed reads the newest settled rounds every second.
CREATE INDEX game_round_settled ON game_round (settled_at DESC) WHERE status = 'settled';
