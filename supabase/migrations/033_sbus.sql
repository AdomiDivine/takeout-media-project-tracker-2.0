-- ============================================================
-- Migration 033: SBUs (stage 1: set up, no access restrictions yet)
-- - every person belongs to one SBU (users.brand_id)
-- - SBUs like People Ops and Finance can add tasks without a project
-- - People Ops and Finance SBUs are added if missing
-- Safe to run more than once.
-- ============================================================

-- The SBU each person belongs to
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS brand_id uuid REFERENCES public.brands(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_users_brand_id ON public.users(brand_id);

-- SBUs whose tasks don't need a project
ALTER TABLE public.brands ADD COLUMN IF NOT EXISTS projects_optional boolean NOT NULL DEFAULT false;

-- A task doesn't have to be under a project (same as migration 031)
ALTER TABLE public.tasks ALTER COLUMN project_id DROP NOT NULL;

-- People Ops and Finance
INSERT INTO public.brands (name, projects_optional)
SELECT v.name, true FROM (VALUES ('People Ops'), ('Finance')) AS v(name)
WHERE NOT EXISTS (SELECT 1 FROM public.brands b WHERE lower(b.name) = lower(v.name));
UPDATE public.brands SET projects_optional = true WHERE lower(name) IN ('people ops', 'finance');

-- SBU names for the sign-up page (people who aren't logged in yet)
CREATE OR REPLACE FUNCTION public.list_sbus()
RETURNS TABLE (id uuid, name text, projects_optional boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT b.id, b.name, b.projects_optional FROM public.brands b ORDER BY b.name;
$$;
GRANT EXECUTE ON FUNCTION public.list_sbus() TO anon, authenticated;

-- New accounts: also save the SBU picked at sign-up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.users (id, name, email, job_title, brand_id)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NEW.email,
    NULLIF(TRIM(NEW.raw_user_meta_data->>'job_title'), ''),
    (SELECT b.id FROM public.brands b WHERE b.id::text = NEW.raw_user_meta_data->>'sbu_id')
  );

  IF NEW.raw_user_meta_data->>'gender' IN ('male', 'female') THEN
    INSERT INTO public.user_private (user_id, gender)
    VALUES (NEW.id, NEW.raw_user_meta_data->>'gender')
    ON CONFLICT (user_id) DO UPDATE SET gender = EXCLUDED.gender, updated_at = now();
  END IF;

  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
