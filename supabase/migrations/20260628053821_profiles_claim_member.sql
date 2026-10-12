-- Household-first rebuild, Phase 6.
-- When a person who was already entered as a lightweight household member (e.g. a
-- guest staff added at the welcome desk) later creates a portal login, claim that
-- existing member by email instead of creating a duplicate. The member becomes the
-- person's record and the new profile adopts the member's household.

CREATE OR REPLACE FUNCTION public.profiles_sync_member()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_member_id uuid;
  v_member_hh uuid;
BEGIN
  -- 1. Already linked to a member: keep that member in sync.
  SELECT id, household_id INTO v_member_id, v_member_hh
  FROM public.household_members WHERE profile_id = NEW.id LIMIT 1;
  IF FOUND THEN
    UPDATE public.household_members SET
      household_id = COALESCE(NEW.household_id, household_id),
      first_name = NEW.first_name,
      last_name = NEW.last_name,
      date_of_birth = NEW.date_of_birth,
      email = NEW.email,
      phone = NEW.phone,
      affiliation = NEW.affiliation
    WHERE id = v_member_id;
    RETURN NEW;
  END IF;

  -- 2. Claim an existing unlinked member with the same email.
  IF NEW.email IS NOT NULL AND length(trim(NEW.email)) > 0 THEN
    SELECT id, household_id INTO v_member_id, v_member_hh
    FROM public.household_members
    WHERE profile_id IS NULL AND lower(email) = lower(NEW.email)
    ORDER BY created_at ASC LIMIT 1;
    IF FOUND THEN
      UPDATE public.household_members SET
        profile_id = NEW.id,
        member_kind = 'adult',
        first_name = COALESCE(NULLIF(NEW.first_name, ''), first_name),
        last_name = COALESCE(NULLIF(NEW.last_name, ''), last_name),
        phone = COALESCE(NEW.phone, phone),
        affiliation = NEW.affiliation
      WHERE id = v_member_id;
      -- Adopt the member's household onto the new profile (re-fires once, lands in branch 1).
      IF NEW.household_id IS DISTINCT FROM v_member_hh THEN
        UPDATE public.profiles SET household_id = v_member_hh WHERE id = NEW.id;
      END IF;
      RETURN NEW;
    END IF;
  END IF;

  -- 3. No existing member: create one when the profile has a household.
  IF NEW.household_id IS NOT NULL THEN
    INSERT INTO public.household_members (
      household_id, first_name, last_name, member_kind, date_of_birth,
      email, phone, affiliation, profile_id
    ) VALUES (
      NEW.household_id, NEW.first_name, NEW.last_name, 'adult', NEW.date_of_birth,
      NEW.email, NEW.phone, NEW.affiliation, NEW.id
    )
    ON CONFLICT (profile_id) WHERE profile_id IS NOT NULL DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;
