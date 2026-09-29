-- Secure opaque QR credentials and hospital-scoped rotation settings.
-- Apply after the three-table consolidation migration.
BEGIN;
CREATE TABLE IF NOT EXISTS public.qr_rotation_settings (
  hospital_domain_id varchar(50) PRIMARY KEY,
  rotation_hours integer NOT NULL DEFAULT 720 CHECK (rotation_hours BETWEEN 1 AND 8760),
  rotation_minutes integer NOT NULL DEFAULT 43200 CONSTRAINT qr_rotation_minutes_range CHECK (rotation_minutes BETWEEN 1 AND 525600),
  -- Authenticated staff UUID recorded by the trusted API; do not couple this
  -- configuration table to staff ownership across separately managed tables.
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.qr_patient_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_domain_id varchar(50) NOT NULL,
  patient_id uuid NOT NULL,
  token_hash char(64) NOT NULL UNIQUE,
  token_ciphertext text NOT NULL,
  token_iv varchar(24) NOT NULL,
  token_tag varchar(32) NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  last_scanned_at timestamptz,
  CONSTRAINT qr_patient_tokens_patient_hospital_fk FOREIGN KEY (patient_id,hospital_domain_id)
    REFERENCES public.patients(id,hospital_domain_id) ON DELETE RESTRICT,
  CONSTRAINT qr_patient_tokens_expiry_check CHECK (expires_at > issued_at)
);
CREATE INDEX IF NOT EXISTS qr_patient_tokens_patient_expiry_idx
  ON public.qr_patient_tokens(hospital_domain_id,patient_id,expires_at DESC)
  WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS qr_patient_tokens_hash_idx
  ON public.qr_patient_tokens(token_hash) WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS qr_patient_tokens_one_active_idx
  ON public.qr_patient_tokens(hospital_domain_id,patient_id) WHERE revoked_at IS NULL;

GRANT SELECT,INSERT,UPDATE,DELETE ON public.qr_rotation_settings,public.qr_patient_tokens TO careflow_app;

COMMIT;
