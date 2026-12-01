-- D15C: retain is_active from V010 and every historical category/FK.
-- Prevent concurrent writes between the legacy check and index creation.
LOCK TABLE public.job_categories IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM public.job_categories
        GROUP BY lower(btrim(name)) HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION 'Duplicate normalized category names; reconcile before migration.';
    END IF;
END $$;
CREATE UNIQUE INDEX uq_job_categories_normalized_name
    ON public.job_categories (lower(btrim(name)));
