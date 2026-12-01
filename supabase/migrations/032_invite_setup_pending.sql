-- ============================================================
-- Migration 032: people invited before the invite fix who never set a
-- password get sent back to /accept-invite to finish (instead of
-- being let straight into the app). Safe to run more than once.
-- ============================================================

UPDATE auth.users
SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || '{"setup_pending": true}'::jsonb
WHERE invited_at IS NOT NULL
  AND (encrypted_password IS NULL OR encrypted_password = '')
RETURNING email;
