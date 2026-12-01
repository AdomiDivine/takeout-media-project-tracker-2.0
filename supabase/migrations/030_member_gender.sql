-- ============================================================
-- Migration 030: member gender (for accurate reports)
-- Stored in its own table so only the member and admins can read it
-- (public.users is readable by every signed-in user).
-- Safe to run more than once.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.user_private (
  user_id    uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  gender     text CHECK (gender IN ('male', 'female')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_private ENABLE ROW LEVEL SECURITY;

-- Members read and set their own; admins and super admins can read everyone's
DROP POLICY IF EXISTS "user_private: read own or admin" ON public.user_private;
CREATE POLICY "user_private: read own or admin" ON public.user_private
  FOR SELECT USING (user_id = auth.uid() OR public.current_user_role() IN ('super_admin', 'admin'));

DROP POLICY IF EXISTS "user_private: insert own" ON public.user_private;
CREATE POLICY "user_private: insert own" ON public.user_private
  FOR INSERT WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "user_private: update own" ON public.user_private;
CREATE POLICY "user_private: update own" ON public.user_private
  FOR UPDATE USING (user_id = auth.uid());

-- New accounts: save the role and gender chosen at sign-up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.users (id, name, email, job_title)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NEW.email,
    NULLIF(TRIM(NEW.raw_user_meta_data->>'job_title'), '')
  );

  IF NEW.raw_user_meta_data->>'gender' IN ('male', 'female') THEN
    INSERT INTO public.user_private (user_id, gender)
    VALUES (NEW.id, NEW.raw_user_meta_data->>'gender')
    ON CONFLICT (user_id) DO UPDATE SET gender = EXCLUDED.gender, updated_at = now();
  END IF;

  RETURN NEW;
END;
$$;

-- Let the app's API reach the table (newer Supabase projects don't do this
-- automatically for tables made in the SQL Editor). RLS above still limits rows.
GRANT SELECT, INSERT, UPDATE ON public.user_private TO authenticated;
GRANT ALL ON public.user_private TO service_role;

-- Make the API notice the new table straight away
NOTIFY pgrst, 'reload schema';
