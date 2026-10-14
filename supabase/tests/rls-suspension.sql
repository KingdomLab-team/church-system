-- SEC-06. Suspension is the lever a church reaches for when someone has been
-- removed from a position of trust, often around children, often in a hurry.
-- It has to be real.
--
-- It was not: the UI signed a suspended user out, and the role helpers only
-- asked "is this user ID in user_roles?", so a suspended admin still satisfied
-- is_staff() and every policy built on it. A token in hand, or a direct
-- PostgREST call, kept all of it.
BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-00000000ca01', '00000000-0000-0000-0000-000000000000', 'csadmin@test.local',  'authenticated', 'authenticated', '{"first_name":"Ada","last_name":"Admin"}',  now(), now()),
  ('00000000-0000-0000-0000-00000000ca02', '00000000-0000-0000-0000-000000000000', 'csleader@test.local', 'authenticated', 'authenticated', '{"first_name":"Lee","last_name":"Leader"}', now(), now()),
  ('00000000-0000-0000-0000-00000000ca03', '00000000-0000-0000-0000-000000000000', 'csparent@test.local', 'authenticated', 'authenticated', '{"first_name":"Pat","last_name":"Parent"}', now(), now());
INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
FROM auth.users WHERE email LIKE 'cs%@test.local' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-00000000ca01', 'admin'),
  ('00000000-0000-0000-0000-00000000ca02', 'leader');

CREATE OR REPLACE FUNCTION pg_temp.as_user(_uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', _uid, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
END $$;
CREATE OR REPLACE FUNCTION pg_temp.as_postgres() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', '', true); PERFORM set_config('role', 'postgres', true);
END $$;
CREATE OR REPLACE FUNCTION pg_temp.check(_label text, _ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF NOT coalesce(_ok, false) THEN RAISE EXCEPTION 'RLS CHECK FAILED: %', _label; END IF;
  RAISE NOTICE 'ok: %', _label;
END $$;

-- Baseline: the roles work before anything is suspended, so a passing test
-- below cannot be "the helper returns false for everyone".
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('an active admin is staff',
  public.is_staff('00000000-0000-0000-0000-00000000ca01'));
SELECT pg_temp.check('an active leader is staff',
  public.is_staff('00000000-0000-0000-0000-00000000ca02'));
SELECT pg_temp.check('an active admin has the admin role',
  public.has_role('00000000-0000-0000-0000-00000000ca01', 'admin'));

-- ---------------------------------------------------------------------------
-- Suspend the admin.
-- ---------------------------------------------------------------------------
UPDATE public.profiles SET is_suspended = true, suspended_at = now()
  WHERE id = '00000000-0000-0000-0000-00000000ca01';

SELECT pg_temp.check('a suspended admin is no longer staff',
  NOT public.is_staff('00000000-0000-0000-0000-00000000ca01'));
SELECT pg_temp.check('a suspended admin no longer holds the admin role',
  NOT public.has_role('00000000-0000-0000-0000-00000000ca01', 'admin'));
SELECT pg_temp.check('suspending one person does not disturb anyone else',
  public.is_staff('00000000-0000-0000-0000-00000000ca02'));

-- The row is still in user_roles. Suspension revokes the authority, it does not
-- quietly delete the record of who held it.
SELECT pg_temp.check('the role row is kept, so the church can still see who held it',
  EXISTS (SELECT 1 FROM public.user_roles
    WHERE user_id = '00000000-0000-0000-0000-00000000ca01' AND role = 'admin'));

-- The part the UI never covered: a direct query with a token still in hand.
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ca01');
SELECT pg_temp.check('a suspended admin cannot read the congregation through a direct query',
  (SELECT count(*) FROM public.profiles) <= 1);

-- ---------------------------------------------------------------------------
-- Archiving is the same answer.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_postgres();
UPDATE public.profiles SET archived_at = now()
  WHERE id = '00000000-0000-0000-0000-00000000ca02';
SELECT pg_temp.check('an archived leader is no longer staff',
  NOT public.is_staff('00000000-0000-0000-0000-00000000ca02'));

-- ---------------------------------------------------------------------------
-- Suspension reaches family access too (SEC-02 + SEC-06 together).
-- ---------------------------------------------------------------------------
UPDATE public.profiles
SET home_address_line1 = '3 Cedar Road', home_city = 'Springfield',
    home_state = 'IL', home_postal_code = '62704'
WHERE id = '00000000-0000-0000-0000-00000000ca03';

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ca03');
SELECT pg_temp.check('an active member reaches their childless household',
  public.current_household_id() IS NOT NULL);

SELECT pg_temp.as_postgres();
UPDATE public.profiles SET is_suspended = true, suspended_at = now()
  WHERE id = '00000000-0000-0000-0000-00000000ca03';

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ca03');
SELECT pg_temp.check('a suspended member reaches no household at all',
  public.current_household_id() IS NULL);

-- ---------------------------------------------------------------------------
-- Reinstatement works. A suspension you cannot undo is its own outage.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_postgres();
UPDATE public.profiles SET is_suspended = false, suspended_at = NULL
  WHERE id = '00000000-0000-0000-0000-00000000ca01';
SELECT pg_temp.check('reinstating an admin restores staff access',
  public.is_staff('00000000-0000-0000-0000-00000000ca01'));

ROLLBACK;
