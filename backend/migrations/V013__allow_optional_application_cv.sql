-- D08: preserve existing CV metadata and uniqueness; absence is all-or-none.
ALTER TABLE public.applications
  ALTER COLUMN cv_storage_key DROP NOT NULL,
  ALTER COLUMN cv_original_name DROP NOT NULL,
  ALTER COLUMN cv_mime_type DROP NOT NULL,
  ALTER COLUMN cv_size_bytes DROP NOT NULL,
  ADD CONSTRAINT chk_application_cv_complete CHECK (
    num_nonnulls(cv_storage_key,cv_original_name,cv_mime_type,cv_size_bytes) IN (0,4)
  ),
  ADD CONSTRAINT chk_application_cv_key CHECK (cv_storage_key IS NULL OR btrim(cv_storage_key) <> '');
