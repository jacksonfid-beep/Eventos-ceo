-- CEO IA · Eventos & Bilheteria
-- PostgreSQL 14+
-- Esquema inicial para implantação. Pagamentos e integrações externas devem ser
-- confirmados por serviços de backend; este arquivo não representa uma migration aplicada.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE event_status AS ENUM ('draft', 'published', 'cancelled', 'finished', 'encerrado');
-- Mantém os rótulos existentes e acrescenta o encerramento administrativo.
ALTER TYPE event_status ADD VALUE IF NOT EXISTS 'encerrado';
CREATE TYPE order_status AS ENUM ('pending', 'paid', 'cancelled', 'refunded');
CREATE TYPE payment_method AS ENUM ('pix', 'credit_card', 'other', 'cash');
ALTER TYPE payment_method ADD VALUE IF NOT EXISTS 'cash';
CREATE TYPE reservation_status AS ENUM ('reserved', 'confirmed', 'released', 'expired');
CREATE TYPE ticket_status AS ENUM ('valid', 'cancelled', 'refunded');
CREATE TYPE webhook_status AS ENUM ('pending', 'delivered', 'failed', 'needs_review', 'reviewed');

DO $$ BEGIN
  CREATE TYPE event_user_role AS ENUM ('SUPER_ADMIN', 'CONTRATANTE', 'PORTARIA_BAR');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  person_type TEXT CHECK (person_type IS NULL OR person_type IN ('PF','PJ')),
  document_number VARCHAR(14) CHECK (document_number IS NULL OR document_number ~ '^[0-9]{11}([0-9]{3})?$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  category TEXT NOT NULL DEFAULT 'event',
  logo_url TEXT,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ,
  slug TEXT,
  venue_name TEXT NOT NULL,
  venue_address TEXT,
  timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  capacity INTEGER NOT NULL CHECK (capacity > 0),
  status event_status NOT NULL DEFAULT 'draft',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  CHECK (ends_at IS NULL OR ends_at > starts_at)
);

ALTER TABLE events ADD COLUMN IF NOT EXISTS slug TEXT;
ALTER TABLE events ADD COLUMN IF NOT EXISTS contractor_cnpj VARCHAR(14);
ALTER TABLE events ALTER COLUMN contractor_cnpj TYPE VARCHAR(14) USING trim(contractor_cnpj::text);
ALTER TABLE events DROP CONSTRAINT IF EXISTS events_contract_cnpj_check;
DO $$ BEGIN
  ALTER TABLE events ADD CONSTRAINT events_contract_cnpj_check
    CHECK (contractor_cnpj IS NULL OR contractor_cnpj ~ '^[A-Z0-9]{12}[0-9]{2}$');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS events_slug_idx ON events (slug) WHERE slug IS NOT NULL;

-- ADD COLUMN IF NOT EXISTS permite aplicar estas extensões em bancos existentes.
ALTER TABLE events ADD COLUMN IF NOT EXISTS sales_cutoff_at TIMESTAMPTZ;
ALTER TABLE events ADD COLUMN IF NOT EXISTS logo_url TEXT;
ALTER TABLE events ADD COLUMN IF NOT EXISTS final_report_generated_at TIMESTAMPTZ;
ALTER TABLE events ADD COLUMN IF NOT EXISTS platform_fee_percent NUMERIC(5,2);
ALTER TABLE events ADD COLUMN IF NOT EXISTS mp_collector_id TEXT;
ALTER TABLE events ADD COLUMN IF NOT EXISTS contractor_person_type TEXT NOT NULL DEFAULT 'PJ';
ALTER TABLE events ADD COLUMN IF NOT EXISTS contractor_cpf CHAR(11);
ALTER TABLE events ADD COLUMN IF NOT EXISTS bar_module_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE events ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

DO $$ BEGIN
  ALTER TABLE events ADD CONSTRAINT events_platform_fee_percent_check
    CHECK (platform_fee_percent IS NULL OR platform_fee_percent BETWEEN 0 AND 100);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE events ADD CONSTRAINT events_contractor_person_type_check CHECK (contractor_person_type IN ('PF', 'PJ'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

COMMENT ON COLUMN events.timezone IS 'Fuso IANA oficial do evento; timestamps persistidos e comparados como instantes TIMESTAMPTZ.';
COMMENT ON COLUMN events.sales_cutoff_at IS 'Instante absoluto (TIMESTAMPTZ) após o qual novas reservas de ingresso são recusadas.';

-- A função mantém a validação do dígito verificador do CPF no banco, além do cliente.
CREATE FUNCTION is_valid_brazilian_cpf(p_cpf TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
STRICT
AS $$
DECLARE
  v_sum INTEGER := 0;
  v_digit INTEGER;
  v_i INTEGER;
BEGIN
  IF p_cpf !~ '^[0-9]{11}$' OR p_cpf = repeat(substr(p_cpf, 1, 1), 11) THEN
    RETURN FALSE;
  END IF;

  FOR v_i IN 1..9 LOOP
    v_sum := v_sum + substr(p_cpf, v_i, 1)::INTEGER * (11 - v_i);
  END LOOP;
  v_digit := (v_sum * 10) % 11;
  IF v_digit = 10 THEN v_digit := 0; END IF;
  IF v_digit <> substr(p_cpf, 10, 1)::INTEGER THEN RETURN FALSE; END IF;

  v_sum := 0;
  FOR v_i IN 1..10 LOOP
    v_sum := v_sum + substr(p_cpf, v_i, 1)::INTEGER * (12 - v_i);
  END LOOP;
  v_digit := (v_sum * 10) % 11;
  IF v_digit = 10 THEN v_digit := 0; END IF;
  RETURN v_digit = substr(p_cpf, 11, 1)::INTEGER;
END;
$$;

CREATE TABLE participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  cpf CHAR(11) NOT NULL CHECK (is_valid_brazilian_cpf(cpf)),
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
  phone TEXT,
  email TEXT,
  marketing_consent BOOLEAN NOT NULL DEFAULT FALSE,
  marketing_consent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, cpf),
  UNIQUE (id, cpf),
  UNIQUE (id, organization_id),
  CHECK (marketing_consent = FALSE OR marketing_consent_at IS NOT NULL)
);

CREATE TABLE ticket_lots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  price NUMERIC(12,2) NOT NULL CHECK (price >= 0),
  capacity INTEGER NOT NULL CHECK (capacity > 0),
  sold_count INTEGER NOT NULL DEFAULT 0 CHECK (sold_count >= 0),
  reserved_count INTEGER NOT NULL DEFAULT 0 CHECK (reserved_count >= 0),
  sales_start_at TIMESTAMPTZ,
  sales_end_at TIMESTAMPTZ,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, event_id),
  UNIQUE (event_id, name),
  CHECK (sold_count + reserved_count <= capacity),
  CHECK (sales_end_at IS NULL OR sales_start_at IS NULL OR sales_end_at > sales_start_at)
);

CREATE TABLE orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  event_id UUID NOT NULL,
  lot_id UUID NOT NULL,
  quantity SMALLINT NOT NULL CHECK (quantity BETWEEN 1 AND 8),
  amount_total NUMERIC(12,2) NOT NULL CHECK (amount_total >= 0),
  platform_fee_percent NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (platform_fee_percent BETWEEN 0 AND 100),
  platform_fee_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (platform_fee_amount >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'BRL' CHECK (currency = 'BRL'),
  status order_status NOT NULL DEFAULT 'pending',
  payment_method payment_method NOT NULL,
  provider_reference TEXT,
  customer_access_token_hash CHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (event_id, organization_id) REFERENCES events(id, organization_id) ON DELETE RESTRICT,
  FOREIGN KEY (lot_id, event_id) REFERENCES ticket_lots(id, event_id) ON DELETE RESTRICT,
  UNIQUE (id, lot_id),
  CHECK ((status IN ('paid', 'refunded')) = (paid_at IS NOT NULL))
);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS platform_fee_percent NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (platform_fee_percent BETWEEN 0 AND 100);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS platform_fee_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (platform_fee_amount >= 0);
CREATE UNIQUE INDEX IF NOT EXISTS orders_customer_access_token_idx ON orders (customer_access_token_hash) WHERE customer_access_token_hash IS NOT NULL;

CREATE TABLE stock_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL UNIQUE,
  lot_id UUID NOT NULL,
  quantity SMALLINT NOT NULL CHECK (quantity BETWEEN 1 AND 8),
  status reservation_status NOT NULL DEFAULT 'reserved',
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  confirmed_at TIMESTAMPTZ,
  released_at TIMESTAMPTZ,
  FOREIGN KEY (order_id, lot_id) REFERENCES orders(id, lot_id) ON DELETE RESTRICT,
  FOREIGN KEY (lot_id) REFERENCES ticket_lots(id) ON DELETE RESTRICT,
  CHECK ((status = 'confirmed') = (confirmed_at IS NOT NULL))
);

CREATE TABLE tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL,
  lot_id UUID NOT NULL,
  order_id UUID NOT NULL,
  participant_id UUID NOT NULL,
  cpf CHAR(11) NOT NULL CHECK (is_valid_brazilian_cpf(cpf)),
  public_code TEXT NOT NULL UNIQUE DEFAULT upper(encode(gen_random_bytes(16), 'hex')),
  status ticket_status NOT NULL DEFAULT 'valid',
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (lot_id, event_id) REFERENCES ticket_lots(id, event_id) ON DELETE RESTRICT,
  FOREIGN KEY (order_id, lot_id) REFERENCES orders(id, lot_id) ON DELETE RESTRICT,
  FOREIGN KEY (participant_id, cpf) REFERENCES participants(id, cpf) ON UPDATE CASCADE ON DELETE RESTRICT,
  UNIQUE (event_id, cpf),
  UNIQUE (id, event_id)
);

-- A chave única por ingresso torna o check-in idempotente: o mesmo ticket não entra duas vezes.
CREATE TABLE ticket_checkins (
  ticket_id UUID PRIMARY KEY REFERENCES tickets(id) ON DELETE RESTRICT,
  checked_in_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  gate_name TEXT NOT NULL DEFAULT 'Portaria principal',
  operator_reference TEXT,
  device_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
  segment TEXT NOT NULL,
  message_template TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at TIMESTAMPTZ
);

CREATE TABLE webhook_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  event_id UUID REFERENCES events(id) ON DELETE RESTRICT,
  provider TEXT NOT NULL,
  event_type TEXT NOT NULL,
  external_id TEXT NOT NULL,
  payload JSONB NOT NULL,
  status webhook_status NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ,
  UNIQUE (provider, external_id)
);

-- Usuários têm escopo de organização e, opcionalmente, de evento. Armazena-se
-- somente o hash scrypt gerado pela aplicação, nunca senha em claro.
CREATE TABLE IF NOT EXISTS event_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES organizations(id) ON DELETE RESTRICT,
  event_id UUID,
  username TEXT NOT NULL,
  email TEXT CHECK (email IS NULL OR length(trim(email)) > 0),
  role event_user_role NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  password_hash TEXT NOT NULL CHECK (length(password_hash) >= 20),
  access_type TEXT NOT NULL DEFAULT 'TEMPORARY' CHECK (access_type IN ('FIXED','TEMPORARY')),
  starts_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(permissions) = 'array'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (event_id, organization_id) REFERENCES events(id, organization_id) ON DELETE RESTRICT,
  UNIQUE (id, organization_id, event_id),
  CHECK ((role = 'SUPER_ADMIN' AND event_id IS NULL AND organization_id IS NULL AND access_type='FIXED') OR
    (role = 'CONTRATANTE' AND organization_id IS NOT NULL) OR
    (role = 'PORTARIA_BAR' AND organization_id IS NOT NULL AND event_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS event_users_username_idx ON event_users (lower(username));
CREATE UNIQUE INDEX IF NOT EXISTS event_users_global_email_idx
  ON event_users (lower(email)) WHERE role = 'SUPER_ADMIN' AND email IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS event_users_org_email_idx
  ON event_users (organization_id, lower(email)) WHERE event_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS event_users_event_email_idx
  ON event_users (organization_id, event_id, lower(email)) WHERE event_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS organizations_document_idx
  ON organizations (person_type, document_number)
  WHERE person_type IS NOT NULL AND document_number IS NOT NULL;

ALTER TABLE webhook_deliveries ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
ALTER TABLE webhook_deliveries ADD COLUMN IF NOT EXISTS reviewed_by_user_id UUID REFERENCES event_users(id) ON DELETE RESTRICT;

CREATE TABLE auth_login_attempts (
  bucket_hash CHAR(64) PRIMARY KEY CHECK (bucket_hash ~ '^[a-f0-9]{64}$'),
  failed_count SMALLINT NOT NULL CHECK (failed_count BETWEEN 0 AND 100),
  window_started_at TIMESTAMPTZ NOT NULL,
  locked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX auth_login_attempts_updated_at_idx ON auth_login_attempts (updated_at);

CREATE TABLE IF NOT EXISTS security_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
  event_id UUID REFERENCES events(id) ON DELETE SET NULL,
  actor_user_id UUID REFERENCES event_users(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (length(trim(action)) > 0),
  target_type TEXT,
  target_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  ip_hash CHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS security_audit_log_org_created_idx ON security_audit_log(organization_id,created_at DESC);
CREATE INDEX IF NOT EXISTS security_audit_log_event_created_idx ON security_audit_log(event_id,created_at DESC);

CREATE TABLE IF NOT EXISTS bar_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  event_id UUID NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  description TEXT,
  price NUMERIC(12,2) NOT NULL CHECK (price >= 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (event_id, organization_id) REFERENCES events(id, organization_id) ON DELETE RESTRICT,
  UNIQUE (event_id, name),
  UNIQUE (id, event_id)
);

CREATE TABLE IF NOT EXISTS bar_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  event_id UUID NOT NULL,
  created_by_user_id UUID,
  status order_status NOT NULL DEFAULT 'pending',
  amount_total NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (amount_total >= 0),
  payment_method payment_method,
  cash_received NUMERIC(12,2) CHECK (cash_received IS NULL OR cash_received >= 0),
  change_due NUMERIC(12,2) CHECK (change_due IS NULL OR change_due >= 0),
  provider_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (event_id, organization_id) REFERENCES events(id, organization_id) ON DELETE RESTRICT,
  FOREIGN KEY (created_by_user_id, organization_id, event_id)
    REFERENCES event_users(id, organization_id, event_id) ON DELETE RESTRICT,
  UNIQUE (id, event_id)
);

CREATE TABLE IF NOT EXISTS bar_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL,
  bar_order_id UUID NOT NULL,
  product_id UUID NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
  line_total NUMERIC(12,2) NOT NULL CHECK (line_total >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (bar_order_id, event_id) REFERENCES bar_orders(id, event_id) ON DELETE RESTRICT,
  FOREIGN KEY (product_id, event_id) REFERENCES bar_products(id, event_id) ON DELETE RESTRICT,
  UNIQUE (id, event_id)
);

-- Um código não reutilizável por ficha; o consumo pode ser registrado uma única vez.
CREATE TABLE IF NOT EXISTS bar_vouchers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL,
  order_item_id UUID NOT NULL,
  code TEXT NOT NULL UNIQUE DEFAULT upper(encode(gen_random_bytes(16), 'hex')),
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity = 1),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  redeemed_at TIMESTAMPTZ,
  redeemed_by_user_id UUID REFERENCES event_users(id) ON DELETE RESTRICT,
  FOREIGN KEY (order_item_id, event_id) REFERENCES bar_order_items(id, event_id) ON DELETE RESTRICT,
  CHECK ((redeemed_at IS NULL) = (redeemed_by_user_id IS NULL))
);

CREATE TABLE IF NOT EXISTS bar_cash_closures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  event_id UUID NOT NULL,
  closed_by_user_id UUID REFERENCES event_users(id) ON DELETE RESTRICT,
  cash_expected NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cash_expected >= 0),
  cash_declared NUMERIC(12,2) NOT NULL CHECK (cash_declared >= 0),
  pix_total NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (pix_total >= 0),
  card_total NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (card_total >= 0),
  total_sales NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (total_sales >= 0),
  closed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (event_id, organization_id) REFERENCES events(id, organization_id) ON DELETE RESTRICT
);

-- Tokens de contratantes são cifrados fora do banco (KMS/segredo da aplicação).
-- Nenhuma coluna comporta access/refresh token em texto claro.
CREATE TABLE IF NOT EXISTS mp_contractor_tokens (
  event_id UUID PRIMARY KEY REFERENCES events(id) ON DELETE RESTRICT,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  token_ciphertext BYTEA NOT NULL,
  encryption_key_id TEXT NOT NULL,
  encrypted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (event_id, organization_id) REFERENCES events(id, organization_id) ON DELETE RESTRICT
);
COMMENT ON COLUMN mp_contractor_tokens.token_ciphertext IS 'Envelope cifrado dos tokens MP; nunca persistir tokens em texto claro.';

CREATE TABLE IF NOT EXISTS platform_mp_credentials (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton = TRUE),
  client_id TEXT NOT NULL,
  access_token_ciphertext BYTEA NOT NULL,
  encryption_key_id TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON COLUMN platform_mp_credentials.access_token_ciphertext IS 'Access Token da conta principal cifrado em AES-256-GCM; nunca retornar à interface.';

CREATE TABLE IF NOT EXISTS checkout_buyers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  ordinal SMALLINT NOT NULL CHECK (ordinal BETWEEN 1 AND 8),
  cpf CHAR(11) NOT NULL CHECK (is_valid_brazilian_cpf(cpf)),
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
  phone TEXT,
  email TEXT,
  marketing_consent BOOLEAN NOT NULL DEFAULT FALSE,
  privacy_notice_accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (order_id, ordinal),
  UNIQUE (order_id, cpf)
);

ALTER TABLE checkout_buyers ADD COLUMN IF NOT EXISTS privacy_notice_accepted_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Reserva estoque com uma única operação UPDATE sob lock de linha, evitando oversell concorrente.
CREATE OR REPLACE FUNCTION reserve_ticket_stock(
  p_order_id UUID,
  p_quantity INTEGER,
  p_expires_at TIMESTAMPTZ DEFAULT now() + INTERVAL '15 minutes'
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_order orders%ROWTYPE;
  v_event events%ROWTYPE;
  v_reservation_id UUID;
  v_event_capacity INTEGER;
  v_event_used INTEGER;
  v_now TIMESTAMPTZ := statement_timestamp();
BEGIN
  SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.status <> 'pending' THEN
    RAISE EXCEPTION 'Pedido inexistente ou não está pendente';
  END IF;
  IF p_quantity IS DISTINCT FROM v_order.quantity THEN
    RAISE EXCEPTION 'Quantidade da reserva deve corresponder ao pedido';
  END IF;

  -- O lock no evento serializa reservas em lotes diferentes do mesmo evento.
  -- Todos os prazos são comparados como instantes absolutos TIMESTAMPTZ;
  -- events.timezone permanece como o fuso IANA oficial para apresentação/auditoria.
  SELECT * INTO v_event FROM events WHERE id = v_order.event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Evento do pedido não existe';
  END IF;
  IF v_event.status::TEXT <> 'published'
     OR v_event.expires_at IS NOT NULL AND v_event.expires_at <= v_now
     OR v_event.ends_at IS NOT NULL AND v_event.ends_at <= v_now THEN
    RAISE EXCEPTION 'Evento expirado ou fechado (status %, fuso oficial %)',
      v_event.status, v_event.timezone;
  END IF;
  IF v_event.sales_cutoff_at IS NOT NULL AND v_event.sales_cutoff_at < v_now THEN
    RAISE EXCEPTION 'Vendas encerradas em % (fuso oficial %)',
      v_event.sales_cutoff_at, v_event.timezone;
  END IF;
  IF p_expires_at IS NULL OR p_expires_at <= v_now THEN
    RAISE EXCEPTION 'Expiração da reserva deve ser um instante futuro';
  END IF;

  v_event_capacity := v_event.capacity;
  SELECT COALESCE(sum(sold_count + reserved_count), 0)::INTEGER INTO v_event_used
    FROM ticket_lots WHERE event_id = v_order.event_id;
  IF v_event_used + p_quantity > v_event_capacity THEN
    RAISE EXCEPTION 'Capacidade total do evento excedida';
  END IF;

  UPDATE ticket_lots
     SET reserved_count = reserved_count + p_quantity,
         updated_at = now()
   WHERE id = v_order.lot_id
     AND event_id = v_order.event_id
     AND active = TRUE
     AND (sales_start_at IS NULL OR sales_start_at <= v_now)
     AND (sales_end_at IS NULL OR sales_end_at > v_now)
     AND sold_count + reserved_count + p_quantity <= capacity;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Estoque insuficiente ou lote indisponível';
  END IF;

  INSERT INTO stock_reservations (order_id, lot_id, quantity, expires_at)
  VALUES (v_order.id, v_order.lot_id, p_quantity, p_expires_at)
  RETURNING id INTO v_reservation_id;
  RETURN v_reservation_id;
END;
$$;

-- Confirma somente uma reserva válida e converte estoque reservado em vendido na mesma transação.
CREATE FUNCTION confirm_ticket_stock(p_order_id UUID)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_reservation stock_reservations%ROWTYPE;
  v_event_status TEXT;
  v_event_expires_at TIMESTAMPTZ;
  v_event_ends_at TIMESTAMPTZ;
BEGIN
  SELECT e.status::text,e.expires_at,e.ends_at
    INTO v_event_status,v_event_expires_at,v_event_ends_at
    FROM events e JOIN orders o ON o.event_id=e.id
   WHERE o.id=p_order_id
   FOR UPDATE OF e;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Evento do pedido não existe';
  END IF;
  IF v_event_status IN ('encerrado','finished','cancelled')
     OR (v_event_expires_at IS NOT NULL AND v_event_expires_at <= now())
     OR (v_event_ends_at IS NOT NULL AND v_event_ends_at <= now()) THEN
    RAISE EXCEPTION 'Evento encerrado; pagamento aprovado exige reconciliação manual';
  END IF;

  SELECT * INTO v_reservation
    FROM stock_reservations
   WHERE order_id = p_order_id
   FOR UPDATE;
  IF NOT FOUND OR v_reservation.status <> 'reserved' OR v_reservation.expires_at <= now() THEN
    RAISE EXCEPTION 'Reserva ausente, expirada ou já finalizada';
  END IF;

  UPDATE ticket_lots
     SET reserved_count = reserved_count - v_reservation.quantity,
         sold_count = sold_count + v_reservation.quantity,
         updated_at = now()
   WHERE id = v_reservation.lot_id
     AND reserved_count >= v_reservation.quantity;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contagem de estoque reservado inconsistente';
  END IF;

  UPDATE stock_reservations
     SET status = 'confirmed', confirmed_at = now()
   WHERE id = v_reservation.id;
  UPDATE orders SET status = 'paid', paid_at = now(), updated_at = now()
   WHERE id = v_reservation.order_id AND status = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não está pendente para confirmação';
  END IF;
END;
$$;

-- Libera reserva pendente; chamadas repetidas não reduzem estoque novamente.
CREATE FUNCTION release_ticket_stock(p_order_id UUID)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_reservation stock_reservations%ROWTYPE;
BEGIN
  SELECT * INTO v_reservation
    FROM stock_reservations
   WHERE order_id = p_order_id
   FOR UPDATE;
  IF NOT FOUND OR v_reservation.status <> 'reserved' THEN
    RETURN;
  END IF;

  UPDATE ticket_lots
     SET reserved_count = reserved_count - v_reservation.quantity,
         updated_at = now()
   WHERE id = v_reservation.lot_id
     AND reserved_count >= v_reservation.quantity;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contagem de estoque reservado inconsistente';
  END IF;

  UPDATE stock_reservations
     SET status = CASE WHEN expires_at <= now() THEN 'expired'::reservation_status ELSE 'released'::reservation_status END,
         released_at = now()
   WHERE id = v_reservation.id;
  UPDATE orders SET status = 'cancelled', updated_at = now()
   WHERE id = v_reservation.order_id AND status = 'pending';
END;
$$;

CREATE OR REPLACE FUNCTION expire_ticket_reservations(p_limit INTEGER DEFAULT 1000)
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_reservation RECORD;
  v_expired INTEGER := 0;
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 10000 THEN
    RAISE EXCEPTION 'Limite de expiração inválido';
  END IF;
  FOR v_reservation IN
    SELECT sr.id, sr.order_id, sr.lot_id, sr.quantity
      FROM stock_reservations sr
     WHERE sr.status = 'reserved' AND sr.expires_at <= now()
     ORDER BY sr.expires_at, sr.id
     LIMIT p_limit
     FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE ticket_lots SET reserved_count = reserved_count - v_reservation.quantity, updated_at = now()
     WHERE id = v_reservation.lot_id AND reserved_count >= v_reservation.quantity;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Contagem de reserva inconsistente para o lote %', v_reservation.lot_id;
    END IF;
    UPDATE stock_reservations SET status = 'expired', released_at = now()
     WHERE id = v_reservation.id AND status = 'reserved';
    IF FOUND THEN
      UPDATE orders SET status = 'cancelled', updated_at = now()
       WHERE id = v_reservation.order_id AND status = 'pending';
      v_expired := v_expired + 1;
    END IF;
  END LOOP;
  RETURN v_expired;
END;
$$;
COMMENT ON FUNCTION expire_ticket_reservations(INTEGER) IS
  'Libera reservas vencidas e cancela pedidos pendentes de forma idempotente.';

CREATE INDEX events_organization_status_idx ON events (organization_id, status, starts_at);
CREATE INDEX ticket_lots_event_active_idx ON ticket_lots (event_id, active);
CREATE INDEX participants_organization_name_idx ON participants (organization_id, lower(full_name));
CREATE INDEX orders_event_created_idx ON orders (event_id, created_at DESC);
CREATE INDEX tickets_event_status_idx ON tickets (event_id, status);
CREATE INDEX webhook_deliveries_pending_idx ON webhook_deliveries (status, received_at) WHERE status IN ('pending', 'failed', 'needs_review');
CREATE INDEX IF NOT EXISTS stock_reservations_expiration_idx ON stock_reservations (expires_at, id) WHERE status = 'reserved';
CREATE INDEX IF NOT EXISTS bar_products_event_active_idx ON bar_products (event_id, active);
CREATE INDEX IF NOT EXISTS bar_orders_event_created_idx ON bar_orders (event_id, created_at DESC);
CREATE INDEX IF NOT EXISTS bar_order_items_order_idx ON bar_order_items (bar_order_id);
CREATE INDEX IF NOT EXISTS bar_vouchers_event_code_idx ON bar_vouchers (event_id, code);

COMMIT;
