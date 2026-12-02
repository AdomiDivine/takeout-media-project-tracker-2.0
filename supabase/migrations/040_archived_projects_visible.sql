-- ============================================================
-- Migration 040: archived projects stay visible to the people involved
-- Members could only see active projects, so archived ones vanished for them.
-- Now anyone can still see a project (any status) that they created, lead,
-- worked on, or that belongs to their own SBU. Private projects stay private
-- (the restrictive rule from 038 still applies). Run after 038.
-- Safe to run more than once.
-- ============================================================

CREATE OR REPLACE FUNCTION public.my_own_sbu_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT brand_id FROM public.users WHERE id = auth.uid();
$$;

-- Projects the signed-in person has (or had) a task in
CREATE OR REPLACE FUNCTION public.my_project_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT t.project_id FROM public.tasks t
  WHERE t.project_id IS NOT NULL
    AND (t.created_by = auth.uid() OR t.id IN (SELECT task_id FROM public.task_members WHERE user_id = auth.uid()));
$$;

GRANT EXECUTE ON FUNCTION public.my_own_sbu_id(), public.my_project_ids() TO authenticated;

DROP POLICY IF EXISTS "projects: see the ones you're part of" ON public.projects;
CREATE POLICY "projects: see the ones you're part of" ON public.projects FOR SELECT USING (
  created_by = auth.uid()
  OR team_lead_id = auth.uid()
  OR brand_id = public.my_own_sbu_id()
  OR id IN (SELECT public.my_project_ids())
);

NOTIFY pgrst, 'reload schema';
