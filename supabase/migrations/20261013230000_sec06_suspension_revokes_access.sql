-- SEC-06: suspending an account did not take its access away.
--
-- The UI signs a suspended user out, which is a cosmetic answer to a security
-- question. The role helpers below only ever asked "is this user ID in
-- user_roles?", so a suspended staff account still satisfied is_staff() and
-- every policy built on it. Anyone holding a token, or talking to PostgREST
-- directly rather than through the app, kept the access the church thought it
-- had removed.
--
-- Suspension is the lever a church reaches for in exactly the situation where
-- it must work: someone has been removed from a role of trust, often around
-- children or money, and often in a hurry.
--
-- An account that is suspended or archived now holds no role at all. This is
-- the single place to fix it: every household, giving, check-in and admin
-- policy in the schema goes through one of these three functions.

-- has_role() is the base. is_staff() and is_superadmin() query user_roles
-- directly rather than calling it, so all three are updated.
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = _user_id
      AND ur.role = _role
      AND NOT COALESCE(p.is_suspended, false)
      AND p.archived_at IS NULL
  )
$$;

CREATE OR REPLACE FUNCTION public.is_staff(_user_id uuid)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = _user_id
      AND ur.role IN ('admin','leader')
      AND NOT COALESCE(p.is_suspended, false)
      AND p.archived_at IS NULL
  )
$$;

CREATE OR REPLACE FUNCTION public.is_superadmin(_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = _uid
      AND ur.role = 'superadmin'
      AND NOT COALESCE(p.is_suspended, false)
      AND p.archived_at IS NULL
  )
$$;

-- The INNER JOIN above means a role row with no profile grants nothing. That is
-- deliberate: a role belongs to a person, and a role with no person attached is
-- either stale data or something gone wrong, neither of which should carry
-- authority.

COMMENT ON FUNCTION public.is_staff(uuid) IS
  'Staff access. False for a suspended or archived account, because suspension '
  'that only signs someone out of the UI is not suspension (SEC-06). Keep the '
  'profile join: every household, giving, check-in and admin policy relies on '
  'this one answer.';

-- current_household_id() deserves the same treatment: a suspended member should
-- not keep reaching their household's children through PostgREST. Rebuilt here
-- rather than in the SEC-02 migration so each fix stands on its own, and
-- carrying the SEC-02 verification rule forward unchanged.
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
    AND NOT COALESCE(p.is_suspended, false)
    AND p.archived_at IS NULL
    AND (
      p.household_verified_at IS NOT NULL
      OR NOT public.household_has_children(p.household_id)
    )
$$;

REVOKE EXECUTE ON FUNCTION public.current_household_id() FROM PUBLIC, anon;
