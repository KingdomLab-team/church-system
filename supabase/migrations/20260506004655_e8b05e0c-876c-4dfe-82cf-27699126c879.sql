-- 1. Profile lifecycle columns
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_suspended boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS suspended_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

-- 2. Certified-member helper (active only)
CREATE OR REPLACE FUNCTION public.is_certified_member(_uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = _uid
      AND affiliation = 'member'
      AND archived_at IS NULL
      AND is_suspended = false
  )
$$;

-- 3. Communication preferences
CREATE TABLE IF NOT EXISTS public.communication_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email_all boolean NOT NULL DEFAULT true,
  sms_all boolean NOT NULL DEFAULT true,
  email_newsletter boolean NOT NULL DEFAULT true,
  email_prayer_requests boolean NOT NULL DEFAULT true,
  email_program_updates boolean NOT NULL DEFAULT true,
  sms_prayer_requests boolean NOT NULL DEFAULT false,
  sms_program_updates boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.communication_preferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own preferences"
  ON public.communication_preferences FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users insert own preferences"
  ON public.communication_preferences FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users update own preferences"
  ON public.communication_preferences FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Staff view preferences"
  ON public.communication_preferences FOR SELECT
  USING (public.is_staff(auth.uid()));

CREATE TRIGGER touch_comm_prefs_updated_at
  BEFORE UPDATE ON public.communication_preferences
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- 4. Program registrations
CREATE TABLE IF NOT EXISTS public.program_registrations (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES public.programs(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, program_id)
);

ALTER TABLE public.program_registrations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own registrations"
  ON public.program_registrations FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users register self"
  ON public.program_registrations FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users unregister self"
  ON public.program_registrations FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Staff view registrations"
  ON public.program_registrations FOR SELECT
  USING (public.is_staff(auth.uid()));

-- 5. Update handle_new_user to also seed preferences
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_aff public.affiliation_status := 'visitor';
  v_choice text;
BEGIN
  v_choice := COALESCE(NEW.raw_user_meta_data->>'affiliation', 'visitor');
  IF v_choice = 'member' THEN
    v_aff := 'member_pending';
  ELSIF v_choice IN ('visitor','attendee','interested','member_pending','member','declined') THEN
    v_aff := v_choice::public.affiliation_status;
  END IF;

  INSERT INTO public.profiles (id, email, first_name, last_name, affiliation)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'first_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'last_name', ''),
    v_aff
  );
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'member');
  INSERT INTO public.communication_preferences (user_id) VALUES (NEW.id)
    ON CONFLICT (user_id) DO NOTHING;

  IF v_aff IN ('member_pending', 'interested') THEN
    INSERT INTO public.membership_requests (user_id, requested_status)
    VALUES (NEW.id, v_aff);
  END IF;

  RETURN NEW;
END;
$$;
