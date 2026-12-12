-- Secure Document Vault — aligned to the live Supabase `public.st_*` schema.
-- The unified portal runs against public.st_profiles / public.st_* tables, so
-- this migration creates public.st_secure_documents (NOT a separate
-- `securetrust` schema) with owner-only RLS. The Express backend
-- (backend/routes/documents.js) uses these tables in PostgreSQL mode.
--
-- Prerequisites: public.st_profiles exists (created by the portal schema).
-- Storage: encrypted blobs go to the PRIVATE Supabase Storage bucket
-- `secure-documents` via the backend service role. Never store plaintext.
BEGIN;

CREATE TABLE IF NOT EXISTS public.st_secure_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES public.st_profiles(id) ON DELETE CASCADE,
  document_category text NOT NULL CHECK (document_category IN (
    'identity_document','beneficiary_card','family_verification','healthcare_document',
    'medical_record','claim_document','supporting_document','verification_evidence','other')),
  encrypted_storage_path text NOT NULL,
  original_file_hash char(64) NOT NULL CHECK (original_file_hash ~ '^[0-9a-f]{64}$'),
  encrypted_file_hash char(64) NOT NULL CHECK (encrypted_file_hash ~ '^[0-9a-f]{64}$'),
  encryption_algorithm varchar(50) NOT NULL DEFAULT 'AES-256-GCM',
  encryption_version smallint NOT NULL DEFAULT 1 CHECK (encryption_version > 0),
  wrapped_key_reference jsonb NOT NULL,
  blockchain_transaction_id varchar(255),
  document_status text NOT NULL DEFAULT 'active' CHECK (document_status IN ('active','revoked','expired','transferred','archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_st_secure_documents_owner ON public.st_secure_documents(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_st_secure_documents_status ON public.st_secure_documents(document_status);
CREATE INDEX IF NOT EXISTS idx_st_secure_documents_created ON public.st_secure_documents(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_st_secure_documents_blockchain_tx ON public.st_secure_documents(blockchain_transaction_id);

CREATE TABLE IF NOT EXISTS public.st_document_access_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.st_secure_documents(id) ON DELETE CASCADE,
  actor_user_id uuid NOT NULL REFERENCES public.st_profiles(id) ON DELETE CASCADE,
  access_action varchar(50) NOT NULL CHECK (access_action IN ('upload','download','decrypt','verify','revoke','transfer','replace','delete')),
  access_result varchar(20) NOT NULL CHECK (access_result IN ('success','denied','failed')),
  ip_address varchar(45),
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_st_doc_access_document ON public.st_document_access_events(document_id);
CREATE INDEX IF NOT EXISTS idx_st_doc_access_actor ON public.st_document_access_events(actor_user_id);

-- Data API grants (service_role = backend; authenticated = owner reads only)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.st_secure_documents TO service_role;
GRANT SELECT ON TABLE public.st_secure_documents TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.st_document_access_events TO service_role;
GRANT SELECT ON TABLE public.st_document_access_events TO authenticated;

ALTER TABLE public.st_secure_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.st_document_access_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "st_secure_documents_owner_select" ON public.st_secure_documents;
CREATE POLICY "st_secure_documents_owner_select" ON public.st_secure_documents
  FOR SELECT TO authenticated USING (owner_user_id = auth.uid());
DROP POLICY IF EXISTS "st_secure_documents_owner_insert" ON public.st_secure_documents;
CREATE POLICY "st_secure_documents_owner_insert" ON public.st_secure_documents
  FOR INSERT TO authenticated WITH CHECK (owner_user_id = auth.uid());
DROP POLICY IF EXISTS "st_secure_documents_owner_update" ON public.st_secure_documents;
CREATE POLICY "st_secure_documents_owner_update" ON public.st_secure_documents
  FOR UPDATE TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());

DROP POLICY IF EXISTS "st_doc_access_owner_select" ON public.st_document_access_events;
CREATE POLICY "st_doc_access_owner_select" ON public.st_document_access_events
  FOR SELECT TO authenticated USING (actor_user_id = auth.uid());
DROP POLICY IF EXISTS "st_doc_access_owner_insert" ON public.st_document_access_events;
CREATE POLICY "st_doc_access_owner_insert" ON public.st_document_access_events
  FOR INSERT TO authenticated WITH CHECK (actor_user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.st_touch_secure_documents_updated_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS st_secure_documents_touch_updated_at ON public.st_secure_documents;
CREATE TRIGGER st_secure_documents_touch_updated_at BEFORE UPDATE ON public.st_secure_documents
  FOR EACH ROW WHEN (OLD IS DISTINCT FROM NEW) EXECUTE FUNCTION public.st_touch_secure_documents_updated_at();

COMMIT;
