-- Permite revogar sessões já emitidas (logout e troca de senha) sem guardar tokens.
ALTER TABLE event_users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 1;
