
CREATE TYPE public.affiliation_status AS ENUM (
  'visitor', 'attendee', 'interested', 'member_pending', 'member', 'declined'
);

CREATE TABLE public.households (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  address_normalized text UNIQUE NOT NULL,
  address_display text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.households ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER households_touch BEFORE UPDATE ON public.households
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.profiles
  ADD COLUMN affiliation public.affiliation_status NOT NULL DEFAULT 'visitor',
  ADD COLUMN address_line1 text,
  ADD COLUMN address_line2 text,
  ADD COLUMN city text,
  ADD COLUMN state text,
  ADD COLUMN postal_code text,
  ADD COLUMN address_normalized text,
  ADD COLUMN household_id uuid REFERENCES public.households(id) ON DELETE SET NULL;

CREATE INDEX idx_profiles_household ON public.profiles(household_id);
CREATE INDEX idx_profiles_address_norm ON public.profiles(address_normalized);

CREATE POLICY "Staff manage households" ON public.households
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Members view own household" ON public.households
  FOR SELECT TO authenticated
  USING (id IN (SELECT household_id FROM public.profiles WHERE id = auth.uid()));

CREATE POLICY "Members view household profiles" ON public.profiles
  FOR SELECT TO authenticated
  USING (
    household_id IS NOT NULL
    AND household_id = (SELECT household_id FROM public.profiles WHERE id = auth.uid())
  );

CREATE TABLE public.membership_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  requested_status public.affiliation_status NOT NULL,
  status text NOT NULL DEFAULT 'open',
  decided_by uuid,
  decided_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.membership_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff manage membership requests" ON public.membership_requests
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Users view own requests" ON public.membership_requests
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Users insert own requests" ON public.membership_requests
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

CREATE TRIGGER membership_requests_touch BEFORE UPDATE ON public.membership_requests
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE INDEX idx_membership_requests_status ON public.membership_requests(status);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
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

  IF v_aff IN ('member_pending', 'interested') THEN
    INSERT INTO public.membership_requests (user_id, requested_status)
    VALUES (NEW.id, v_aff);
  END IF;

  RETURN NEW;
END;
$function$;
