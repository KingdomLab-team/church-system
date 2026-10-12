-- 1. Add new columns
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS home_address_line1 text,
  ADD COLUMN IF NOT EXISTS home_address_line2 text,
  ADD COLUMN IF NOT EXISTS home_city text,
  ADD COLUMN IF NOT EXISTS home_state text,
  ADD COLUMN IF NOT EXISTS home_postal_code text,
  ADD COLUMN IF NOT EXISTS home_address_normalized text,
  ADD COLUMN IF NOT EXISTS home_household_id uuid REFERENCES public.households(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS mailing_address_line1 text,
  ADD COLUMN IF NOT EXISTS mailing_address_line2 text,
  ADD COLUMN IF NOT EXISTS mailing_city text,
  ADD COLUMN IF NOT EXISTS mailing_state text,
  ADD COLUMN IF NOT EXISTS mailing_postal_code text,
  ADD COLUMN IF NOT EXISTS mailing_address_normalized text,
  ADD COLUMN IF NOT EXISTS mailing_household_id uuid REFERENCES public.households(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS mailing_same_as_home boolean,
  ADD COLUMN IF NOT EXISTS mailing_prompt_dismissed_at timestamptz;

-- 2. Backfill: copy existing single address into home_*; existing profiles -> mailing same as home
UPDATE public.profiles
SET
  home_address_line1 = COALESCE(home_address_line1, address_line1),
  home_address_line2 = COALESCE(home_address_line2, address_line2),
  home_city = COALESCE(home_city, city),
  home_state = COALESCE(home_state, state),
  home_postal_code = COALESCE(home_postal_code, postal_code),
  home_address_normalized = COALESCE(home_address_normalized, address_normalized),
  home_household_id = COALESCE(home_household_id, household_id),
  mailing_same_as_home = COALESCE(mailing_same_as_home, true);

CREATE INDEX IF NOT EXISTS idx_profiles_home_address_normalized ON public.profiles(home_address_normalized);
CREATE INDEX IF NOT EXISTS idx_profiles_mailing_address_normalized ON public.profiles(mailing_address_normalized);
CREATE INDEX IF NOT EXISTS idx_profiles_home_household_id ON public.profiles(home_household_id);
CREATE INDEX IF NOT EXISTS idx_profiles_mailing_household_id ON public.profiles(mailing_household_id);

-- 3. Replace household-assignment trigger function to handle both addresses
CREATE OR REPLACE FUNCTION public.profiles_assign_household()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_home_norm text;
  v_mailing_norm text;
  v_home_display text;
  v_mailing_display text;
  v_home_household uuid;
  v_mailing_household uuid;
BEGIN
  -- HOME address
  v_home_norm := public.normalize_address(NEW.home_address_line1, NEW.home_city, NEW.home_state, NEW.home_postal_code);
  IF v_home_norm IS NULL THEN
    NEW.home_address_normalized := NULL;
    NEW.home_household_id := NULL;
  ELSE
    NEW.home_address_normalized := v_home_norm;
    SELECT id INTO v_home_household FROM public.households WHERE address_normalized = v_home_norm LIMIT 1;
    IF v_home_household IS NULL THEN
      v_home_display := public.format_address_display(NEW.home_address_line1, NEW.home_address_line2, NEW.home_city, NEW.home_state, NEW.home_postal_code);
      INSERT INTO public.households (address_normalized, address_display)
      VALUES (v_home_norm, v_home_display)
      RETURNING id INTO v_home_household;
    END IF;
    NEW.home_household_id := v_home_household;
  END IF;

  -- MAILING address (skip if same as home)
  IF COALESCE(NEW.mailing_same_as_home, false) THEN
    NEW.mailing_address_line1 := NULL;
    NEW.mailing_address_line2 := NULL;
    NEW.mailing_city := NULL;
    NEW.mailing_state := NULL;
    NEW.mailing_postal_code := NULL;
    NEW.mailing_address_normalized := NULL;
    NEW.mailing_household_id := NULL;
  ELSE
    v_mailing_norm := public.normalize_address(NEW.mailing_address_line1, NEW.mailing_city, NEW.mailing_state, NEW.mailing_postal_code);
    IF v_mailing_norm IS NULL THEN
      NEW.mailing_address_normalized := NULL;
      NEW.mailing_household_id := NULL;
    ELSE
      NEW.mailing_address_normalized := v_mailing_norm;
      SELECT id INTO v_mailing_household FROM public.households WHERE address_normalized = v_mailing_norm LIMIT 1;
      IF v_mailing_household IS NULL THEN
        v_mailing_display := public.format_address_display(NEW.mailing_address_line1, NEW.mailing_address_line2, NEW.mailing_city, NEW.mailing_state, NEW.mailing_postal_code);
        INSERT INTO public.households (address_normalized, address_display)
        VALUES (v_mailing_norm, v_mailing_display)
        RETURNING id INTO v_mailing_household;
      END IF;
      NEW.mailing_household_id := v_mailing_household;
    END IF;
  END IF;

  -- Mirror legacy single-address columns + primary household_id (= home, fallback mailing)
  NEW.address_line1 := NEW.home_address_line1;
  NEW.address_line2 := NEW.home_address_line2;
  NEW.city := NEW.home_city;
  NEW.state := NEW.home_state;
  NEW.postal_code := NEW.home_postal_code;
  NEW.address_normalized := COALESCE(NEW.home_address_normalized, NEW.mailing_address_normalized);
  NEW.household_id := COALESCE(NEW.home_household_id, NEW.mailing_household_id);

  RETURN NEW;
END;
$function$;

-- 4. Cleanup: don't delete a household that any profile still references via home OR mailing
CREATE OR REPLACE FUNCTION public.profiles_cleanup_old_household()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_old_ids uuid[] := ARRAY[]::uuid[];
  v_id uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.household_id IS NOT NULL AND OLD.household_id IS DISTINCT FROM NEW.household_id THEN
      v_old_ids := array_append(v_old_ids, OLD.household_id);
    END IF;
    IF OLD.home_household_id IS NOT NULL AND OLD.home_household_id IS DISTINCT FROM NEW.home_household_id THEN
      v_old_ids := array_append(v_old_ids, OLD.home_household_id);
    END IF;
    IF OLD.mailing_household_id IS NOT NULL AND OLD.mailing_household_id IS DISTINCT FROM NEW.mailing_household_id THEN
      v_old_ids := array_append(v_old_ids, OLD.mailing_household_id);
    END IF;

    FOREACH v_id IN ARRAY v_old_ids LOOP
      IF NOT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE household_id = v_id OR home_household_id = v_id OR mailing_household_id = v_id
      ) AND NOT EXISTS (
        SELECT 1 FROM public.children WHERE household_id = v_id
      ) THEN
        DELETE FROM public.households WHERE id = v_id;
      END IF;
    END LOOP;
  END IF;
  RETURN NULL;
END;
$function$;

-- 5. handle_new_user: pick up home address from signup metadata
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

  INSERT INTO public.profiles (
    id, email, first_name, last_name, affiliation,
    home_address_line1, home_address_line2, home_city, home_state, home_postal_code,
    mailing_same_as_home
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'first_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'last_name', ''),
    v_aff,
    NULLIF(NEW.raw_user_meta_data->>'home_address_line1',''),
    NULLIF(NEW.raw_user_meta_data->>'home_address_line2',''),
    NULLIF(NEW.raw_user_meta_data->>'home_city',''),
    NULLIF(NEW.raw_user_meta_data->>'home_state',''),
    NULLIF(NEW.raw_user_meta_data->>'home_postal_code',''),
    NULL  -- prompt user on first login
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
$function$;