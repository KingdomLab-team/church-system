-- SEC-05. The first owner role must not go to whoever signs up first.
--
-- The claim code itself is checked in the server function; what this suite
-- proves is that the browser cannot go around that check by calling the
-- database directly, and that the server's path still works exactly once.
BEGIN;

-- Start from an unclaimed install. Other suites roll back, but be explicit.
DELETE FROM public.user_roles WHERE role = 'superadmin';

INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-00000000fa01', '00000000-0000-0000-0000-000000000000', 'finstaller@test.local', 'authenticated', 'authenticated', '{"first_name":"Ivy","last_name":"Installer"}', now(), now()),
  ('00000000-0000-0000-0000-00000000fa02', '00000000-0000-0000-0000-000000000000', 'fstranger@test.local',  'authenticated', 'authenticated', '{"first_name":"Sam","last_name":"Stranger"}',  now(), now());
INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
FROM auth.users WHERE email LIKE 'f%@test.local' ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION pg_temp.as_user(_uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', _uid, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
END $$;
CREATE OR REPLACE FUNCTION pg_temp.as_anon() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  PERFORM set_config('role', 'anon', true);
END $$;
CREATE OR REPLACE FUNCTION pg_temp.as_service() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('role', 'service_role', true);
END $$;
CREATE OR REPLACE FUNCTION pg_temp.as_postgres() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('role', 'postgres', true);
END $$;
CREATE OR REPLACE FUNCTION pg_temp.check(_label text, _ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF NOT coalesce(_ok, false) THEN RAISE EXCEPTION 'RLS CHECK FAILED: %', _label; END IF;
  RAISE NOTICE 'ok: %', _label;
END $$;
CREATE OR REPLACE FUNCTION pg_temp.denied(_label text, _sql text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE _sql;
    RAISE EXCEPTION 'RLS CHECK FAILED: % (statement was allowed)', _label;
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'ok: %', _label;
  END;
END $$;
CREATE OR REPLACE FUNCTION pg_temp.refused(_label text, _sql text, _expect text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE _sql;
    RAISE EXCEPTION 'RLS CHECK FAILED: % (statement was allowed)', _label;
  EXCEPTION WHEN raise_exception THEN
    IF position(_expect in SQLERRM) = 0 THEN
      RAISE EXCEPTION 'RLS CHECK FAILED: % (wrong error: %)', _label, SQLERRM;
    END IF;
    RAISE NOTICE 'ok: %', _label;
  END;
END $$;

-- ---------------------------------------------------------------------------
-- The attack: a stranger finds the brand-new site and claims it first.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000fa02');
SELECT pg_temp.check('baseline: the install is unclaimed', public.owner_unclaimed());
SELECT pg_temp.denied('a signed-in stranger cannot call claim_owner_access() directly',
  'SELECT public.claim_owner_access()');
SELECT pg_temp.denied('a signed-in stranger cannot call claim_owner_access_for() either',
  $q$SELECT public.claim_owner_access_for('00000000-0000-0000-0000-00000000fa02')$q$);

SELECT pg_temp.as_anon();
SELECT pg_temp.denied('an anonymous visitor cannot claim',
  $q$SELECT public.claim_owner_access_for('00000000-0000-0000-0000-00000000fa02')$q$);

SELECT pg_temp.as_postgres();
SELECT pg_temp.check('after all that, nobody owns the install',
  NOT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'superadmin'));

-- ---------------------------------------------------------------------------
-- The server path: after checking the claim code, grant the installer.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_service();
SELECT public.claim_owner_access_for('00000000-0000-0000-0000-00000000fa01');
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('the server can grant the installer owner access',
  EXISTS (SELECT 1 FROM public.user_roles
    WHERE user_id = '00000000-0000-0000-0000-00000000fa01' AND role = 'superadmin'));
SELECT pg_temp.check('...and admin with it',
  EXISTS (SELECT 1 FROM public.user_roles
    WHERE user_id = '00000000-0000-0000-0000-00000000fa01' AND role = 'admin'));

SELECT pg_temp.as_service();
SELECT pg_temp.refused('a second claim is refused once an owner exists',
  $q$SELECT public.claim_owner_access_for('00000000-0000-0000-0000-00000000fa02')$q$,
  'already been claimed');
SELECT pg_temp.refused('an account that does not exist cannot be made owner',
  $q$SELECT public.claim_owner_access_for('00000000-0000-0000-0000-0000000000ff')$q$,
  'No such account');

ROLLBACK;
