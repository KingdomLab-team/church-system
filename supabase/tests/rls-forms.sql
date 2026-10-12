-- RLS assertions for the form builder (see rls-groups.sql for how to run).
-- Roles: anon, member (submitter), other member, leader (staff), admin, owner.
BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-000000000000', 'owner@test.local',  'authenticated', 'authenticated', '{"first_name":"Ov","last_name":"Owner"}',  now(), now()),
  ('00000000-0000-0000-0000-00000000d002', '00000000-0000-0000-0000-000000000000', 'admin@test.local',  'authenticated', 'authenticated', '{"first_name":"Ad","last_name":"Admin"}',  now(), now()),
  ('00000000-0000-0000-0000-00000000d003', '00000000-0000-0000-0000-000000000000', 'leader@test.local', 'authenticated', 'authenticated', '{"first_name":"Lee","last_name":"Leader"}', now(), now()),
  ('00000000-0000-0000-0000-00000000d004', '00000000-0000-0000-0000-000000000000', 'pat@test.local',    'authenticated', 'authenticated', '{"first_name":"Pat","last_name":"Member"}', now(), now()),
  ('00000000-0000-0000-0000-00000000d005', '00000000-0000-0000-0000-000000000000', 'other@test.local',  'authenticated', 'authenticated', '{"first_name":"Ot","last_name":"Other"}',  now(), now());
INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
FROM auth.users WHERE email LIKE '%@test.local' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-00000000d001', 'superadmin'),
  ('00000000-0000-0000-0000-00000000d001', 'admin'),
  ('00000000-0000-0000-0000-00000000d002', 'admin'),
  ('00000000-0000-0000-0000-00000000d003', 'leader');

INSERT INTO public.forms (id, slug, title, status, notify_emails) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'vbs', 'VBS signup', 'open',   '{"pastor@test.local"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'wip', 'Work in progress', 'draft', '{}'),
  ('00000000-0000-0000-0000-0000000000a3', 'old', 'Last year', 'closed', '{}');
INSERT INTO public.form_fields (form_id, key, label, type) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'child_name', 'Child name', 'text'),
  ('00000000-0000-0000-0000-0000000000a2', 'secret', 'Secret question', 'text');
INSERT INTO public.form_submissions (id, form_id, submitted_by, payload) VALUES
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000d004', '{"child_name":"Sam"}'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a1', NULL, '{"child_name":"Anon kid"}'),
  ('00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000d005', '{"child_name":"Ollie"}');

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
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN
    RAISE NOTICE 'ok: %', _label;
  END;
END $$;

-- 1. anon ------------------------------------------------------------------
SELECT pg_temp.as_anon();
SELECT pg_temp.check('anon sees published forms only (open + closed, not draft)',
  (SELECT count(*) FROM public.forms) = 2
  AND NOT EXISTS (SELECT 1 FROM public.forms WHERE status = 'draft'));
SELECT pg_temp.check('anon sees fields of published forms only',
  (SELECT count(*) FROM public.form_fields) = 1
  AND NOT EXISTS (SELECT 1 FROM public.form_fields WHERE key = 'secret'));
SELECT pg_temp.denied('anon cannot read notification recipients (column grant)',
  'SELECT notify_emails FROM public.forms LIMIT 1');
SELECT pg_temp.denied('anon cannot read submissions',
  'SELECT count(*) FROM public.form_submissions');
SELECT pg_temp.denied('anon cannot insert submissions directly',
  $q$INSERT INTO public.form_submissions (form_id, payload) VALUES ('00000000-0000-0000-0000-0000000000a1', '{}')$q$);
SELECT pg_temp.denied('anon cannot create forms',
  $q$INSERT INTO public.forms (slug, title) VALUES ('hack', 'Hack')$q$);

-- 2. member (Pat) -----------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000d004');
SELECT pg_temp.check('member sees published forms only', (SELECT count(*) FROM public.forms) = 2);
SELECT pg_temp.check('member reads only their own submission',
  (SELECT count(*) FROM public.form_submissions) = 1
  AND (SELECT submitted_by FROM public.form_submissions) = '00000000-0000-0000-0000-00000000d004');
SELECT pg_temp.denied('member cannot insert submissions directly',
  $q$INSERT INTO public.form_submissions (form_id, submitted_by, payload) VALUES ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000d004', '{}')$q$);
-- An UPDATE that fails the policy USING clause simply matches zero rows, so
-- assert on the effect rather than on an error.
UPDATE public.forms SET title = 'pwned' WHERE slug = 'vbs';
SELECT pg_temp.denied('member cannot add fields',
  $q$INSERT INTO public.form_fields (form_id, key, label, type) VALUES ('00000000-0000-0000-0000-0000000000a1', 'x', 'X', 'text')$q$);
DELETE FROM public.form_submissions WHERE id = '00000000-0000-0000-0000-0000000000b3';
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('member could not delete someone else''s submission',
  EXISTS (SELECT 1 FROM public.form_submissions WHERE id = '00000000-0000-0000-0000-0000000000b3'));
SELECT pg_temp.check('member could not edit a form',
  (SELECT title FROM public.forms WHERE slug = 'vbs') = 'VBS signup');

-- 3. other member sees nothing of Pat's ---------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000d005');
SELECT pg_temp.check('other member cannot see Pat''s submission',
  NOT EXISTS (SELECT 1 FROM public.form_submissions WHERE id = '00000000-0000-0000-0000-0000000000b1'));

-- 4. leader (staff) -----------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000d003');
SELECT pg_temp.check('leader sees every form including drafts', (SELECT count(*) FROM public.forms) = 3);
SELECT pg_temp.check('leader sees every submission', (SELECT count(*) FROM public.form_submissions) = 3);
SELECT pg_temp.check('leader reads recipients', (SELECT notify_emails[1] FROM public.forms WHERE slug = 'vbs') = 'pastor@test.local');
INSERT INTO public.form_fields (form_id, key, label, type) VALUES ('00000000-0000-0000-0000-0000000000a2', 'age', 'Age', 'number');
UPDATE public.forms SET status = 'open' WHERE slug = 'wip';
DELETE FROM public.form_submissions WHERE id = '00000000-0000-0000-0000-0000000000b2';
SELECT pg_temp.check('leader edited fields, published a form and deleted a submission',
  (SELECT status FROM public.forms WHERE slug = 'wip') = 'open'
  AND (SELECT count(*) FROM public.form_fields WHERE form_id = '00000000-0000-0000-0000-0000000000a2') = 2
  AND NOT EXISTS (SELECT 1 FROM public.form_submissions WHERE id = '00000000-0000-0000-0000-0000000000b2'));

-- 5. admin and owner -----------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000d002');
INSERT INTO public.forms (slug, title, status) VALUES ('benevolence', 'Benevolence request', 'draft');
SELECT pg_temp.check('admin created a form', EXISTS (SELECT 1 FROM public.forms WHERE slug = 'benevolence'));
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000d001');
DELETE FROM public.forms WHERE slug = 'old';
SELECT pg_temp.check('owner deleted a form', NOT EXISTS (SELECT 1 FROM public.forms WHERE slug = 'old'));

SELECT pg_temp.as_postgres();
SELECT 'All form RLS checks passed' AS result;
ROLLBACK;
