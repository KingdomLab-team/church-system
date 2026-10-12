
-- 1) Programs: hide leader contact from anonymous visitors
REVOKE SELECT (leader_email, leader_phone) ON public.programs FROM anon;

-- 2) Facility reservations: hide PII from anonymous visitors (column-level)
REVOKE SELECT (requester_name, requester_email, requester_phone, internal_notes, organization, purpose)
  ON public.facility_reservations FROM anon;

-- 3) Realtime: drop sensitive table from publication
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='facility_rental_requests'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime DROP TABLE public.facility_rental_requests';
  END IF;
END $$;

-- 4) Profiles: prevent self-elevation of privileged columns
CREATE OR REPLACE FUNCTION public.profiles_prevent_privileged_self_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_staff boolean := false;
  v_is_super boolean := false;
BEGIN
  -- Service role / no auth context => allow (admin/server-side flows)
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;

  v_is_staff := public.is_staff(auth.uid());
  v_is_super := public.is_superadmin(auth.uid());

  IF v_is_staff OR v_is_super THEN
    RETURN NEW;
  END IF;

  -- Non-staff: lock down privileged columns
  IF NEW.affiliation IS DISTINCT FROM OLD.affiliation THEN
    NEW.affiliation := OLD.affiliation;
  END IF;
  IF NEW.is_suspended IS DISTINCT FROM OLD.is_suspended THEN
    NEW.is_suspended := OLD.is_suspended;
  END IF;
  IF NEW.suspended_at IS DISTINCT FROM OLD.suspended_at THEN
    NEW.suspended_at := OLD.suspended_at;
  END IF;
  IF NEW.archived_at IS DISTINCT FROM OLD.archived_at THEN
    NEW.archived_at := OLD.archived_at;
  END IF;
  IF NEW.staff_checkout_pin_hash IS DISTINCT FROM OLD.staff_checkout_pin_hash THEN
    NEW.staff_checkout_pin_hash := OLD.staff_checkout_pin_hash;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_prevent_privileged_self_update ON public.profiles;
CREATE TRIGGER profiles_prevent_privileged_self_update
BEFORE UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.profiles_prevent_privileged_self_update();

-- 5) Set fixed search_path on functions that lacked it
ALTER FUNCTION public.move_to_dlq(text, text, bigint, jsonb) SET search_path = public, pgmq;
ALTER FUNCTION public.enqueue_email(text, jsonb) SET search_path = public, pgmq;
ALTER FUNCTION public.read_email_batch(text, integer, integer) SET search_path = public, pgmq;
ALTER FUNCTION public.delete_email(text, bigint) SET search_path = public, pgmq;
ALTER FUNCTION public.format_address_display(text, text, text, text, text) SET search_path = public;
ALTER FUNCTION public.normalize_state(text) SET search_path = public;
ALTER FUNCTION public.normalize_address(text, text, text, text) SET search_path = public;
