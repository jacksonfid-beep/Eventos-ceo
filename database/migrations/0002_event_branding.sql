ALTER TABLE events ADD COLUMN IF NOT EXISTS logo_url TEXT;
COMMENT ON COLUMN events.logo_url IS 'URL HTTPS ou caminho público local para a identidade visual específica do evento.';
