ALTER TABLE events ADD COLUMN IF NOT EXISTS brand_primary_color TEXT NOT NULL DEFAULT '#fbbf24';
ALTER TABLE events ADD COLUMN IF NOT EXISTS brand_secondary_color TEXT NOT NULL DEFAULT '#f97316';
ALTER TABLE events ADD COLUMN IF NOT EXISTS cover_image_url TEXT;

COMMENT ON COLUMN events.brand_primary_color IS 'Cor principal hexadecimal da vitrine e ingresso do evento.';
COMMENT ON COLUMN events.brand_secondary_color IS 'Cor secundária hexadecimal da vitrine e ingresso do evento.';
COMMENT ON COLUMN events.cover_image_url IS 'URL HTTPS ou caminho público local para capa do evento.';
