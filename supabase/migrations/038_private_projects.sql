-- ============================================================
-- Migration 038: private projects for sensitive SBUs (Operations, Finance)
-- A sensitive SBU can make its projects private. A private project, and every
-- task in it, is only visible to that SBU's own people, its leaders and super
-- admins. Public projects are visible to everyone as before.
-- Run after 035, 036 and 037. Safe to run more than once.
-- ============================================================

-- SBUs whose projects can be made private
ALTER TABLE public.brands ADD COLUMN IF NOT EXISTS private_projects boolean NOT NULL DEFAULT false;
-- Start with the SBUs already set up like People Ops / Operations and Finance
UPDATE public.brands SET private_projects = true WHERE projects_optional = true;

ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS is_private boolean NOT NULL DEFAULT false;

-- The signed-in person's own SBU
CREATE OR REPLACE FUNCTION public.my_own_sbu_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT brand_id FROM public.users WHERE id = auth.uid();
$$;

-- Can the signed-in person see this project? (public, or private and they're inside its SBU)
CREATE OR REPLACE FUNCTION public.can_see_project(p_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((
    SELECT NOT p.is_private
        OR public.current_user_role() = 'super_admin'
        OR p.created_by = auth.uid()
        OR p.brand_id = public.my_own_sbu_id()
        OR p.brand_id IN (SELECT public.my_managed_sbu_ids())
    FROM public.projects p WHERE p.id = p_id
  ), true);
$$;

GRANT EXECUTE ON FUNCTION public.my_own_sbu_id(), public.can_see_project(uuid) TO authenticated;

-- These are RESTRICTIVE: they apply on top of every other rule, so nothing else can reveal a private project
DROP POLICY IF EXISTS "projects: private stays in its SBU" ON public.projects;
CREATE POLICY "projects: private stays in its SBU" ON public.projects AS RESTRICTIVE FOR SELECT USING (
  NOT is_private
  OR public.current_user_role() = 'super_admin'
  OR created_by = auth.uid()
  OR brand_id = public.my_own_sbu_id()
  OR brand_id IN (SELECT public.my_managed_sbu_ids())
);

DROP POLICY IF EXISTS "tasks: private projects stay in their SBU" ON public.tasks;
CREATE POLICY "tasks: private projects stay in their SBU" ON public.tasks AS RESTRICTIVE FOR SELECT
  USING (project_id IS NULL OR public.can_see_project(project_id));

DROP POLICY IF EXISTS "tasks: no filing into others' private projects" ON public.tasks;
CREATE POLICY "tasks: no filing into others' private projects" ON public.tasks AS RESTRICTIVE FOR INSERT
  WITH CHECK (project_id IS NULL OR public.can_see_project(project_id));

NOTIFY pgrst, 'reload schema';
