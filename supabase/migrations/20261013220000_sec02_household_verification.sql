-- SEC-02: an address you typed is a suggestion, not proof you live with someone.
--
-- profiles_assign_household() matches a user-entered address against
-- households.address_normalized (line1 + city + state + postal; apartment line 2
-- is deliberately dropped) and assigns household_id on the strength of that
-- match alone. current_household_id() is one line reading that column, and
-- twenty-four policy clauses hang off it, covering profiles, households,
-- household_members, children, authorized_pickups, restricted_pickups and four
-- storage policies for child photos.
--
-- So an ordinary member who typed a neighbour's street address joined their
-- household and got read AND WRITE on that family's children: medical notes,
-- allergies, and the authorized-pickup list used at the check-in desk. No
-- attacker skill required. This is the finding that held the launch.
--
-- SCOPE OF THIS FIX, as decided by the project owner:
--
--   Verification is required only to reach a household that CONTAINS CHILDREN.
--   A household of adults with no children keeps working on an address match.
--
-- That is a deliberate trade. It leaves co-resident adult profile data reachable
-- by an address match, and it keeps the common case (a family joining a church,
-- a couple at the same address) friction-free. What it closes is the path to
-- other people's children, which is the part that cannot be allowed to fail.
-- The gate is dynamic: the moment a child is added to a household, every
-- unverified adult on it loses access until staff confirm them.
--
-- NO BACKFILL, also as decided by the project owner. Every existing link starts
-- unverified. Staff confirm each one. Stamping existing rows verified would
-- preserve any wrongly-joined account that already exists, which is exactly the
-- thing being fixed.

-- ---------------------------------------------------------------------------
-- 1. The verification stamp
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS household_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS household_verified_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.profiles.household_verified_at IS
  'When this account''s household link was confirmed by a person. NULL means '
  'the link came from an address match alone, which is not proof of anything. '
  'Required to reach a household containing children (SEC-02). Server-owned: '
  'the guard trigger rejects writes from any API role.';

CREATE INDEX IF NOT EXISTS idx_profiles_household_verified_at
  ON public.profiles(household_verified_at);

-- ---------------------------------------------------------------------------
-- 2. Does this household contain children?
-- ---------------------------------------------------------------------------
-- public.children is a security_invoker view over household_members, so it
-- cannot be used inside a SECURITY DEFINER gate without re-entering the very
-- policies this gate feeds. Read the base table directly.
CREATE OR REPLACE FUNCTION public.household_has_children(_household_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.household_members
    WHERE household_id = _household_id AND member_kind = 'child'
  )
$$;

REVOKE EXECUTE ON FUNCTION public.household_has_children(uuid) FROM PUBLIC, anon;

-- ---------------------------------------------------------------------------
-- 3. The gate itself
-- ---------------------------------------------------------------------------
-- Every household-scoped policy in the schema calls this. Changing it here
-- changes all twenty-four clauses at once, which is the only reason this fix is
-- tractable: there is exactly one place where household trust is decided.
CREATE OR REPLACE FUNCTION public.current_household_id()
RETURNS uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.household_id
  FROM public.profiles p
  WHERE p.id = auth.uid()
    AND p.household_id IS NOT NULL
    AND (
      -- Confirmed by a person: full access.
      p.household_verified_at IS NOT NULL
      -- Otherwise the address match is trusted only while there are no
      -- children on the household to reach.
      OR NOT public.household_has_children(p.household_id)
    )
$$;

REVOKE EXECUTE ON FUNCTION public.current_household_id() FROM PUBLIC, anon;

COMMENT ON FUNCTION public.current_household_id() IS
  'The household this account may act on. Returns NULL when the link is '
  'unverified AND the household contains children (SEC-02). Every '
  'household-scoped policy routes through here, so this is the single place '
  'household trust is decided. Do not reintroduce a bare read of '
  'profiles.household_id.';

-- ---------------------------------------------------------------------------
-- 4. Moving house drops the stamp
-- ---------------------------------------------------------------------------
-- Without this the fix is decorative: verify once, then edit your address to a
-- family with children and carry the stamp over. Any change of household
-- invalidates the confirmation, because it was a confirmation of a specific
-- link and not of the person.
--
-- Wrapped around the existing assignment trigger's work rather than replacing
-- it: the address columns, the mirroring and the household creation are all
-- unchanged, and the only new behaviour is the stamp.
CREATE OR REPLACE FUNCTION public.profiles_clear_household_verification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- A brand-new profile has never been confirmed by anyone.
    NEW.household_verified_at := NULL;
    NEW.household_verified_by := NULL;
    RETURN NEW;
  END IF;

  IF NEW.household_id IS DISTINCT FROM OLD.household_id THEN
    NEW.household_verified_at := NULL;
    NEW.household_verified_by := NULL;
  END IF;

  RETURN NEW;
END;
$$;

-- Runs AFTER profiles_assign_household (alphabetical order on a BEFORE trigger
-- with the same event), so NEW.household_id is already the resolved value.
DROP TRIGGER IF EXISTS zz_profiles_clear_household_verification ON public.profiles;
CREATE TRIGGER zz_profiles_clear_household_verification
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_clear_household_verification();

-- ---------------------------------------------------------------------------
-- 5. Only staff confirm, and only through this function
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.verify_household_membership(_profile_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_staff(auth.uid()) THEN
    RAISE EXCEPTION 'Only staff may confirm a household membership';
  END IF;
  IF _profile_id IS NULL THEN
    RAISE EXCEPTION 'A profile is required';
  END IF;

  -- SECURITY DEFINER raises privileges, not identity: auth.uid() is still the
  -- staff member, so the guard trigger below would revert this write like any
  -- other. This transaction-local flag is how the guard tells "staff confirmed
  -- through the proper function" from "something wrote the column directly".
  -- It is not reachable from the API: PostgREST exposes functions in public,
  -- and set_config lives in pg_catalog.
  PERFORM set_config('app.household_verification', 'on', true);

  UPDATE public.profiles
  SET household_verified_at = now(),
      household_verified_by = auth.uid()
  WHERE id = _profile_id
    AND household_id IS NOT NULL;

  PERFORM set_config('app.household_verification', 'off', true);

  IF NOT FOUND THEN
    RAISE EXCEPTION 'That account has no household to confirm';
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.verify_household_membership(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_household_membership(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.revoke_household_membership(_profile_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_staff(auth.uid()) THEN
    RAISE EXCEPTION 'Only staff may revoke a household membership';
  END IF;

  PERFORM set_config('app.household_verification', 'on', true);

  UPDATE public.profiles
  SET household_verified_at = NULL,
      household_verified_by = NULL
  WHERE id = _profile_id;

  PERFORM set_config('app.household_verification', 'off', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.revoke_household_membership(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_household_membership(uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. Nobody writes the stamp directly
-- ---------------------------------------------------------------------------
-- Extends the SEC-03 guard. household_verified_at and household_verified_by are
-- server-owned for EVERYONE, staff included: staff confirm through
-- verify_household_membership(), which records who did it. A profile form that
-- could set its own verification stamp would be the original bug wearing a hat.
--
-- household_id and its home/mailing counterparts are locked for non-staff too.
-- The audit noted that direct modification of household_id was not covered by
-- the field guard, so a member could skip the address trigger entirely and
-- simply assign themselves a household.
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

  -- Server-owned for everyone, staff included.
  IF NEW.stripe_customer_id IS DISTINCT FROM OLD.stripe_customer_id THEN
    NEW.stripe_customer_id := OLD.stripe_customer_id;
  END IF;
  -- The verification stamp moves only through verify_household_membership() /
  -- revoke_household_membership(), which set this transaction-local flag. Every
  -- other writer, staff included, has the change reverted.
  IF coalesce(current_setting('app.household_verification', true), 'off') <> 'on' THEN
    IF NEW.household_verified_at IS DISTINCT FROM OLD.household_verified_at THEN
      NEW.household_verified_at := OLD.household_verified_at;
    END IF;
    IF NEW.household_verified_by IS DISTINCT FROM OLD.household_verified_by THEN
      NEW.household_verified_by := OLD.household_verified_by;
    END IF;
  END IF;

  v_is_staff := public.is_staff(auth.uid());
  v_is_super := public.is_superadmin(auth.uid());

  IF v_is_staff OR v_is_super THEN
    RETURN NEW;
  END IF;

  -- Non-staff: household assignment comes from the address trigger, never from
  -- a direct write.
  IF NEW.household_id IS DISTINCT FROM OLD.household_id THEN
    NEW.household_id := OLD.household_id;
  END IF;
  IF NEW.home_household_id IS DISTINCT FROM OLD.home_household_id THEN
    NEW.home_household_id := OLD.home_household_id;
  END IF;
  IF NEW.mailing_household_id IS DISTINCT FROM OLD.mailing_household_id THEN
    NEW.mailing_household_id := OLD.mailing_household_id;
  END IF;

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
