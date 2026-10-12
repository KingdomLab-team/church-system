-- Importer assertions: source-id idempotency keys, run history RLS, and
-- bulk imports not behaving like live events.
BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-000000000000', 'admin@test.local',  'authenticated', 'authenticated', '{"first_name":"Ad","last_name":"Admin"}',  now(), now()),
  ('00000000-0000-0000-0000-00000000b002', '00000000-0000-0000-0000-000000000000', 'leader@test.local', 'authenticated', 'authenticated', '{"first_name":"Lee","last_name":"Leader"}', now(), now()),
  ('00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-000000000000', 'pat@test.local',    'authenticated', 'authenticated', '{"first_name":"Pat","last_name":"Member"}', now(), now());
INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
FROM auth.users WHERE email LIKE '%@test.local' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-00000000b001', 'admin'),
  ('00000000-0000-0000-0000-00000000b002', 'leader');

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
CREATE OR REPLACE FUNCTION pg_temp.denied(_label text, _sql text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE _sql;
    RAISE EXCEPTION 'RLS CHECK FAILED: % (statement was allowed)', _label;
  EXCEPTION WHEN insufficient_privilege OR check_violation OR unique_violation THEN
    RAISE NOTICE 'ok: %', _label;
  END;
END $$;

-- A workflow that would fire on every new contact.
INSERT INTO public.workflows (id, name, trigger_type, active) VALUES ('00000000-0000-0000-0000-0000000000a1', 'Follow-up', 'new_contact', true);
INSERT INTO public.workflow_steps (workflow_id, name, sort_order) VALUES ('00000000-0000-0000-0000-0000000000a1', 'Call', 0);

-- Imported contacts carry a source id and open no cards.
INSERT INTO public.contacts (first_name, last_name, email, contact_type, source, source_system, source_id)
VALUES ('Imp', 'Orted', 'imp@test.local', 'member', 'pco_import', 'pco', 'person:100');
SELECT pg_temp.check('an imported contact opens no workflow card',
  (SELECT count(*) FROM public.workflow_cards) = 0);
SELECT pg_temp.denied('the same source id cannot be inserted twice (idempotency key)',
  $q$INSERT INTO public.contacts (first_name, email, contact_type, source, source_system, source_id) VALUES ('Dup', 'dup@test.local', 'member', 'pco_import', 'pco', 'person:100')$q$);
INSERT INTO public.contacts (first_name, last_name, email, contact_type, source)
VALUES ('Live', 'Visitor', 'live@test.local', 'visitor', 'connect_card');
SELECT pg_temp.check('a live connect card still opens a card',
  (SELECT count(*) FROM public.workflow_cards) = 1);

-- Imported check-ins do not count as a first check-in.
INSERT INTO public.workflows (id, name, trigger_type, active) VALUES ('00000000-0000-0000-0000-0000000000a2', 'First visit', 'first_checkin', true);
INSERT INTO public.workflow_steps (workflow_id, name, sort_order) VALUES ('00000000-0000-0000-0000-0000000000a2', 'Call', 0);
INSERT INTO public.households (id, name) VALUES ('00000000-0000-0000-0000-0000000000f1', 'Fam');
INSERT INTO public.household_members (id, household_id, first_name, member_kind, is_primary, email)
VALUES ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000f1', 'Parent', 'adult', true, 'parent@test.local'),
       ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000f1', 'Kid', 'child', false, NULL);
INSERT INTO public.checkin_rooms (id, name, active) VALUES ('00000000-0000-0000-0000-0000000000f4', 'Imported', false);
INSERT INTO public.checkin_sessions (child_id, room_id, service_date, security_code, status, imported, source_system, source_id)
VALUES ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000f4', '2025-01-05', 'IMPORT', 'checked_out', true, 'pco', 'checkin:1');
SELECT pg_temp.check('an imported check-in opens no first-visit card',
  (SELECT count(*) FROM public.workflow_cards WHERE workflow_id = '00000000-0000-0000-0000-0000000000a2') = 0);
INSERT INTO public.checkin_sessions (child_id, room_id, service_date, security_code)
VALUES ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000f4', current_date, 'AB12');
SELECT pg_temp.check('a live check-in after imported history is not treated as a first visit either',
  (SELECT count(*) FROM public.workflow_cards WHERE workflow_id = '00000000-0000-0000-0000-0000000000a2') = 0);

-- Run history RLS
INSERT INTO public.import_runs (kind, row_count, created_count) VALUES ('people', 10, 10);
SELECT pg_temp.as_anon();
SELECT pg_temp.denied('anon cannot read import runs', 'SELECT count(*) FROM public.import_runs');
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000b003');
SELECT pg_temp.check('member sees no import runs', (SELECT count(*) FROM public.import_runs) = 0);
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000b002');
SELECT pg_temp.check('leader sees no import runs (admin only)', (SELECT count(*) FROM public.import_runs) = 0);
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000b001');
SELECT pg_temp.check('admin reads import runs', (SELECT count(*) FROM public.import_runs) = 1);
SELECT pg_temp.denied('admin cannot write import runs directly',
  $q$INSERT INTO public.import_runs (kind) VALUES ('people')$q$);

-- Planning Center API credentials are owner-only secrets, like the other
-- integration keys (and the push key the background-check migration dropped).
SELECT pg_temp.as_postgres();
INSERT INTO public.app_settings (key, value) VALUES ('pco.secret', 'pco_secret_value'), ('pco.app_id', 'pco_app_id')
ON CONFLICT (key) DO UPDATE SET value = excluded.value;
SELECT pg_temp.check('Planning Center keys are classified as secrets',
  public.is_secret_setting_key('pco.secret') AND public.is_secret_setting_key('pco.app_id'));
SELECT pg_temp.check('the push private key is still classified as a secret',
  public.is_secret_setting_key('push.vapid_private_key'));
SELECT pg_temp.check('and the background-check webhook secret still is',
  public.is_secret_setting_key('background_check.webhook_secret'));
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000b001');
SELECT pg_temp.check('a plain admin cannot read Planning Center keys from a browser',
  (SELECT count(*) FROM public.app_settings WHERE key LIKE 'pco.%') = 0);

SELECT pg_temp.as_postgres();
SELECT 'All import checks passed' AS result;
ROLLBACK;
