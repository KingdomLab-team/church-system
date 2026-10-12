
CREATE OR REPLACE FUNCTION public.donations_link_user_by_email()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text := nullif(trim(lower(coalesce(NEW.donor_email, ''))), '');
  v_uid uuid;
BEGIN
  IF NEW.user_id IS NULL AND v_email IS NOT NULL THEN
    SELECT id INTO v_uid FROM public.profiles WHERE lower(email) = v_email LIMIT 1;
    IF v_uid IS NOT NULL THEN
      NEW.user_id := v_uid;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_donations_link_user_by_email ON public.donations;
CREATE TRIGGER trg_donations_link_user_by_email
  BEFORE INSERT OR UPDATE OF donor_email ON public.donations
  FOR EACH ROW EXECUTE FUNCTION public.donations_link_user_by_email();

-- Backfill existing donations
UPDATE public.donations d
SET user_id = p.id
FROM public.profiles p
WHERE d.user_id IS NULL
  AND d.donor_email IS NOT NULL
  AND lower(d.donor_email) = lower(p.email);
