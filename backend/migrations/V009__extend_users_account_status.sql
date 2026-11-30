-- D02 foundation reused by D15. Existing accounts have no recorded lock evidence.
ALTER TABLE public.users
    ADD COLUMN account_status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
    ADD COLUMN locked_at TIMESTAMPTZ,
    ADD COLUMN locked_by BIGINT REFERENCES public.users(user_id) ON DELETE RESTRICT,
    ADD COLUMN lock_reason TEXT,
    ADD COLUMN unlocked_at TIMESTAMPTZ,
    ADD COLUMN unlocked_by BIGINT REFERENCES public.users(user_id) ON DELETE RESTRICT,
    ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0,
    ADD CONSTRAINT chk_users_account_status CHECK (account_status IN ('ACTIVE', 'LOCKED')),
    ADD CONSTRAINT chk_users_token_version CHECK (token_version >= 0),
    ADD CONSTRAINT chk_users_lock_metadata CHECK (
        (locked_at IS NULL AND locked_by IS NULL AND lock_reason IS NULL)
        OR (locked_at IS NOT NULL AND locked_by IS NOT NULL
            AND lock_reason IS NOT NULL AND btrim(lock_reason) <> '' AND lock_reason = btrim(lock_reason))
    ),
    ADD CONSTRAINT chk_users_unlock_metadata CHECK (
        (unlocked_at IS NULL AND unlocked_by IS NULL)
        OR (unlocked_at IS NOT NULL AND unlocked_by IS NOT NULL)
    ),
    ADD CONSTRAINT chk_users_locked_requires_metadata CHECK (account_status <> 'LOCKED' OR locked_at IS NOT NULL);

CREATE INDEX idx_users_role_account_status_v4 ON public.users(role, account_status, user_id);
