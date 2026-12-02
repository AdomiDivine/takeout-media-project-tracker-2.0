-- ============================================================
-- Migration 037: a task belongs to its people's SBUs, not its project's SBU
-- Divine (Design Teem) and Samson (Ingene Studios) both work on Hey Elijah
-- (a Takeout Media project): Divine's tasks show to Design Teem's leaders,
-- Samson's to Ingene Studios' leaders, and a task they share shows to both.
-- Takeout Media's leaders only see their own people's tasks on it.
-- Run after 035 and 036. Safe to run more than once.
-- ============================================================

CREATE OR REPLACE FUNCTION public.my_sbu_task_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id FROM public.tasks t WHERE t.created_by IN (SELECT public.my_sbu_people_ids())
  UNION
  SELECT tm.task_id FROM public.task_members tm WHERE tm.user_id IN (SELECT public.my_sbu_people_ids());
$$;

NOTIFY pgrst, 'reload schema';
