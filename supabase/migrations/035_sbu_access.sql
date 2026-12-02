-- ============================================================
-- Migration 035: SBU access (stage 2)
--   Super admins (directors): see and manage everything.
--   Admins (SBU leaders): see and manage the people, tasks, learning and
--     activity of the SBU(s) they are the SBU Manager of, plus their own work.
--   Members: see their own work (tasks they created or are on).
-- SBU names stay visible to everyone. Run after 033.
-- Safe to run more than once.
-- ============================================================

-- ─── Helpers (SECURITY DEFINER: they read past RLS, so policies can't loop) ───

-- SBUs the signed-in admin manages
CREATE OR REPLACE FUNCTION public.my_managed_sbu_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT b.id FROM public.brands b
  JOIN public.users me ON me.id = auth.uid() AND me.role = 'admin'
  WHERE b.brand_manager_id = auth.uid();
$$;

-- People in the SBUs the signed-in admin manages
CREATE OR REPLACE FUNCTION public.my_sbu_people_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT u.id FROM public.users u WHERE u.brand_id IN (SELECT public.my_managed_sbu_ids());
$$;

-- Tasks the signed-in admin can see through their SBUs: made by their people,
-- under their SBUs' projects, or with one of their people on it
CREATE OR REPLACE FUNCTION public.my_sbu_task_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id FROM public.tasks t
  WHERE t.created_by IN (SELECT public.my_sbu_people_ids())
     OR t.project_id IN (SELECT p.id FROM public.projects p WHERE p.brand_id IN (SELECT public.my_managed_sbu_ids()))
  UNION
  SELECT tm.task_id FROM public.task_members tm WHERE tm.user_id IN (SELECT public.my_sbu_people_ids());
$$;

-- Tasks the signed-in user created
CREATE OR REPLACE FUNCTION public.my_created_task_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.tasks WHERE created_by = auth.uid();
$$;

-- (my_task_member_task_ids() from migration 005 is reused: tasks the user is on)
CREATE OR REPLACE FUNCTION public.my_task_member_task_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT task_id FROM public.task_members WHERE user_id = auth.uid();
$$;

GRANT EXECUTE ON FUNCTION public.my_managed_sbu_ids(), public.my_sbu_people_ids(),
  public.my_sbu_task_ids(), public.my_created_task_ids(), public.my_task_member_task_ids() TO authenticated;

-- ─── Start these tables from a clean slate (removes old "admins see all" rules) ───
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('tasks', 'task_members', 'task_comments', 'activity_log',
                        'learning_paths', 'learning_cycles', 'learning_materials',
                        'user_private', 'brands')
  LOOP
    EXECUTE format('DROP POLICY %I ON %I.%I', r.policyname, r.schemaname, r.tablename);
  END LOOP;
END $$;

-- ─── tasks ───
CREATE POLICY "tasks: see own" ON public.tasks FOR SELECT USING (
  deleted_at IS NULL AND (created_by = auth.uid() OR id IN (SELECT public.my_task_member_task_ids()))
);
CREATE POLICY "tasks: super admin sees all" ON public.tasks FOR SELECT USING (public.current_user_role() = 'super_admin');
CREATE POLICY "tasks: admin sees own SBUs" ON public.tasks FOR SELECT USING (id IN (SELECT public.my_sbu_task_ids()));

CREATE POLICY "tasks: create own" ON public.tasks FOR INSERT WITH CHECK (created_by = auth.uid());

CREATE POLICY "tasks: update own" ON public.tasks FOR UPDATE USING (
  created_by = auth.uid() OR id IN (SELECT public.my_task_member_task_ids())
);
CREATE POLICY "tasks: super admin updates all" ON public.tasks FOR UPDATE USING (public.current_user_role() = 'super_admin');
CREATE POLICY "tasks: admin updates own SBUs" ON public.tasks FOR UPDATE USING (id IN (SELECT public.my_sbu_task_ids()));

-- ─── task_members (who is on a task) ───
CREATE POLICY "task_members: see" ON public.task_members FOR SELECT USING (
  user_id = auth.uid()
  OR task_id IN (SELECT public.my_task_member_task_ids())
  OR task_id IN (SELECT public.my_created_task_ids())
  OR task_id IN (SELECT public.my_sbu_task_ids())
  OR public.current_user_role() = 'super_admin'
);
CREATE POLICY "task_members: add" ON public.task_members FOR INSERT WITH CHECK (
  task_id IN (SELECT public.my_created_task_ids())
  OR task_id IN (SELECT public.my_sbu_task_ids())
  OR public.current_user_role() = 'super_admin'
);
CREATE POLICY "task_members: remove" ON public.task_members FOR DELETE USING (
  task_id IN (SELECT public.my_created_task_ids())
  OR task_id IN (SELECT public.my_sbu_task_ids())
  OR public.current_user_role() = 'super_admin'
);

-- ─── task_comments: only on tasks you can see ───
CREATE POLICY "task_comments: see" ON public.task_comments FOR SELECT TO authenticated
  USING (task_id IN (SELECT id FROM public.tasks));
CREATE POLICY "task_comments: add own" ON public.task_comments FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

-- ─── activity_log ───
CREATE POLICY "activity_log: see" ON public.activity_log FOR SELECT USING (
  user_id = auth.uid()
  OR user_id IN (SELECT public.my_sbu_people_ids())
  OR public.current_user_role() = 'super_admin'
);
CREATE POLICY "activity_log: add" ON public.activity_log FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- ─── learning (paths, cycles, materials) ───
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['learning_paths', 'learning_cycles', 'learning_materials'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format($p$CREATE POLICY "%s: see" ON public.%I FOR SELECT TO authenticated USING (
        user_id = auth.uid() OR user_id IN (SELECT public.my_sbu_people_ids()) OR public.current_user_role() = 'super_admin')$p$, t, t);
      EXECUTE format($p$CREATE POLICY "%s: add own" ON public.%I FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid())$p$, t, t);
      EXECUTE format($p$CREATE POLICY "%s: delete own" ON public.%I FOR DELETE TO authenticated USING (user_id = auth.uid())$p$, t, t);
    END IF;
  END LOOP;
  IF to_regclass('public.learning_paths') IS NOT NULL THEN
    CREATE POLICY "learning_paths: update own" ON public.learning_paths FOR UPDATE TO authenticated USING (user_id = auth.uid());
  END IF;
  IF to_regclass('public.learning_cycles') IS NOT NULL THEN
    CREATE POLICY "learning_cycles: update own" ON public.learning_cycles FOR UPDATE TO authenticated USING (user_id = auth.uid());
  END IF;
  IF to_regclass('public.learning_materials') IS NOT NULL THEN
    -- Admins fill in the review fields for their SBUs' people
    CREATE POLICY "learning_materials: update" ON public.learning_materials FOR UPDATE TO authenticated USING (
      user_id = auth.uid() OR user_id IN (SELECT public.my_sbu_people_ids()) OR public.current_user_role() = 'super_admin');
  END IF;
END $$;

-- ─── user_private (gender) ───
CREATE POLICY "user_private: see" ON public.user_private FOR SELECT USING (
  user_id = auth.uid()
  OR user_id IN (SELECT public.my_sbu_people_ids())
  OR public.current_user_role() = 'super_admin'
);
CREATE POLICY "user_private: add own" ON public.user_private FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "user_private: update own" ON public.user_private FOR UPDATE USING (user_id = auth.uid());

-- ─── brands (SBUs): everyone sees the names; super admins create and delete;
--     super admins and the SBU's own manager can edit it ───
CREATE POLICY "brands: see" ON public.brands FOR SELECT TO authenticated USING (true);
CREATE POLICY "brands: super admin adds" ON public.brands FOR INSERT TO authenticated
  WITH CHECK (public.current_user_role() = 'super_admin');
CREATE POLICY "brands: edit" ON public.brands FOR UPDATE TO authenticated
  USING (public.current_user_role() = 'super_admin' OR brand_manager_id = auth.uid());
CREATE POLICY "brands: super admin deletes" ON public.brands FOR DELETE TO authenticated
  USING (public.current_user_role() = 'super_admin');

-- ─── projects: admins manage only their SBUs' projects (and ones they made) ───
DROP POLICY IF EXISTS "projects: admin/super manage" ON public.projects;
DROP POLICY IF EXISTS "projects: super admin manages all" ON public.projects;
DROP POLICY IF EXISTS "projects: admin sees all" ON public.projects;
DROP POLICY IF EXISTS "projects: admin manages own SBUs" ON public.projects;
DROP POLICY IF EXISTS "projects: admin deletes own SBUs" ON public.projects;
CREATE POLICY "projects: super admin manages all" ON public.projects FOR ALL USING (public.current_user_role() = 'super_admin');
-- Project names stay visible to admins (e.g. on tasks shared across SBUs)
CREATE POLICY "projects: admin sees all" ON public.projects FOR SELECT USING (public.current_user_role() = 'admin');
CREATE POLICY "projects: admin manages own SBUs" ON public.projects FOR UPDATE
  USING (brand_id IN (SELECT public.my_managed_sbu_ids()));
CREATE POLICY "projects: admin deletes own SBUs" ON public.projects FOR DELETE
  USING (brand_id IN (SELECT public.my_managed_sbu_ids()));

NOTIFY pgrst, 'reload schema';
