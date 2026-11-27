-- Eventos de teste: compras simuladas, sem Mercado Pago e sem cobrança.
-- A marcação só pode ser definida na criação do evento (Super Admin) e
-- nunca é alterada por nenhuma rota; eventos reais permanecem is_test=FALSE.
ALTER TABLE events ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT FALSE;
COMMENT ON COLUMN events.is_test IS 'TRUE = evento de teste. O checkout simula a aprovação do pagamento localmente e não inicia nenhuma cobrança.';
CREATE INDEX IF NOT EXISTS events_is_test_idx ON events (is_test) WHERE is_test = TRUE;
