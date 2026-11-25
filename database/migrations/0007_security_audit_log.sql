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
CREATE INDEX IF NOT EXISTS security_audit_log_actor_created_idx ON security_audit_log(actor_user_id,created_at DESC);
REVOKE UPDATE, DELETE ON security_audit_log FROM PUBLIC;
