-- SEC-03: a giver may not choose which Stripe customer they are.
--
-- profiles.stripe_customer_id was added as a plain column with a comment saying
-- it is "written only by the server". Nothing enforced that. It was absent from
-- profiles_prevent_privileged_self_update(), so an ordinary member could set it
-- to any `cus_…` value over PostgREST. createBillingPortalSession() then trusted
-- it and opened the Stripe billing portal for that customer using the church's
-- secret key, which is somebody else's giving history and control of their
-- recurring gifts.
--
-- The column keeps its existing read permissions. This only stops non-staff
-- from WRITING it, which is what the original comment claimed all along.
--
-- The guard silently restores the old value rather than raising, matching how
-- the existing privileged columns in this trigger behave: a member editing
-- their profile should not get an error about a field their form never showed
-- them.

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

  -- stripe_customer_id is server-owned for EVERYONE, staff included. Staff have
  -- no reason to repoint a giver at a different Stripe customer from a profile
  -- form, and the billing portal trusts this column completely. Checked before
  -- the staff bail-out below precisely so it covers staff too.
  IF NEW.stripe_customer_id IS DISTINCT FROM OLD.stripe_customer_id THEN
    NEW.stripe_customer_id := OLD.stripe_customer_id;
  END IF;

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

COMMENT ON COLUMN public.profiles.stripe_customer_id IS
  'Server-owned mapping from this account to its Stripe customer. Written only '
  'through the service role, which bypasses the guard trigger. Never derive '
  'billing-account ownership from an editable field such as profiles.email: '
  'that was SEC-03.';
