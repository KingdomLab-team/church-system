
-- Normalize a US state value to two-letter lowercase code
CREATE OR REPLACE FUNCTION public.normalize_state(_state text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE lower(trim(coalesce(_state,'')))
    WHEN 'alabama' THEN 'al'
    WHEN 'alaska' THEN 'ak'
    WHEN 'arizona' THEN 'az'
    WHEN 'arkansas' THEN 'ar'
    WHEN 'california' THEN 'ca'
    WHEN 'colorado' THEN 'co'
    WHEN 'connecticut' THEN 'ct'
    WHEN 'delaware' THEN 'de'
    WHEN 'florida' THEN 'fl'
    WHEN 'georgia' THEN 'ga'
    WHEN 'hawaii' THEN 'hi'
    WHEN 'idaho' THEN 'id'
    WHEN 'illinois' THEN 'il'
    WHEN 'indiana' THEN 'in'
    WHEN 'iowa' THEN 'ia'
    WHEN 'kansas' THEN 'ks'
    WHEN 'kentucky' THEN 'ky'
    WHEN 'louisiana' THEN 'la'
    WHEN 'maine' THEN 'me'
    WHEN 'maryland' THEN 'md'
    WHEN 'massachusetts' THEN 'ma'
    WHEN 'michigan' THEN 'mi'
    WHEN 'minnesota' THEN 'mn'
    WHEN 'mississippi' THEN 'ms'
    WHEN 'missouri' THEN 'mo'
    WHEN 'montana' THEN 'mt'
    WHEN 'nebraska' THEN 'ne'
    WHEN 'nevada' THEN 'nv'
    WHEN 'new hampshire' THEN 'nh'
    WHEN 'new jersey' THEN 'nj'
    WHEN 'new mexico' THEN 'nm'
    WHEN 'new york' THEN 'ny'
    WHEN 'north carolina' THEN 'nc'
    WHEN 'north dakota' THEN 'nd'
    WHEN 'ohio' THEN 'oh'
    WHEN 'oklahoma' THEN 'ok'
    WHEN 'oregon' THEN 'or'
    WHEN 'pennsylvania' THEN 'pa'
    WHEN 'rhode island' THEN 'ri'
    WHEN 'south carolina' THEN 'sc'
    WHEN 'south dakota' THEN 'sd'
    WHEN 'tennessee' THEN 'tn'
    WHEN 'texas' THEN 'tx'
    WHEN 'utah' THEN 'ut'
    WHEN 'vermont' THEN 'vt'
    WHEN 'virginia' THEN 'va'
    WHEN 'washington' THEN 'wa'
    WHEN 'west virginia' THEN 'wv'
    WHEN 'wisconsin' THEN 'wi'
    WHEN 'wyoming' THEN 'wy'
    ELSE lower(trim(coalesce(_state,'')))
  END;
$$;

-- Normalize an address into a comparable string
CREATE OR REPLACE FUNCTION public.normalize_address(_line1 text, _city text, _state text, _postal text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v text;
BEGIN
  v := lower(trim(coalesce(_line1,'')));
  -- collapse whitespace
  v := regexp_replace(v, '\s+', ' ', 'g');
  -- normalize common street suffixes
  v := regexp_replace(v, '\mroad\M', 'rd', 'g');
  v := regexp_replace(v, '\mstreet\M', 'st', 'g');
  v := regexp_replace(v, '\mavenue\M', 'ave', 'g');
  v := regexp_replace(v, '\mboulevard\M', 'blvd', 'g');
  v := regexp_replace(v, '\mdrive\M', 'dr', 'g');
  v := regexp_replace(v, '\mlane\M', 'ln', 'g');
  v := regexp_replace(v, '\mcourt\M', 'ct', 'g');
  v := regexp_replace(v, '\mhighway\M', 'hwy', 'g');
  v := regexp_replace(v, '\mhwy\.\M', 'hwy', 'g');
  -- remove punctuation
  v := regexp_replace(v, '[.,#]', '', 'g');

  IF v = '' THEN RETURN NULL; END IF;

  RETURN v
    || ' | ' || lower(trim(coalesce(_city,'')))
    || ' | ' || public.normalize_state(_state)
    || ' | ' || regexp_replace(coalesce(_postal,''), '\s+', '', 'g');
END;
$$;

-- Build a human-friendly display string
CREATE OR REPLACE FUNCTION public.format_address_display(_line1 text, _line2 text, _city text, _state text, _postal text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT trim(both E'\n' FROM
    concat_ws(E'\n',
      nullif(trim(coalesce(_line1,'')), ''),
      nullif(trim(coalesce(_line2,'')), ''),
      nullif(trim(concat_ws(', ',
        nullif(trim(coalesce(_city,'')), ''),
        nullif(trim(concat_ws(' ',
          nullif(trim(coalesce(_state,'')), ''),
          nullif(trim(coalesce(_postal,'')), '')
        )), '')
      )), '')
    )
  );
$$;

-- Trigger function: assign profile to household based on address
CREATE OR REPLACE FUNCTION public.profiles_assign_household()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_norm text;
  v_display text;
  v_household_id uuid;
  v_old_household uuid;
BEGIN
  v_old_household := CASE WHEN TG_OP = 'UPDATE' THEN OLD.household_id ELSE NULL END;

  v_norm := public.normalize_address(NEW.address_line1, NEW.city, NEW.state, NEW.postal_code);

  IF v_norm IS NULL THEN
    NEW.address_normalized := NULL;
    NEW.household_id := NULL;
  ELSE
    NEW.address_normalized := v_norm;
    SELECT id INTO v_household_id FROM public.households WHERE address_normalized = v_norm LIMIT 1;
    IF v_household_id IS NULL THEN
      v_display := public.format_address_display(NEW.address_line1, NEW.address_line2, NEW.city, NEW.state, NEW.postal_code);
      INSERT INTO public.households (address_normalized, address_display)
      VALUES (v_norm, v_display)
      RETURNING id INTO v_household_id;
    END IF;
    NEW.household_id := v_household_id;
  END IF;

  -- store old household id in a temp column via PERFORM is not available; handle in AFTER trigger via separate call
  RETURN NEW;
END;
$$;

-- AFTER trigger: clean up empty old households
CREATE OR REPLACE FUNCTION public.profiles_cleanup_old_household()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.household_id IS NOT NULL AND OLD.household_id IS DISTINCT FROM NEW.household_id THEN
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE household_id = OLD.household_id)
       AND NOT EXISTS (SELECT 1 FROM public.children WHERE household_id = OLD.household_id) THEN
      DELETE FROM public.households WHERE id = OLD.household_id;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_assign_household ON public.profiles;
CREATE TRIGGER trg_profiles_assign_household
BEFORE INSERT OR UPDATE OF address_line1, address_line2, city, state, postal_code
ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.profiles_assign_household();

DROP TRIGGER IF EXISTS trg_profiles_cleanup_old_household ON public.profiles;
CREATE TRIGGER trg_profiles_cleanup_old_household
AFTER UPDATE OF household_id ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.profiles_cleanup_old_household();

-- Backfill: re-touch every profile so the trigger runs
UPDATE public.profiles SET address_line1 = address_line1;

-- Clean up any pre-existing empty households
DELETE FROM public.households h
WHERE NOT EXISTS (SELECT 1 FROM public.profiles WHERE household_id = h.id)
  AND NOT EXISTS (SELECT 1 FROM public.children WHERE household_id = h.id);
