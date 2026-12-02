-- ============================================================
-- Migration 036: more than one leader per SBU
-- An SBU can have several leaders (admins), and an admin can lead several SBUs.
-- Leaders are kept in sbu_managers; brands.brand_manager_id stays as the
-- "first leader" for older screens. Run after 035.
-- Safe to run more than once.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.sbu_managers (
  brand_id   uuid NOT NULL REFERENCES public.brands(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (brand_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_sbu_managers_user_id ON public.sbu_managers(user_id);

-- Bring over the leaders already set
INSERT INTO public.sbu_managers (brand_id, user_id)
SELECT id, brand_manager_id FROM public.brands WHERE brand_manager_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- Everyone can see who leads each SBU; only super admins change it
ALTER TABLE public.sbu_managers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "sbu_managers: see" ON public.sbu_managers;
DROP POLICY IF EXISTS "sbu_managers: super admin adds" ON public.sbu_managers;
DROP POLICY IF EXISTS "sbu_managers: super admin removes" ON public.sbu_managers;
CREATE POLICY "sbu_managers: see" ON public.sbu_managers FOR SELECT TO authenticated USING (true);
CREATE POLICY "sbu_managers: super admin adds" ON public.sbu_managers FOR INSERT TO authenticated
  WITH CHECK (public.current_user_role() = 'super_admin');
CREATE POLICY "sbu_managers: super admin removes" ON public.sbu_managers FOR DELETE TO authenticated
  USING (public.current_user_role() = 'super_admin');

-- SBUs the signed-in admin leads (now from the leaders list)
CREATE OR REPLACE FUNCTION public.my_managed_sbu_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.brand_id FROM public.sbu_managers m
  JOIN public.users me ON me.id = auth.uid() AND me.role = 'admin'
  WHERE m.user_id = auth.uid();
$$;

-- Any of an SBU's leaders can edit its details
DROP POLICY IF EXISTS "brands: edit" ON public.brands;
CREATE POLICY "brands: edit" ON public.brands FOR UPDATE TO authenticated
  USING (public.current_user_role() = 'super_admin' OR id IN (SELECT public.my_managed_sbu_ids()));

NOTIFY pgrst, 'reload schema';
