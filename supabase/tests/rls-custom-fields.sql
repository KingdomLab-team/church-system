-- RLS assertions for custom fields (see rls-groups.sql for how to run).
-- Roles covered: anon, member (own record), other member, leader (staff),
-- admin, owner (superadmin + admin).
BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-000000000000', 'owner@test.local',  'authenticated', 'authenticated', '{"first_name":"Ov","last_name":"Owner"}',  now(), now()),
  ('00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-000000000000', 'admin@test.local',  'authenticated', 'authenticated', '{"first_name":"Ad","last_name":"Admin"}',  now(), now()),
  ('00000000-0000-0000-0000-00000000c003', '00000000-0000-0000-0000-000000000000', 'leader@test.local', 'authenticated', 'authenticated', '{"first_name":"Lee","last_name":"Leader"}', now(), now()),
  ('00000000-0000-0000-0000-00000000c004', '00000000-0000-0000-0000-000000000000', 'pat@test.local',    'authenticated', 'authenticated', '{"first_name":"Pat","last_name":"Member"}', now(), now()),
  ('00000000-0000-0000-0000-00000000c005', '00000000-0000-0000-0000-000000000000', 'other@test.local',  'authenticated', 'authenticated', '{"first_name":"Ot","last_name":"Other"}',  now(), now());

INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
FROM auth.users WHERE email LIKE '%@test.local'
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-00000000c001', 'superadmin'),
  ('00000000-0000-0000-0000-00000000c001', 'admin'),
  ('00000000-0000-0000-0000-00000000c002', 'admin'),
  ('00000000-0000-0000-0000-00000000c003', 'leader');

-- Every new auth user gets a CRM contact from handle_new_user(), and
-- contacts_dedupe_before_insert() merges inserts by email, so fixed contact
-- ids cannot be inserted here. Look them up by email instead.
CREATE OR REPLACE FUNCTION pg_temp.cid(_email text) RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT id FROM public.contacts WHERE lower(email) = lower(_email) LIMIT 1
$$;
CREATE TEMP TABLE fx AS SELECT
  pg_temp.cid('pat@test.local')   AS pat_contact,
  pg_temp.cid('other@test.local') AS other_contact;
GRANT SELECT ON fx TO anon, authenticated;
INSERT INTO public.households (id, name) VALUES
  ('00000000-0000-0000-0000-0000000000e1', 'Member household'),
  ('00000000-0000-0000-0000-0000000000e2', 'Other household');
UPDATE public.profiles SET household_id = '00000000-0000-0000-0000-0000000000e1' WHERE id = '00000000-0000-0000-0000-00000000c004';
UPDATE public.profiles SET household_id = '00000000-0000-0000-0000-0000000000e2' WHERE id = '00000000-0000-0000-0000-00000000c005';

INSERT INTO public.custom_field_definitions (id, entity, key, label, type, visibility, options) VALUES
  ('00000000-0000-0000-0000-0000000000f1', 'contact',   'background_check', 'Background check date', 'date',          'staff',           '[]'),
  ('00000000-0000-0000-0000-0000000000f2', 'contact',   'shirt_size',       'T-shirt size',          'single_select', 'member_editable', '["S","M","L"]'),
  ('00000000-0000-0000-0000-0000000000f3', 'contact',   'membership_class', 'Membership class',      'date',          'member_visible',  '[]'),
  ('00000000-0000-0000-0000-0000000000f4', 'household', 'pew_preference',   'Pew preference',        'text',          'member_editable', '[]'),
  ('00000000-0000-0000-0000-0000000000f5', 'household', 'pastoral_note',    'Pastoral note',         'long_text',     'staff',           '[]');

INSERT INTO public.custom_field_values (definition_id, entity_id, value) VALUES
  ('00000000-0000-0000-0000-0000000000f1', (SELECT pat_contact FROM fx), '"2024-01-01"'),
  ('00000000-0000-0000-0000-0000000000f2', (SELECT pat_contact FROM fx), '"M"'),
  ('00000000-0000-0000-0000-0000000000f3', (SELECT pat_contact FROM fx), '"2023-05-01"'),
  ('00000000-0000-0000-0000-0000000000f2', (SELECT other_contact FROM fx), '"L"'),
  ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-0000000000e1', '"Left side"'),
  ('00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-0000000000e1', '"Going through a hard season"'),
  ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-0000000000e2', '"Balcony"');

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

-- 1. anon --------------------------------------------------------------
SELECT pg_temp.as_anon();
SELECT pg_temp.denied('anon cannot read definitions', 'SELECT count(*) FROM public.custom_field_definitions');
SELECT pg_temp.denied('anon cannot read values', 'SELECT count(*) FROM public.custom_field_values');

-- 2. member (Pat): own record only, visibility honoured ------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000c004');
SELECT pg_temp.check('member sees only member-visible definitions',
  (SELECT count(*) FROM public.custom_field_definitions) = 3
  AND NOT EXISTS (SELECT 1 FROM public.custom_field_definitions WHERE visibility = 'staff'));
SELECT pg_temp.check('member sees own visible values only (not background check, not pastoral note)',
  (SELECT count(*) FROM public.custom_field_values) = 3
  AND NOT EXISTS (SELECT 1 FROM public.custom_field_values WHERE definition_id IN ('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000f5')));
SELECT pg_temp.check('member does not see the other contact''s or household''s values',
  NOT EXISTS (SELECT 1 FROM public.custom_field_values WHERE entity_id IN ((SELECT other_contact FROM fx),'00000000-0000-0000-0000-0000000000e2')));
UPDATE public.custom_field_values SET value = '"S"'
  WHERE definition_id = '00000000-0000-0000-0000-0000000000f2' AND entity_id = (SELECT pat_contact FROM fx);
SELECT pg_temp.check('member updated own editable value',
  (SELECT value FROM public.custom_field_values WHERE definition_id = '00000000-0000-0000-0000-0000000000f2' AND entity_id = (SELECT pat_contact FROM fx)) = '"S"');
UPDATE public.custom_field_values SET value = '"2030-01-01"'
  WHERE definition_id = '00000000-0000-0000-0000-0000000000f3' AND entity_id = (SELECT pat_contact FROM fx);
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('member could not update a member-visible (read-only) value',
  (SELECT value FROM public.custom_field_values WHERE definition_id = '00000000-0000-0000-0000-0000000000f3' AND entity_id = (SELECT pat_contact FROM fx)) = '"2023-05-01"');
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000c004');
SELECT pg_temp.denied('member cannot write a staff-only value on own record',
  $q$INSERT INTO public.custom_field_values (definition_id, entity_id, value) VALUES ('00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-0000000000e1', '"x"')$q$);
SELECT pg_temp.denied('member cannot write an editable value on someone else''s record',
  $q$INSERT INTO public.custom_field_values (definition_id, entity_id, value) VALUES ('00000000-0000-0000-0000-0000000000f2', (SELECT other_contact FROM fx), '"S"')$q$);
SELECT pg_temp.denied('member cannot create definitions',
  $q$INSERT INTO public.custom_field_definitions (entity, key, label, type) VALUES ('contact', 'hack', 'Hack', 'text')$q$);
INSERT INTO public.custom_field_values (definition_id, entity_id, value)
  VALUES ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-0000000000e1', '"Front row"')
  ON CONFLICT (definition_id, entity_id) DO UPDATE SET value = EXCLUDED.value;
SELECT pg_temp.check('member upserted own household editable value',
  (SELECT value FROM public.custom_field_values WHERE definition_id = '00000000-0000-0000-0000-0000000000f4' AND entity_id = '00000000-0000-0000-0000-0000000000e1') = '"Front row"');

-- 3. other member: nothing of Pat's --------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000c005');
SELECT pg_temp.check('other member sees none of Pat''s values',
  NOT EXISTS (SELECT 1 FROM public.custom_field_values WHERE entity_id IN ((SELECT pat_contact FROM fx),'00000000-0000-0000-0000-0000000000e1')));

-- 4. leader (staff): reads and writes every value, cannot manage definitions
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000c003');
SELECT pg_temp.check('leader sees every definition', (SELECT count(*) FROM public.custom_field_definitions) = 5);
SELECT pg_temp.check('leader sees every value', (SELECT count(*) FROM public.custom_field_values) = 7);
INSERT INTO public.custom_field_values (definition_id, entity_id, value)
  VALUES ('00000000-0000-0000-0000-0000000000f1', (SELECT other_contact FROM fx), '"2024-06-01"');
SELECT pg_temp.check('leader wrote a staff-only value', (SELECT count(*) FROM public.custom_field_values) = 8);
SELECT pg_temp.denied('leader cannot create definitions',
  $q$INSERT INTO public.custom_field_definitions (entity, key, label, type) VALUES ('contact', 'leaderfield', 'X', 'text')$q$);

-- 5. admin: manages definitions ------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000c002');
INSERT INTO public.custom_field_definitions (entity, key, label, type) VALUES ('contact', 'allergies', 'Allergies', 'text');
UPDATE public.custom_field_definitions SET archived_at = now() WHERE key = 'membership_class';
SELECT pg_temp.check('admin created and archived definitions',
  (SELECT count(*) FROM public.custom_field_definitions) = 6
  AND (SELECT archived_at IS NOT NULL FROM public.custom_field_definitions WHERE key = 'membership_class'));

-- archived definitions disappear for members
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000c004');
SELECT pg_temp.check('member no longer sees the archived definition or its value',
  NOT EXISTS (SELECT 1 FROM public.custom_field_definitions WHERE key = 'membership_class')
  AND NOT EXISTS (SELECT 1 FROM public.custom_field_values WHERE definition_id = '00000000-0000-0000-0000-0000000000f3'));

-- 6. owner: same as admin, plus deletion -----------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000c001');
DELETE FROM public.custom_field_definitions WHERE key = 'allergies';
SELECT pg_temp.check('owner deleted an empty definition', NOT EXISTS (SELECT 1 FROM public.custom_field_definitions WHERE key = 'allergies'));

-- 7. cleanup trigger ----------------------------------------------------
SELECT pg_temp.as_postgres();
DELETE FROM public.contacts WHERE id = (SELECT other_contact FROM fx);
SELECT pg_temp.check('deleting a contact removes its custom values',
  NOT EXISTS (SELECT 1 FROM public.custom_field_values WHERE entity_id = (SELECT other_contact FROM fx)));

SELECT 'All custom-field RLS checks passed' AS result;
ROLLBACK;
