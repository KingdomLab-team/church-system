-- RLS assertions for the Groups module.
--
-- HOW TO RUN (against a LOCAL database only — it creates and rolls back
-- throwaway auth users):
--
--   npm run db:verify            # applies every migration, then runs this file
--
-- or by hand against a local Supabase:
--
--   supabase start && supabase db reset
--   psql "$(supabase status -o env | grep DB_URL | cut -d= -f2- | tr -d '"')" \
--        -v ON_ERROR_STOP=1 -f supabase/tests/rls-groups.sql
--
-- Every check raises an exception on failure, so a clean run prints only
-- NOTICEs and ends with ROLLBACK. Nothing is committed. See
-- docs/DB_VERIFICATION.md. Not wired into CI.

BEGIN;

-- ---------------------------------------------------------------------------
-- Fixtures: four people (staff, leader, member, outsider) and two groups
-- (one public, one private).
-- ---------------------------------------------------------------------------
INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-000000000000', 'staff@test.local',    'authenticated', 'authenticated', '{"first_name":"Staff","last_name":"Person"}', now(), now()),
  ('00000000-0000-0000-0000-00000000a002', '00000000-0000-0000-0000-000000000000', 'leader@test.local',   'authenticated', 'authenticated', '{"first_name":"Lee","last_name":"Leader"}',   now(), now()),
  ('00000000-0000-0000-0000-00000000a003', '00000000-0000-0000-0000-000000000000', 'member@test.local',   'authenticated', 'authenticated', '{"first_name":"Mo","last_name":"Member"}',    now(), now()),
  ('00000000-0000-0000-0000-00000000a004', '00000000-0000-0000-0000-000000000000', 'outsider@test.local', 'authenticated', 'authenticated', '{"first_name":"Oz","last_name":"Outsider"}',  now(), now());

-- handle_new_user() creates profiles; make sure they exist even if the
-- trigger is absent in this environment.
INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
FROM auth.users WHERE email LIKE '%@test.local'
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.user_roles (user_id, role)
VALUES ('00000000-0000-0000-0000-00000000a001', 'admin');

INSERT INTO public.groups (id, name, slug, is_public, is_open, created_by) VALUES
  ('00000000-0000-0000-0000-0000000000b1', 'Tuesday Night Group', 'tuesday-night', true,  true, '00000000-0000-0000-0000-00000000a001'),
  ('00000000-0000-0000-0000-0000000000b2', 'Elders (private)',    'elders',        false, false, '00000000-0000-0000-0000-00000000a001');

INSERT INTO public.group_members (group_id, person_id, role) VALUES
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000a002', 'leader'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000a003', 'member'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000a001', 'leader');

INSERT INTO public.group_meetings (id, group_id, meets_at, created_by) VALUES
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1', now(), '00000000-0000-0000-0000-00000000a002'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000b2', now(), '00000000-0000-0000-0000-00000000a001');

-- ---------------------------------------------------------------------------
-- Helpers to impersonate a role/user the way PostgREST does.
-- ---------------------------------------------------------------------------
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
  IF NOT coalesce(_ok, false) THEN
    RAISE EXCEPTION 'RLS CHECK FAILED: %', _label;
  END IF;
  RAISE NOTICE 'ok: %', _label;
END $$;

-- ---------------------------------------------------------------------------
-- 1. Anonymous: public groups only, allowed columns only, never rosters.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_anon();
SELECT pg_temp.check('anon sees only public groups',
  (SELECT count(*) FROM public.groups) = 1
  AND (SELECT bool_and(is_public) FROM public.groups));
SELECT pg_temp.check('anon sees no rosters', (SELECT count(*) FROM public.group_members) = 0);
SELECT pg_temp.check('anon sees no join requests', (SELECT count(*) FROM public.group_join_requests) = 0);
SELECT pg_temp.check('anon sees no meetings', (SELECT count(*) FROM public.group_meetings) = 0);
DO $$
BEGIN
  BEGIN
    PERFORM created_by FROM public.groups LIMIT 1;
    RAISE EXCEPTION 'RLS CHECK FAILED: anon could read groups.created_by';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'ok: anon cannot read groups.created_by (column grant)';
  END;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Member: reads the roster of their own group, nobody else's.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000a003');
SELECT pg_temp.check('member sees own group roster',
  (SELECT count(*) FROM public.group_members WHERE group_id = '00000000-0000-0000-0000-0000000000b1') = 2);
SELECT pg_temp.check('member does not see the private group',
  (SELECT count(*) FROM public.groups WHERE id = '00000000-0000-0000-0000-0000000000b2') = 0);
SELECT pg_temp.check('member does not see the private roster',
  (SELECT count(*) FROM public.group_members WHERE group_id = '00000000-0000-0000-0000-0000000000b2') = 0);
SELECT pg_temp.check('member sees own group meetings',
  (SELECT count(*) FROM public.group_meetings) = 1);
DO $$
BEGIN
  BEGIN
    INSERT INTO public.group_members (group_id, person_id, role)
    VALUES ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000a004', 'member');
    RAISE EXCEPTION 'RLS CHECK FAILED: member could add someone to the roster';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN
    RAISE NOTICE 'ok: member cannot add to the roster';
  END;
END $$;
DO $$
BEGIN
  BEGIN
    INSERT INTO public.group_attendance (meeting_id, person_id, present)
    VALUES ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000a003', true);
    RAISE EXCEPTION 'RLS CHECK FAILED: member could record attendance';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN
    RAISE NOTICE 'ok: member cannot record attendance';
  END;
END $$;

-- ---------------------------------------------------------------------------
-- 3. Outsider: sees the public group, no roster at all, may request to join.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000a004');
SELECT pg_temp.check('outsider sees the public group',
  (SELECT count(*) FROM public.groups) = 1);
SELECT pg_temp.check('outsider sees no roster rows',
  (SELECT count(*) FROM public.group_members) = 0);
INSERT INTO public.group_join_requests (group_id, person_id, message)
VALUES ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000a004', 'Can I come?');
SELECT pg_temp.check('outsider can request to join an open public group',
  (SELECT count(*) FROM public.group_join_requests WHERE person_id = '00000000-0000-0000-0000-00000000a004') = 1);
DO $$
BEGIN
  BEGIN
    INSERT INTO public.group_join_requests (group_id, person_id)
    VALUES ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000a004');
    RAISE EXCEPTION 'RLS CHECK FAILED: outsider could request to join a private group';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN
    RAISE NOTICE 'ok: outsider cannot request to join a private/closed group';
  END;
END $$;
DO $$
BEGIN
  BEGIN
    INSERT INTO public.group_join_requests (group_id, person_id)
    VALUES ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000a003');
    RAISE EXCEPTION 'RLS CHECK FAILED: outsider could file a request for someone else';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN
    RAISE NOTICE 'ok: outsider cannot file a request as someone else';
  END;
END $$;

-- ---------------------------------------------------------------------------
-- 4. Leader: manages their own group's roster, requests, meetings and
--    attendance; nothing in the private group they do not lead.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000a002');
SELECT pg_temp.check('leader sees the pending request for their group',
  (SELECT count(*) FROM public.group_join_requests WHERE group_id = '00000000-0000-0000-0000-0000000000b1') = 1);
UPDATE public.group_join_requests SET status = 'approved', decided_by = '00000000-0000-0000-0000-00000000a002', decided_at = now()
WHERE group_id = '00000000-0000-0000-0000-0000000000b1';
INSERT INTO public.group_members (group_id, person_id, role, added_by)
VALUES ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000a004', 'member', '00000000-0000-0000-0000-00000000a002');
SELECT pg_temp.check('leader added a member to their group',
  (SELECT count(*) FROM public.group_members WHERE group_id = '00000000-0000-0000-0000-0000000000b1') = 3);
INSERT INTO public.group_attendance (meeting_id, person_id, present, recorded_by)
VALUES ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000a003', true, '00000000-0000-0000-0000-00000000a002');
SELECT pg_temp.check('leader recorded attendance for their meeting',
  (SELECT count(*) FROM public.group_attendance WHERE meeting_id = '00000000-0000-0000-0000-0000000000c1') = 1);
SELECT pg_temp.check('leader cannot see the private group',
  (SELECT count(*) FROM public.groups WHERE id = '00000000-0000-0000-0000-0000000000b2') = 0);
SELECT pg_temp.check('leader cannot see the private group meetings',
  (SELECT count(*) FROM public.group_meetings WHERE group_id = '00000000-0000-0000-0000-0000000000b2') = 0);
DO $$
BEGIN
  BEGIN
    INSERT INTO public.group_members (group_id, person_id, role)
    VALUES ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000a002', 'member');
    RAISE EXCEPTION 'RLS CHECK FAILED: leader could add themselves to a group they do not lead';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN
    RAISE NOTICE 'ok: leader cannot touch another group''s roster';
  END;
END $$;
DO $$
BEGIN
  BEGIN
    INSERT INTO public.group_attendance (meeting_id, person_id, present)
    VALUES ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-00000000a001', true);
    RAISE EXCEPTION 'RLS CHECK FAILED: leader could record attendance for another group';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN
    RAISE NOTICE 'ok: leader cannot record attendance for another group';
  END;
END $$;

-- ---------------------------------------------------------------------------
-- 5. Member leaves; member's own attendance visible; nothing else.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000a003');
SELECT pg_temp.check('member sees own attendance only',
  (SELECT count(*) FROM public.group_attendance) = 1
  AND (SELECT bool_and(person_id = '00000000-0000-0000-0000-00000000a003') FROM public.group_attendance));
DELETE FROM public.group_members WHERE person_id = '00000000-0000-0000-0000-00000000a003';
SELECT pg_temp.check('member can leave (delete own row)',
  (SELECT count(*) FROM public.group_members WHERE person_id = '00000000-0000-0000-0000-00000000a003') = 0);
SELECT pg_temp.check('after leaving, the roster is hidden',
  (SELECT count(*) FROM public.group_members WHERE group_id = '00000000-0000-0000-0000-0000000000b1') = 0);

-- ---------------------------------------------------------------------------
-- 6. Staff: everything.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000a001');
SELECT pg_temp.check('staff sees every group', (SELECT count(*) FROM public.groups) = 2);
SELECT pg_temp.check('staff sees every roster row', (SELECT count(*) FROM public.group_members) = 3);
SELECT pg_temp.check('staff sees every meeting', (SELECT count(*) FROM public.group_meetings) = 2);
UPDATE public.groups SET is_open = false WHERE id = '00000000-0000-0000-0000-0000000000b1';
SELECT pg_temp.check('staff can update any group',
  (SELECT is_open FROM public.groups WHERE id = '00000000-0000-0000-0000-0000000000b1') = false);

SELECT pg_temp.as_postgres();
SELECT 'All groups RLS checks passed' AS result;

ROLLBACK;
