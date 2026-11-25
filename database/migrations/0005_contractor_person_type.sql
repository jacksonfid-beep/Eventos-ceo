ALTER TABLE events
  ADD COLUMN IF NOT EXISTS contractor_person_type TEXT NOT NULL DEFAULT 'PJ',
  ADD COLUMN IF NOT EXISTS contractor_cpf CHAR(11);

DO $$ BEGIN
  ALTER TABLE events ADD CONSTRAINT events_contractor_person_type_check
    CHECK (contractor_person_type IN ('PF', 'PJ'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE events ADD CONSTRAINT events_contractor_cpf_check
    CHECK (contractor_cpf IS NULL OR contractor_cpf ~ '^[0-9]{11}$');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS events_contractor_cpf_idx
  ON events (contractor_cpf) WHERE contractor_cpf IS NOT NULL;
