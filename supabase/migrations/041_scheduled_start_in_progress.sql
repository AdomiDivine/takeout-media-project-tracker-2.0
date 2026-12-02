-- ============================================================
-- Migration 041: scheduled tasks
--   1. On their start date they move straight to In Progress (was Pending).
--   2. Until then only the people on the task (who scheduled it, and anyone
--      they put on it) can see it: not admins, leaders or super admins.
-- Run after 029. Safe to run more than once.
-- ============================================================

CREATE OR REPLACE FUNCTION public.activate_scheduled_tasks()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n integer;
BEGIN
  UPDATE public.tasks
  SET status = 'in_progress'
  WHERE status = 'scheduled'
    AND deleted_at IS NULL
    AND (start_date IS NULL OR start_date <= (now() AT TIME ZONE 'Africa/Lagos')::date);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

-- RESTRICTIVE: applies on top of every other rule (including "super admins see all")
DROP POLICY IF EXISTS "tasks: scheduled ones stay with their people" ON public.tasks;
CREATE POLICY "tasks: scheduled ones stay with their people" ON public.tasks AS RESTRICTIVE FOR SELECT USING (
  status <> 'scheduled'
  OR created_by = auth.uid()
  OR id IN (SELECT public.my_task_member_task_ids())
);

-- Catch up anything whose start date has already passed
SELECT public.activate_scheduled_tasks();

NOTIFY pgrst, 'reload schema';
