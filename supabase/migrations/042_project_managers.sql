-- ============================================================
-- Migration 042: project managers (projects.team_lead_id)
--   - Admins (super admins, or the SBU's leaders) pick a project's manager.
--     A manager must be a member; for a private project, a member of its SBU.
--   - A project manager can edit (name, description, picture, status) and
--     archive/restore their project, and see every task in it (whoever made it),
--     but nothing else about those people.
--   - Members can no longer edit projects they created; deleting is for super
--     admins and the SBU's leaders.
-- Run after 038 and 040. Safe to run more than once.
-- ============================================================

-- Projects the signed-in person manages
CREATE OR REPLACE FUNCTION public.my_led_project_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.projects WHERE team_lead_id = auth.uid();
$$;

-- Tasks in the projects the signed-in person manages
CREATE OR REPLACE FUNCTION public.my_led_project_task_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id FROM public.tasks t WHERE t.project_id IN (SELECT public.my_led_project_ids());
$$;

GRANT EXECUTE ON FUNCTION public.my_led_project_ids(), public.my_led_project_task_ids() TO authenticated;

-- Project managers see every task in their projects, and who is on them
-- (scheduled tasks still stay with their people: the restrictive rule from 041 applies)
DROP POLICY IF EXISTS "tasks: project managers see their projects" ON public.tasks;
CREATE POLICY "tasks: project managers see their projects" ON public.tasks FOR SELECT
  USING (deleted_at IS NULL AND id IN (SELECT public.my_led_project_task_ids()));

DROP POLICY IF EXISTS "task_members: project managers see" ON public.task_members;
CREATE POLICY "task_members: project managers see" ON public.task_members FOR SELECT
  USING (task_id IN (SELECT public.my_led_project_task_ids()));

-- A private project's manager can see it too
CREATE OR REPLACE FUNCTION public.can_see_project(p_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((
    SELECT NOT p.is_private
        OR public.current_user_role() = 'super_admin'
        OR p.created_by = auth.uid()
        OR p.team_lead_id = auth.uid()
        OR p.brand_id = public.my_own_sbu_id()
        OR p.brand_id IN (SELECT public.my_managed_sbu_ids())
    FROM public.projects p WHERE p.id = p_id
  ), true);
$$;

DROP POLICY IF EXISTS "projects: private stays in its SBU" ON public.projects;
CREATE POLICY "projects: private stays in its SBU" ON public.projects AS RESTRICTIVE FOR SELECT USING (
  NOT is_private
  OR public.current_user_role() = 'super_admin'
  OR created_by = auth.uid()
  OR team_lead_id = auth.uid()
  OR brand_id = public.my_own_sbu_id()
  OR brand_id IN (SELECT public.my_managed_sbu_ids())
);

-- Who can edit and delete projects
DROP POLICY IF EXISTS "projects: creator can update own" ON public.projects;
DROP POLICY IF EXISTS "projects: creator can delete own" ON public.projects;
DROP POLICY IF EXISTS "projects: project manager edits" ON public.projects;
CREATE POLICY "projects: project manager edits" ON public.projects FOR UPDATE USING (team_lead_id = auth.uid());

-- Guard: only admins pick managers or change a project's SBU/privacy; managers must be members
CREATE OR REPLACE FUNCTION public.guard_project_changes()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  is_admin_for boolean;
  lead_role text;
  lead_sbu uuid;
BEGIN
  -- The SQL editor and the app's server aren't limited
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;

  is_admin_for := public.current_user_role() = 'super_admin'
    OR COALESCE(CASE WHEN TG_OP = 'UPDATE' THEN OLD.brand_id ELSE NEW.brand_id END, '00000000-0000-0000-0000-000000000000'::uuid)
       IN (SELECT public.my_managed_sbu_ids());

  IF TG_OP = 'INSERT' AND NOT is_admin_for THEN
    NEW.team_lead_id := NULL;  -- members can't pick a project manager
  END IF;

  IF TG_OP = 'UPDATE' AND NOT is_admin_for AND (
       NEW.team_lead_id IS DISTINCT FROM OLD.team_lead_id
    OR NEW.brand_id     IS DISTINCT FROM OLD.brand_id
    OR NEW.is_private   IS DISTINCT FROM OLD.is_private
  ) THEN
    RAISE EXCEPTION 'Only admins can change a project''s manager, SBU or who can see it';
  END IF;

  IF NEW.team_lead_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.team_lead_id IS DISTINCT FROM OLD.team_lead_id
                                       OR NEW.is_private IS DISTINCT FROM OLD.is_private
                                       OR NEW.brand_id IS DISTINCT FROM OLD.brand_id) THEN
    SELECT role::text, brand_id INTO lead_role, lead_sbu FROM public.users WHERE id = NEW.team_lead_id;
    IF lead_role IS DISTINCT FROM 'member' THEN
      RAISE EXCEPTION 'A project manager must be a member, not an admin';
    END IF;
    IF NEW.is_private AND NEW.brand_id IS NOT NULL AND lead_sbu IS DISTINCT FROM NEW.brand_id THEN
      RAISE EXCEPTION 'A private project''s manager must be in its SBU';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_project_changes ON public.projects;
CREATE TRIGGER guard_project_changes
  BEFORE INSERT OR UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.guard_project_changes();

NOTIFY pgrst, 'reload schema';
