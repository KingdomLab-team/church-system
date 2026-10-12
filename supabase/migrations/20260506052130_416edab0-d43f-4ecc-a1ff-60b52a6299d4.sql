-- Dedupe contacts on insert by email first, phone second
CREATE OR REPLACE FUNCTION public.contacts_dedupe_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing uuid;
  v_email text := nullif(trim(lower(coalesce(NEW.email,''))),'');
  v_phone text := nullif(regexp_replace(coalesce(NEW.phone,''),'[^0-9+]','','g'),'');
BEGIN
  IF v_email IS NOT NULL THEN
    SELECT id INTO v_existing FROM public.contacts WHERE lower(email) = v_email LIMIT 1;
  END IF;
  IF v_existing IS NULL AND v_phone IS NOT NULL THEN
    SELECT id INTO v_existing FROM public.contacts
      WHERE regexp_replace(coalesce(phone,''),'[^0-9+]','','g') = v_phone LIMIT 1;
  END IF;

  IF v_existing IS NOT NULL THEN
    UPDATE public.contacts SET
      first_name = COALESCE(NULLIF(first_name,''), NEW.first_name),
      last_name = COALESCE(last_name, NEW.last_name),
      email = COALESCE(email, NEW.email),
      phone = COALESCE(phone, NEW.phone),
      address = COALESCE(address, NEW.address),
      notes = CASE
        WHEN NEW.notes IS NOT NULL AND length(trim(NEW.notes)) > 0
          THEN COALESCE(notes || E'\n---\n','') || NEW.notes
        ELSE notes
      END,
      contact_type = CASE WHEN NEW.contact_type = 'member' THEN 'member'::public.contact_type ELSE contact_type END,
      newsletter_opt_in = newsletter_opt_in OR COALESCE(NEW.newsletter_opt_in, false),
      source = COALESCE(source, NEW.source),
      updated_at = now()
    WHERE id = v_existing;

    INSERT INTO public.contact_activity (contact_id, activity_type, description, created_by)
    VALUES (
      v_existing,
      'form_submission',
      'Duplicate submission merged from source: ' || coalesce(NEW.source,'unknown'),
      NEW.created_by
    );

    RETURN NULL; -- skip the insert; existing row updated
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS contacts_dedupe_before_insert ON public.contacts;
CREATE TRIGGER contacts_dedupe_before_insert
BEFORE INSERT ON public.contacts
FOR EACH ROW EXECUTE FUNCTION public.contacts_dedupe_before_insert();

-- Update upsert helper to also carry address
CREATE OR REPLACE FUNCTION public.upsert_contact_from_source(
  _first_name text, _last_name text, _email text, _phone text,
  _source text, _contact_type contact_type DEFAULT 'visitor'::contact_type,
  _notes text DEFAULT NULL::text, _user_id uuid DEFAULT NULL::uuid,
  _address text DEFAULT NULL::text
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
  IF v_email IS NOT NULL THEN
    SELECT id INTO v_id FROM public.contacts WHERE lower(email) = v_email LIMIT 1;
  END IF;
  IF v_id IS NULL AND v_phone IS NOT NULL THEN
    SELECT id INTO v_id FROM public.contacts
      WHERE regexp_replace(coalesce(phone,''), '[^0-9+]', '', 'g') = v_phone LIMIT 1;
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO public.contacts (first_name, last_name, email, phone, address, source, contact_type, notes, created_by)
    VALUES (v_first, v_last, _email, _phone, _address, _source, _contact_type, _notes, _user_id)
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.contacts SET
      first_name = COALESCE(NULLIF(first_name, ''), v_first),
      last_name = COALESCE(last_name, v_last),
      email = COALESCE(email, _email),
      phone = COALESCE(phone, _phone),
      address = COALESCE(address, _address),
      contact_type = CASE WHEN _contact_type = 'member' THEN 'member'::public.contact_type ELSE contact_type END,
      updated_at = now()
    WHERE id = v_id;
  END IF;

  RETURN v_id;
END;
$$;

-- Pass address from profile sync
CREATE OR REPLACE FUNCTION public.sync_profile_to_contact()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_type public.contact_type;
  v_addr text;
BEGIN
  v_type := CASE WHEN NEW.affiliation = 'member' THEN 'member'::public.contact_type
                 ELSE 'visitor'::public.contact_type END;
  v_addr := nullif(trim(concat_ws(', ',
    nullif(NEW.address_line1,''),
    nullif(NEW.address_line2,''),
    nullif(NEW.city,''),
    nullif(concat_ws(' ', nullif(NEW.state,''), nullif(NEW.postal_code,'')),'')
  )), '');
  PERFORM public.upsert_contact_from_source(
    NEW.first_name, NEW.last_name, NEW.email, NEW.phone,
    'portal', v_type, NULL, NEW.id, v_addr
  );
  RETURN NEW;
END;
$$;