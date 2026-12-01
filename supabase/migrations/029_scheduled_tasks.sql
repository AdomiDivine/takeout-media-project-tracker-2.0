-- ============================================================
-- Migration 029: "Scheduled" tasks
-- A task logged with a future start date is "scheduled": only the people on
-- it can see it. On its start date it automatically becomes "pending" (and
-- admins can see it). Moving it on the board also takes it out of scheduled.
--
-- Run in TWO steps (Postgres needs the new status saved before it's used):
--   Step 1: run the ALTER TYPE line on its own.
--   Step 2: run everything below it.
-- ============================================================

-- ─── Step 1 ────────────────────────────────────────────────
ALTER TYPE public.task_status ADD VALUE IF NOT EXISTS 'scheduled';


-- ─── Step 2 ────────────────────────────────────────────────

-- Turns scheduled tasks into pending once their start date arrives (Lagos time)
CREATE OR REPLACE FUNCTION public.activate_scheduled_tasks()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n integer;
BEGIN
  UPDATE public.tasks
  SET status = 'pending'
  WHERE status = 'scheduled'
    AND deleted_at IS NULL
    AND (start_date IS NULL OR start_date <= (now() AT TIME ZONE 'Africa/Lagos')::date);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

-- Run it every night just after midnight Lagos time (23:01 UTC)
SELECT cron.unschedule('activate-scheduled-tasks')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'activate-scheduled-tasks');
SELECT cron.schedule('activate-scheduled-tasks', '1 23 * * *', $$ SELECT public.activate_scheduled_tasks(); $$);

-- One-time clean-up: existing untouched tasks with a future start date become scheduled
UPDATE public.tasks
SET status = 'scheduled'
WHERE status = 'pending'
  AND COALESCE(progress, 0) = 0
  AND deleted_at IS NULL
  AND start_date > (now() AT TIME ZONE 'Africa/Lagos')::date;
