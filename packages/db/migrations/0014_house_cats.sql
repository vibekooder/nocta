-- Raika's automated house cats can speak in chat. NULL is the announcer.
ALTER TABLE chat_message ADD COLUMN bot_name text CHECK (bot_name IS NULL OR kind = 'bot');
CREATE INDEX chat_message_kind ON chat_message (kind, id DESC) WHERE deleted_at IS NULL;
