-- D05 / BR43, BR46, BR50: preserve legacy content, lifecycle and applications.
-- No evidence of prior moderation: legacy jobs remain unpublished PENDING.
ALTER TABLE public.job_posts
    ADD COLUMN province_code VARCHAR(16) REFERENCES public.administrative_provinces(province_code) ON DELETE RESTRICT,
    ADD COLUMN ward_code VARCHAR(16),
    ADD COLUMN moderation_status VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    ADD COLUMN moderation_reason TEXT,
    ADD COLUMN moderated_at TIMESTAMPTZ,
    ADD COLUMN moderated_by BIGINT REFERENCES public.users(user_id) ON DELETE RESTRICT,
    ADD CONSTRAINT chk_jobs_ward_parent CHECK (ward_code IS NULL OR province_code IS NOT NULL),
    ADD CONSTRAINT fk_jobs_province_ward FOREIGN KEY (province_code, ward_code)
        REFERENCES public.administrative_wards(province_code, ward_code) ON DELETE RESTRICT,
    ADD CONSTRAINT chk_jobs_moderation_status CHECK (moderation_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    ADD CONSTRAINT chk_jobs_moderation_metadata CHECK (
        (moderation_status = 'PENDING' AND moderated_by IS NULL AND moderated_at IS NULL AND moderation_reason IS NULL)
        OR (moderation_status = 'APPROVED' AND moderated_by IS NOT NULL AND moderated_at IS NOT NULL AND moderation_reason IS NULL)
        OR (moderation_status = 'REJECTED' AND moderated_by IS NOT NULL AND moderated_at IS NOT NULL
            AND moderation_reason IS NOT NULL AND char_length(btrim(moderation_reason)) BETWEEN 1 AND 1000)
    );
