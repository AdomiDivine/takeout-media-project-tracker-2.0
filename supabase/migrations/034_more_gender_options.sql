-- ============================================================
-- Migration 034: more gender options
-- Adds Non-binary, Other and Prefer not to say (as well as Male and Female).
-- Safe to run more than once.
-- ============================================================

-- Replace the old "male or female only" rule
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT con.conname FROM pg_constraint con
    WHERE con.conrelid = 'public.user_private'::regclass
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%gender%'
  LOOP
    EXECUTE format('ALTER TABLE public.user_private DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE public.user_private ADD CONSTRAINT user_private_gender_check
  CHECK (gender IN ('male', 'female', 'non_binary', 'other', 'prefer_not_to_say'));

-- New accounts: save the gender picked at sign-up (same as 033, with the new options)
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

  IF NEW.raw_user_meta_data->>'gender' IN ('male', 'female', 'non_binary', 'other', 'prefer_not_to_say') THEN
    INSERT INTO public.user_private (user_id, gender)
    VALUES (NEW.id, NEW.raw_user_meta_data->>'gender')
    ON CONFLICT (user_id) DO UPDATE SET gender = EXCLUDED.gender, updated_at = now();
  END IF;

  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
