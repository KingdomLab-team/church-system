-- First-run owner claim.
--
-- Each church runs its own private instance, so there is no central place to
-- seed the first superadmin. Instead, the person setting up the instance signs
-- in and claims owner access — but ONLY while the instance has no superadmin
-- yet. Once claimed, this is a no-op, so a later signup can never grab it.
-- Ownership is transferred afterward in-app via Role Management.

CREATE OR REPLACE FUNCTION public.claim_owner_access()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_existing integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Serialize concurrent claims so two simultaneous first-users can't both win.
  PERFORM pg_advisory_xact_lock(hashtext('claim_owner_access'));

  SELECT count(*) INTO v_existing FROM public.user_roles WHERE role = 'superadmin';
  IF v_existing > 0 THEN
    RAISE EXCEPTION 'Owner access has already been claimed';
  END IF;

  INSERT INTO public.user_roles (user_id, role) VALUES (v_uid, 'superadmin')
    ON CONFLICT (user_id, role) DO NOTHING;
  INSERT INTO public.user_roles (user_id, role) VALUES (v_uid, 'admin')
    ON CONFLICT (user_id, role) DO NOTHING;

  RETURN jsonb_build_object('ok', true, 'user_id', v_uid);
END;
$$;

-- True only while the instance is unclaimed — drives the onboarding CTA.
CREATE OR REPLACE FUNCTION public.owner_unclaimed()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'superadmin')
$$;

REVOKE ALL ON FUNCTION public.claim_owner_access() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.claim_owner_access() TO authenticated;
GRANT EXECUTE ON FUNCTION public.owner_unclaimed() TO authenticated, anon;
