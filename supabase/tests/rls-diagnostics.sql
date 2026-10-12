-- Diagnostics helper functions: only the service role may call them.
--
-- `applied_migration_count()` and `email_queue_depths()` are SECURITY DEFINER,
-- so they run as the owner and read schemas (supabase_migrations, pgmq) that no
-- browser client can otherwise touch. If EXECUTE ever leaks to anon or
-- authenticated, a signed-in member could enumerate the mail queues. These
-- assertions are the guard.
BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-000000000000', 'dadmin@test.local', 'authenticated', 'authenticated', '{"first_name":"Di","last_name":"Admin"}', now(), now()),
  ('00000000-0000-0000-0000-00000000d002', '00000000-0000-0000-0000-000000000000', 'dlead@test.local',  'authenticated', 'authenticated', '{"first_name":"Dee","last_name":"Leader"}', now(), now()),
  ('00000000-0000-0000-0000-00000000d003', '00000000-0000-0000-0000-000000000000', 'dmem@test.local',   'authenticated', 'authenticated', '{"first_name":"Dan","last_name":"Member"}', now(), now());
INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
FROM auth.users WHERE email LIKE 'd%@test.local' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-00000000d001', 'admin'),
  ('00000000-0000-0000-0000-00000000d001', 'superadmin'),
  ('00000000-0000-0000-0000-00000000d002', 'leader');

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
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN
    RAISE NOTICE 'ok: %', _label;
  END;
END $$;

-- anon
SELECT pg_temp.as_anon();
SELECT pg_temp.denied('anon cannot count applied migrations', 'SELECT public.applied_migration_count()');
SELECT pg_temp.denied('anon cannot read email queue depths', 'SELECT * FROM public.email_queue_depths()');

-- member
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000d003');
SELECT pg_temp.denied('a member cannot count applied migrations', 'SELECT public.applied_migration_count()');
SELECT pg_temp.denied('a member cannot read email queue depths', 'SELECT * FROM public.email_queue_depths()');

-- leader
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000d002');
SELECT pg_temp.denied('a leader cannot count applied migrations', 'SELECT public.applied_migration_count()');
SELECT pg_temp.denied('a leader cannot read email queue depths', 'SELECT * FROM public.email_queue_depths()');

-- staff/admin: still no direct access. Diagnostics goes through a server
-- function that uses the service-role client, never the admin's own session.
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000d001');
SELECT pg_temp.denied('an admin cannot count applied migrations from the browser', 'SELECT public.applied_migration_count()');
SELECT pg_temp.denied('an admin cannot read email queue depths from the browser', 'SELECT * FROM public.email_queue_depths()');

-- owner (super admin; d001 holds both roles) is still just an authenticated
-- session in the database.
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000d001');
SELECT pg_temp.denied('an owner cannot read email queue depths from the browser', 'SELECT * FROM public.email_queue_depths()');

-- service role: this is the only caller, and it must work.
SELECT pg_temp.as_service();
SELECT pg_temp.check('the service role can count applied migrations',
  public.applied_migration_count() IS NOT DISTINCT FROM public.applied_migration_count());
SELECT pg_temp.check('the service role can read email queue depths',
  (SELECT count(*) FROM public.email_queue_depths()) >= 0);
SELECT pg_temp.check('every queue depth reported is a real number',
  NOT EXISTS (SELECT 1 FROM public.email_queue_depths() WHERE depth IS NULL));

SELECT pg_temp.as_postgres();
ROLLBACK;
