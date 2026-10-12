
-- Helper function to upsert a contact based on email or phone match
CREATE OR REPLACE FUNCTION public.upsert_contact_from_source(
  _first_name text,
  _last_name text,
  _email text,
  _phone text,
  _source text,
  _contact_type public.contact_type DEFAULT 'visitor',
  _notes text DEFAULT NULL,
  _user_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_email text := nullif(trim(lower(coalesce(_email, ''))), '');
  v_phone text := nullif(regexp_replace(coalesce(_phone, ''), '[^0-9+]', '', 'g'), '');
  v_first text := coalesce(nullif(trim(_first_name), ''), 'Unknown');
  v_last text := nullif(trim(_last_name), '');
BEGIN
  -- Need at least an email or phone to dedupe; otherwise still insert (manual entry)
  IF v_email IS NOT NULL THEN
    SELECT id INTO v_id FROM public.contacts
      WHERE lower(email) = v_email
      LIMIT 1;
  END IF;

  IF v_id IS NULL AND v_phone IS NOT NULL THEN
    SELECT id INTO v_id FROM public.contacts
      WHERE regexp_replace(coalesce(phone,''), '[^0-9+]', '', 'g') = v_phone
      LIMIT 1;
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO public.contacts (first_name, last_name, email, phone, source, contact_type, notes, created_by)
    VALUES (v_first, v_last, _email, _phone, _source, _contact_type, _notes, _user_id)
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.contacts SET
      first_name = COALESCE(NULLIF(first_name, ''), v_first),
      last_name = COALESCE(last_name, v_last),
      email = COALESCE(email, _email),
      phone = COALESCE(phone, _phone),
      contact_type = CASE WHEN _contact_type = 'member' THEN 'member' ELSE contact_type END,
      updated_at = now()
    WHERE id = v_id;
  END IF;

  RETURN v_id;
END;
$$;

-- Trigger: profile inserts/updates -> contact
CREATE OR REPLACE FUNCTION public.sync_profile_to_contact()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_type public.contact_type;
BEGIN
  v_type := CASE WHEN NEW.affiliation = 'member' THEN 'member'::public.contact_type
                 ELSE 'visitor'::public.contact_type END;
  PERFORM public.upsert_contact_from_source(
    NEW.first_name, NEW.last_name, NEW.email, NEW.phone,
    'portal', v_type, NULL, NEW.id
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_profile_to_contact ON public.profiles;
CREATE TRIGGER trg_sync_profile_to_contact
AFTER INSERT OR UPDATE OF first_name, last_name, email, phone, affiliation
ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.sync_profile_to_contact();

-- Trigger: assistance_requests -> contact
CREATE OR REPLACE FUNCTION public.sync_assistance_to_contact()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_first text;
  v_last text;
  v_parts text[];
BEGIN
  v_parts := regexp_split_to_array(coalesce(NEW.submitter_name, ''), '\s+');
  v_first := coalesce(v_parts[1], NEW.submitter_name);
  v_last := CASE WHEN array_length(v_parts, 1) > 1
                 THEN array_to_string(v_parts[2:array_length(v_parts,1)], ' ')
                 ELSE NULL END;
  PERFORM public.upsert_contact_from_source(
    v_first, v_last, NEW.submitter_email, NEW.submitter_phone,
    'request_' || NEW.kind::text, 'visitor', NULL, NEW.user_id
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_assistance_to_contact ON public.assistance_requests;
CREATE TRIGGER trg_sync_assistance_to_contact
AFTER INSERT ON public.assistance_requests
FOR EACH ROW EXECUTE FUNCTION public.sync_assistance_to_contact();

-- Trigger: volunteer_signups -> contact
CREATE OR REPLACE FUNCTION public.sync_volunteer_signup_to_contact()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_first text;
  v_last text;
  v_parts text[];
BEGIN
  v_parts := regexp_split_to_array(coalesce(NEW.name, ''), '\s+');
  v_first := coalesce(v_parts[1], NEW.name);
  v_last := CASE WHEN array_length(v_parts, 1) > 1
                 THEN array_to_string(v_parts[2:array_length(v_parts,1)], ' ')
                 ELSE NULL END;
  PERFORM public.upsert_contact_from_source(
    v_first, v_last, NEW.email, NEW.phone, 'volunteer_signup', 'visitor', NULL, NEW.user_id
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_volunteer_signup_to_contact ON public.volunteer_signups;
CREATE TRIGGER trg_sync_volunteer_signup_to_contact
AFTER INSERT ON public.volunteer_signups
FOR EACH ROW EXECUTE FUNCTION public.sync_volunteer_signup_to_contact();

-- Trigger: facility_rental_requests -> contact
CREATE OR REPLACE FUNCTION public.sync_rental_to_contact()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_first text;
  v_last text;
  v_parts text[];
BEGIN
  v_parts := regexp_split_to_array(coalesce(NEW.requester_name, ''), '\s+');
  v_first := coalesce(v_parts[1], NEW.requester_name);
  v_last := CASE WHEN array_length(v_parts, 1) > 1
                 THEN array_to_string(v_parts[2:array_length(v_parts,1)], ' ')
                 ELSE NULL END;
  PERFORM public.upsert_contact_from_source(
    v_first, v_last, NEW.requester_email, NEW.requester_phone,
    'facility_rental', 'visitor', NEW.organization, NULL
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_rental_to_contact ON public.facility_rental_requests;
CREATE TRIGGER trg_sync_rental_to_contact
AFTER INSERT ON public.facility_rental_requests
FOR EACH ROW EXECUTE FUNCTION public.sync_rental_to_contact();

-- Trigger: donations -> contact
CREATE OR REPLACE FUNCTION public.sync_donation_to_contact()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_first text;
  v_last text;
  v_parts text[];
BEGIN
  v_parts := regexp_split_to_array(coalesce(NEW.donor_name, ''), '\s+');
  v_first := coalesce(v_parts[1], NEW.donor_name);
  v_last := CASE WHEN array_length(v_parts, 1) > 1
                 THEN array_to_string(v_parts[2:array_length(v_parts,1)], ' ')
                 ELSE NULL END;
  PERFORM public.upsert_contact_from_source(
    v_first, v_last, NEW.donor_email, NEW.donor_phone,
    'donation', 'visitor', NULL, NEW.user_id
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_donation_to_contact ON public.donations;
CREATE TRIGGER trg_sync_donation_to_contact
AFTER INSERT ON public.donations
FOR EACH ROW EXECUTE FUNCTION public.sync_donation_to_contact();

-- Trigger: friend_invites -> contact
CREATE OR REPLACE FUNCTION public.sync_friend_invite_to_contact()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.upsert_contact_from_source(
    NEW.first_name, NEW.last_name, NEW.email, NULL,
    'friend_invite', 'visitor', NULL, NEW.inviter_id
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_friend_invite_to_contact ON public.friend_invites;
CREATE TRIGGER trg_sync_friend_invite_to_contact
AFTER INSERT ON public.friend_invites
FOR EACH ROW EXECUTE FUNCTION public.sync_friend_invite_to_contact();

-- Backfill from profiles
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM public.profiles WHERE archived_at IS NULL LOOP
    PERFORM public.upsert_contact_from_source(
      r.first_name, r.last_name, r.email, r.phone,
      'portal',
      CASE WHEN r.affiliation = 'member' THEN 'member'::public.contact_type ELSE 'visitor'::public.contact_type END,
      NULL, r.id
    );
  END LOOP;
END $$;

-- Backfill from existing form submissions
INSERT INTO public.contacts (first_name, last_name, email, phone, source, contact_type)
SELECT
  COALESCE(NULLIF(split_part(submitter_name,' ',1),''), 'Unknown'),
  NULLIF(substring(submitter_name from position(' ' in submitter_name) + 1), ''),
  submitter_email, submitter_phone, 'request_' || kind::text, 'visitor'
FROM public.assistance_requests ar
WHERE NOT EXISTS (
  SELECT 1 FROM public.contacts c
  WHERE (ar.submitter_email IS NOT NULL AND lower(c.email) = lower(ar.submitter_email))
);

INSERT INTO public.contacts (first_name, last_name, email, phone, source, contact_type)
SELECT
  COALESCE(NULLIF(split_part(name,' ',1),''), 'Unknown'),
  NULLIF(substring(name from position(' ' in name) + 1), ''),
  email, phone, 'volunteer_signup', 'visitor'
FROM public.volunteer_signups vs
WHERE NOT EXISTS (
  SELECT 1 FROM public.contacts c
  WHERE (vs.email IS NOT NULL AND lower(c.email) = lower(vs.email))
);

INSERT INTO public.contacts (first_name, last_name, email, phone, source, contact_type, notes)
SELECT
  COALESCE(NULLIF(split_part(requester_name,' ',1),''), 'Unknown'),
  NULLIF(substring(requester_name from position(' ' in requester_name) + 1), ''),
  requester_email, requester_phone, 'facility_rental', 'visitor', organization
FROM public.facility_rental_requests fr
WHERE NOT EXISTS (
  SELECT 1 FROM public.contacts c
  WHERE lower(c.email) = lower(fr.requester_email)
);

INSERT INTO public.contacts (first_name, last_name, email, phone, source, contact_type)
SELECT
  COALESCE(NULLIF(split_part(donor_name,' ',1),''), 'Unknown'),
  NULLIF(substring(donor_name from position(' ' in donor_name) + 1), ''),
  donor_email, donor_phone, 'donation', 'visitor'
FROM public.donations d
WHERE d.donor_email IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM public.contacts c WHERE lower(c.email) = lower(d.donor_email)
);
