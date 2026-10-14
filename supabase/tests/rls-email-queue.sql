-- SEC-01. The email queue is the church's own outbound mail, and the
-- auth_emails queue carries rendered confirmation and password-recovery links.
--
-- Three promises asserted here rather than assumed:
--   * nobody signed in can read a queued auth email, because reading one is
--     reading somebody's password-reset link;
--   * nobody signed in can enqueue mail, because the church's verified sending
--     domain is a thing people would abuse;
--   * an anonymous visitor can do neither.
--
-- The original migration revoked these functions FROM PUBLIC only. Supabase
-- grants EXECUTE on every public function to anon and authenticated explicitly,
-- and revoking from PUBLIC does not remove an explicit role grant, so both
-- roles kept access. This test fails closed against that mistake returning.
BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-0000000e0001', '00000000-0000-0000-0000-000000000000', 'eqmem@test.local',   'authenticated', 'authenticated', '{"first_name":"Mel","last_name":"Member"}', now(), now()),
  ('00000000-0000-0000-0000-0000000e0002', '00000000-0000-0000-0000-000000000000', 'eqadmin@test.local', 'authenticated', 'authenticated', '{"first_name":"Ada","last_name":"Admin"}',  now(), now());
INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
FROM auth.users WHERE email LIKE 'eq%@test.local' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role)
VALUES ('00000000-0000-0000-0000-0000000e0002', 'admin');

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
-- Same shape as the other suites, plus undefined_function: a revoked function
-- is invisible to PostgREST's resolver as well as unexecutable.
CREATE OR REPLACE FUNCTION pg_temp.denied(_label text, _sql text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE _sql;
    RAISE EXCEPTION 'RLS CHECK FAILED: % (statement was allowed)', _label;
  EXCEPTION WHEN insufficient_privilege OR undefined_function THEN
    RAISE NOTICE 'ok: %', _label;
  END;
END $$;

-- Seed one auth email as the privileged role, so there is something worth
-- stealing in the queue.
SELECT pg_temp.as_postgres();
SELECT public.enqueue_email('auth_emails', jsonb_build_object(
  'message_id', 'sec01-seed',
  'to',         'victim@test.local',
  'subject',    'Reset your password',
  'html',       '<a href="https://example.test/reset#token=SECRET">Reset</a>',
  'label',      'recovery'
));

-- ---------------------------------------------------------------------------
-- An ordinary signed-in member
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000e0001');

SELECT pg_temp.denied('a member cannot read the auth email queue',
  $q$ SELECT public.read_email_batch('auth_emails', 10, 30) $q$);

SELECT pg_temp.denied('a member cannot send mail from the church''s domain',
  $q$ SELECT public.enqueue_email('transactional_emails', '{"to":"anyone@test.local"}'::jsonb) $q$);

SELECT pg_temp.denied('a member cannot delete queued mail',
  $q$ SELECT public.delete_email('auth_emails', 1) $q$);

SELECT pg_temp.denied('a member cannot shunt queued mail to the dead letter queue',
  $q$ SELECT public.move_to_dlq('auth_emails', 'auth_emails_dlq', 1, '{}'::jsonb) $q$);

-- ---------------------------------------------------------------------------
-- An admin is still not the mail worker
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000e0002');

SELECT pg_temp.denied('not even an admin reads queued password-reset links',
  $q$ SELECT public.read_email_batch('auth_emails', 10, 30) $q$);

-- ---------------------------------------------------------------------------
-- An anonymous visitor
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_anon();

SELECT pg_temp.denied('a visitor cannot read the auth email queue',
  $q$ SELECT public.read_email_batch('auth_emails', 10, 30) $q$);

SELECT pg_temp.denied('a visitor cannot enqueue mail',
  $q$ SELECT public.enqueue_email('auth_emails', '{"to":"anyone@test.local"}'::jsonb) $q$);

-- ---------------------------------------------------------------------------
-- The worker still works. A lockdown that breaks sending is not a fix.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('the mail worker can still read its batch',
  (SELECT count(*) FROM public.read_email_batch('auth_emails', 10, 30)) >= 1);

ROLLBACK;
