-- SEC-05: the owner role no longer goes to whoever claims first.
--
-- claim_owner_access() was callable by any signed-in account, and a new site is
-- public from its first deploy. Whoever found the address and signed up before
-- the installer became the owner of the church's data.
--
-- The claim now happens on the server, after the server has checked the
-- installer's OWNER_CLAIM_CODE (src/utils/ownership.functions.ts). That check
-- is only worth anything if the browser cannot skip it, so:
--
--   - claim_owner_access() is no longer callable by `authenticated`.
--   - claim_owner_access_for(_user_id) does the same single-shot, serialized
--     grant for a named account and is callable by the service role only.
--     `npm run setup` uses it too: it already holds the service-role key, which
--     is the stronger proof of being the installer.
--
-- Already-claimed installs are unaffected: both functions refuse once an owner
-- exists, exactly as before.

CREATE OR REPLACE FUNCTION public.claim_owner_access_for(_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing integer;
BEGIN
  IF _user_id IS NULL THEN
    RAISE EXCEPTION 'No account given';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = _user_id) THEN
    RAISE EXCEPTION 'No such account';
  END IF;

  -- Same lock key as claim_owner_access(), so the two cannot race each other.
  PERFORM pg_advisory_xact_lock(hashtext('claim_owner_access'));

  SELECT count(*) INTO v_existing FROM public.user_roles WHERE role = 'superadmin';
  IF v_existing > 0 THEN
    RAISE EXCEPTION 'Owner access has already been claimed';
  END IF;

  INSERT INTO public.user_roles (user_id, role) VALUES (_user_id, 'superadmin')
    ON CONFLICT (user_id, role) DO NOTHING;
  INSERT INTO public.user_roles (user_id, role) VALUES (_user_id, 'admin')
    ON CONFLICT (user_id, role) DO NOTHING;

  RETURN jsonb_build_object('ok', true, 'user_id', _user_id);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_owner_access_for(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_owner_access_for(uuid) TO service_role;

-- The old entry point stays defined (nothing breaks if a stale client calls
-- it) but a browser can no longer reach it.
REVOKE ALL ON FUNCTION public.claim_owner_access() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.claim_owner_access_for(uuid) IS
  'SEC-05. Grants the first owner role to a named account. Service role only: '
  'the server calls it after checking OWNER_CLAIM_CODE, and npm run setup calls '
  'it with the service-role key. Refuses once any owner exists.';
