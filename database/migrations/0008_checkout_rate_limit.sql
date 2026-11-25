CREATE TABLE IF NOT EXISTS checkout_attempts (
  bucket_hash CHAR(64) PRIMARY KEY,
  attempt_count INTEGER NOT NULL CHECK (attempt_count >= 0),
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS checkout_attempts_updated_idx ON checkout_attempts(updated_at);
