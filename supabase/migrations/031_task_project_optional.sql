-- ============================================================
-- Migration 031: a task doesn't have to belong to a project
-- (e.g. People Ops or Finance work). Safe to run more than once.
-- ============================================================

ALTER TABLE public.tasks ALTER COLUMN project_id DROP NOT NULL;

NOTIFY pgrst, 'reload schema';
