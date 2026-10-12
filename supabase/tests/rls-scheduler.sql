-- Scheduler assertions: atomic claim, announcement enqueue trigger, RLS.
BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-000000000000', 'admin@test.local',  'authenticated', 'authenticated', '{"first_name":"Ad","last_name":"Admin"}',  now(), now()),
  ('00000000-0000-0000-0000-00000000f002', '00000000-0000-0000-0000-000000000000', 'leader@test.local', 'authenticated', 'authenticated', '{"first_name":"Lee","last_name":"Leader"}', now(), now()),
  ('00000000-0000-0000-0000-00000000f003', '00000000-0000-0000-0000-000000000000', 'pat@test.local',    'authenticated', 'authenticated', '{"first_name":"Pat","last_name":"Member"}', now(), now());
INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
FROM auth.users WHERE email LIKE '%@test.local' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-00000000f001', 'admin'),
  ('00000000-0000-0000-0000-00000000f002', 'leader');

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

-- ---------------------------------------------------------------------------
-- Announcement enqueue trigger
-- ---------------------------------------------------------------------------
INSERT INTO public.announcements (id, title, body_html, publish_at, created_by)
VALUES ('00000000-0000-0000-0000-0000000000a1', 'Picnic', '<p>Sunday</p>', now() + interval '2 days', '00000000-0000-0000-0000-00000000f001');
SELECT pg_temp.check('a scheduled announcement enqueues one push job at publish_at',
  (SELECT count(*) FROM public.scheduled_jobs WHERE dedupe_key = 'announcement.push:00000000-0000-0000-0000-0000000000a1') = 1
  AND (SELECT run_at FROM public.scheduled_jobs WHERE dedupe_key = 'announcement.push:00000000-0000-0000-0000-0000000000a1')
      = (SELECT publish_at FROM public.announcements WHERE id = '00000000-0000-0000-0000-0000000000a1'));
UPDATE public.announcements SET publish_at = now() + interval '3 days' WHERE id = '00000000-0000-0000-0000-0000000000a1';
SELECT pg_temp.check('rescheduling moves the job instead of duplicating it',
  (SELECT count(*) FROM public.scheduled_jobs WHERE kind = 'announcement.push') = 1
  AND (SELECT run_at FROM public.scheduled_jobs WHERE kind = 'announcement.push') > now() + interval '2 days 23 hours');
UPDATE public.announcements SET push_sent_at = now() WHERE id = '00000000-0000-0000-0000-0000000000a1';
SELECT pg_temp.check('a manual push removes the pending job',
  (SELECT count(*) FROM public.scheduled_jobs WHERE kind = 'announcement.push') = 0);
INSERT INTO public.announcements (id, title, body_html, publish_at, created_by)
VALUES ('00000000-0000-0000-0000-0000000000a2', 'Gone', '<p>x</p>', now() + interval '1 day', '00000000-0000-0000-0000-00000000f001');
DELETE FROM public.announcements WHERE id = '00000000-0000-0000-0000-0000000000a2';
SELECT pg_temp.check('deleting an announcement removes its pending job',
  (SELECT count(*) FROM public.scheduled_jobs WHERE dedupe_key = 'announcement.push:00000000-0000-0000-0000-0000000000a2') = 0);

-- ---------------------------------------------------------------------------
-- Atomic claim
-- ---------------------------------------------------------------------------
INSERT INTO public.scheduled_jobs (id, kind, run_at, dedupe_key) VALUES
  ('00000000-0000-0000-0000-0000000000b1', 'workflow.notify', now() - interval '1 minute', 'workflow.notify:t1'),
  ('00000000-0000-0000-0000-0000000000b2', 'serve.reminder',  now() - interval '1 minute', 'serve.reminder:t1'),
  ('00000000-0000-0000-0000-0000000000b3', 'serve.reminder',  now() + interval '1 hour',   'serve.reminder:t2');
-- a crashed worker's job: running for 20 minutes
INSERT INTO public.scheduled_jobs (id, kind, run_at, status, locked_at, attempts, dedupe_key) VALUES
  ('00000000-0000-0000-0000-0000000000b4', 'workflow.notify', now() - interval '30 minutes', 'running', now() - interval '20 minutes', 1, 'workflow.notify:t0');

SELECT pg_temp.as_service();
CREATE TEMP TABLE claimed AS SELECT * FROM public.claim_scheduled_jobs(10, 'worker-a');
SELECT pg_temp.check('the service role claims only due jobs, including the stale running one',
  (SELECT count(*) FROM claimed) = 3
  AND NOT EXISTS (SELECT 1 FROM claimed WHERE id = '00000000-0000-0000-0000-0000000000b3')
  AND (SELECT bool_and(status = 'running' AND locked_by = 'worker-a') FROM claimed));
SELECT pg_temp.check('claiming increments attempts (stale job is on its second)',
  (SELECT attempts FROM claimed WHERE id = '00000000-0000-0000-0000-0000000000b4') = 2
  AND (SELECT attempts FROM claimed WHERE id = '00000000-0000-0000-0000-0000000000b1') = 1);
SELECT pg_temp.check('a second overlapping claim gets nothing',
  (SELECT count(*) FROM public.claim_scheduled_jobs(10, 'worker-b')) = 0);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_anon();
SELECT pg_temp.denied('anon cannot read jobs', 'SELECT count(*) FROM public.scheduled_jobs');
SELECT pg_temp.denied('anon cannot claim jobs', 'SELECT count(*) FROM public.claim_scheduled_jobs(1, ''x'')');

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000f003');
SELECT pg_temp.check('member sees no jobs', (SELECT count(*) FROM public.scheduled_jobs) = 0);
SELECT pg_temp.denied('member cannot claim jobs', 'SELECT count(*) FROM public.claim_scheduled_jobs(1, ''x'')');
SELECT pg_temp.denied('member cannot insert jobs',
  $q$INSERT INTO public.scheduled_jobs (kind, run_at) VALUES ('workflow.notify', now())$q$);

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000f002');
SELECT pg_temp.check('leader sees no jobs (admin-only panel)', (SELECT count(*) FROM public.scheduled_jobs) = 0);

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000f001');
SELECT pg_temp.check('admin reads every job', (SELECT count(*) FROM public.scheduled_jobs) = 4);
SELECT pg_temp.denied('admin cannot write jobs directly',
  $q$UPDATE public.scheduled_jobs SET status = 'pending' WHERE id = '00000000-0000-0000-0000-0000000000b4'$q$);
SELECT pg_temp.denied('admin cannot claim jobs', 'SELECT count(*) FROM public.claim_scheduled_jobs(1, ''x'')');

SELECT pg_temp.as_postgres();
SELECT 'All scheduler checks passed' AS result;
ROLLBACK;
