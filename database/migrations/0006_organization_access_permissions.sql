ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS person_type TEXT,
  ADD COLUMN IF NOT EXISTS document_number VARCHAR(14);

DO $$ BEGIN
  ALTER TABLE organizations ADD CONSTRAINT organizations_person_type_check
    CHECK (person_type IS NULL OR person_type IN ('PF', 'PJ'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE organizations ADD CONSTRAINT organizations_document_number_check
    CHECK (document_number IS NULL OR document_number ~ '^[0-9]{11}([0-9]{3})?$');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS organizations_document_idx
  ON organizations (person_type, document_number)
  WHERE person_type IS NOT NULL AND document_number IS NOT NULL;

ALTER TABLE event_users
  ADD COLUMN IF NOT EXISTS access_type TEXT NOT NULL DEFAULT 'TEMPORARY',
  ADD COLUMN IF NOT EXISTS starts_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE event_users DROP CONSTRAINT IF EXISTS event_users_check;
ALTER TABLE event_users DROP CONSTRAINT IF EXISTS event_users_scope_check;
DO $$ BEGIN
  ALTER TABLE event_users ADD CONSTRAINT event_users_access_type_check
    CHECK (access_type IN ('FIXED', 'TEMPORARY'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE event_users ADD CONSTRAINT event_users_permissions_check
    CHECK (jsonb_typeof(permissions) = 'array');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE event_users ADD CONSTRAINT event_users_scope_check
    CHECK (
      (role = 'SUPER_ADMIN' AND event_id IS NULL AND organization_id IS NULL AND access_type = 'FIXED') OR
      (role = 'CONTRATANTE' AND organization_id IS NOT NULL) OR
      (role = 'PORTARIA_BAR' AND organization_id IS NOT NULL AND event_id IS NOT NULL)
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS event_users_org_active_idx
  ON event_users (organization_id, active, access_type);
CREATE INDEX IF NOT EXISTS event_users_expiry_idx
  ON event_users (expires_at) WHERE expires_at IS NOT NULL;
