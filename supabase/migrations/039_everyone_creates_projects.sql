-- ============================================================
-- Migration 039: everyone can create projects (same as 021, made sure)
-- Members in every SBU, including Operations and Finance, can create projects
-- and edit or delete the ones they created. Safe to run more than once.
-- ============================================================

DROP POLICY IF EXISTS "projects: authenticated can create" ON public.projects;
CREATE POLICY "projects: authenticated can create" ON public.projects
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND created_by = auth.uid());

DROP POLICY IF EXISTS "projects: creator can update own" ON public.projects;
CREATE POLICY "projects: creator can update own" ON public.projects
  FOR UPDATE USING (created_by = auth.uid());

DROP POLICY IF EXISTS "projects: creator can delete own" ON public.projects;
CREATE POLICY "projects: creator can delete own" ON public.projects
  FOR DELETE USING (created_by = auth.uid());

NOTIFY pgrst, 'reload schema';
