-- Worship service planning: RLS for all five roles.
--
-- The two assertions that matter most, called out in the build prompt:
--   * a scheduled person cannot read attachments for a plan they are NOT on;
--   * a team leader manages their own team's assignments and nobody else's.
-- Everything else here exists so a future change cannot quietly widen either.
--
-- RLS-blocked UPDATE/DELETE affect 0 rows silently rather than raising, so
-- those are asserted by effect, not by expecting an error.
BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-000000000e01', '00000000-0000-0000-0000-000000000000', 'sadmin@test.local',  'authenticated', 'authenticated', '{"first_name":"Sam","last_name":"Admin"}',  now(), now()),
  ('00000000-0000-0000-0000-000000000e02', '00000000-0000-0000-0000-000000000000', 'wlead@test.local',   'authenticated', 'authenticated', '{"first_name":"Wendy","last_name":"Worship"}', now(), now()),
  ('00000000-0000-0000-0000-000000000e03', '00000000-0000-0000-0000-000000000000', 'tlead@test.local',   'authenticated', 'authenticated', '{"first_name":"Tom","last_name":"Tech"}',   now(), now()),
  ('00000000-0000-0000-0000-000000000e04', '00000000-0000-0000-0000-000000000000', 'drums@test.local',   'authenticated', 'authenticated', '{"first_name":"Dana","last_name":"Drums"}', now(), now()),
  ('00000000-0000-0000-0000-000000000e05', '00000000-0000-0000-0000-000000000000', 'pew@test.local',     'authenticated', 'authenticated', '{"first_name":"Pat","last_name":"Pew"}',    now(), now());
INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
FROM auth.users WHERE email IN
  ('sadmin@test.local','wlead@test.local','tlead@test.local','drums@test.local','pew@test.local')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role)
VALUES ('00000000-0000-0000-0000-000000000e01', 'admin');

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

-- ---------------------------------------------------------------------------
-- Fixture: two teams, two plans, two songs. Dana plays drums on plan A only.
-- ---------------------------------------------------------------------------
INSERT INTO public.service_teams (id, name) VALUES
  ('00000000-0000-0000-0000-000000000b01', 'Worship'),
  ('00000000-0000-0000-0000-000000000b02', 'Tech');
INSERT INTO public.service_positions (id, team_id, name) VALUES
  ('00000000-0000-0000-0000-000000000d01', '00000000-0000-0000-0000-000000000b01', 'Drums'),
  ('00000000-0000-0000-0000-000000000d02', '00000000-0000-0000-0000-000000000b01', 'Worship Leader'),
  ('00000000-0000-0000-0000-000000000d03', '00000000-0000-0000-0000-000000000b02', 'Sound');
INSERT INTO public.service_team_members (team_id, person_id, role) VALUES
  ('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000e02', 'leader'),
  ('00000000-0000-0000-0000-000000000b02', '00000000-0000-0000-0000-000000000e03', 'leader'),
  ('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000e04', 'member');

INSERT INTO public.songs (id, title, ccli_number) VALUES
  ('00000000-0000-0000-0000-000000000f01', 'On Plan A', '111111'),
  ('00000000-0000-0000-0000-000000000f02', 'On Plan B Only', '222222');
INSERT INTO public.song_arrangements (id, song_id, name) VALUES
  ('00000000-0000-0000-0000-000000000a01', '00000000-0000-0000-0000-000000000f01', 'Default'),
  ('00000000-0000-0000-0000-000000000a02', '00000000-0000-0000-0000-000000000f02', 'Default');
INSERT INTO public.song_attachments (id, song_id, kind, title, storage_path) VALUES
  ('00000000-0000-0000-0000-000000000c01', '00000000-0000-0000-0000-000000000f01', 'chord_chart', 'Chart A', 'songs/a.pdf'),
  ('00000000-0000-0000-0000-000000000c02', '00000000-0000-0000-0000-000000000f02', 'chord_chart', 'Chart B', 'songs/b.pdf');

INSERT INTO public.service_plans (id, title, service_date) VALUES
  ('00000000-0000-0000-0000-000000000e11', 'Sunday A', current_date + 7),
  ('00000000-0000-0000-0000-000000000e12', 'Sunday B', current_date + 14);
INSERT INTO public.service_plan_items (plan_id, sort_order, item_type, title, arrangement_id, private_notes) VALUES
  ('00000000-0000-0000-0000-000000000e11', 0, 'song', 'On Plan A', '00000000-0000-0000-0000-000000000a01', 'count it in'),
  ('00000000-0000-0000-0000-000000000e12', 0, 'song', 'On Plan B Only', '00000000-0000-0000-0000-000000000a02', 'secret');
INSERT INTO public.service_assignments (id, plan_id, position_id, person_id) VALUES
  ('00000000-0000-0000-0000-000000000a11', '00000000-0000-0000-0000-000000000e11', '00000000-0000-0000-0000-000000000d01', '00000000-0000-0000-0000-000000000e04'),
  ('00000000-0000-0000-0000-000000000a12', '00000000-0000-0000-0000-000000000e11', '00000000-0000-0000-0000-000000000d03', '00000000-0000-0000-0000-000000000e03');

-- ---------------------------------------------------------------------------
-- anon: nothing, anywhere.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_anon();
SELECT pg_temp.denied('anon cannot read songs',             'SELECT * FROM public.songs');
SELECT pg_temp.denied('anon cannot read song attachments',  'SELECT * FROM public.song_attachments');
SELECT pg_temp.denied('anon cannot read service plans',     'SELECT * FROM public.service_plans');
SELECT pg_temp.denied('anon cannot read plan items',        'SELECT * FROM public.service_plan_items');
SELECT pg_temp.denied('anon cannot read assignments',       'SELECT * FROM public.service_assignments');
SELECT pg_temp.denied('anon cannot read blockout dates',    'SELECT * FROM public.blockout_dates');
SELECT pg_temp.denied('anon cannot read teams',             'SELECT * FROM public.service_teams');
SELECT pg_temp.denied('anon cannot insert a song',
  'INSERT INTO public.songs (title) VALUES (''anon song'')');

-- ---------------------------------------------------------------------------
-- member (Pat, on no team and scheduled nowhere): nothing.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-000000000e05');
SELECT pg_temp.check('a plain member sees no songs',
  (SELECT count(*) FROM public.songs) = 0);
SELECT pg_temp.check('a plain member sees no attachments',
  (SELECT count(*) FROM public.song_attachments) = 0);
SELECT pg_temp.check('a plain member sees no plans',
  (SELECT count(*) FROM public.service_plans) = 0);
SELECT pg_temp.check('a plain member sees no assignments',
  (SELECT count(*) FROM public.service_assignments) = 0);
SELECT pg_temp.denied('a plain member cannot add a song',
  'INSERT INTO public.songs (title) VALUES (''member song'')');
-- …but they can still block out their own dates, which is how a new volunteer starts.
INSERT INTO public.blockout_dates (person_id, starts_on, ends_on, reason)
VALUES ('00000000-0000-0000-0000-000000000e05', current_date + 3, current_date + 5, 'away');
SELECT pg_temp.check('a member manages their own blockout dates',
  (SELECT count(*) FROM public.blockout_dates) = 1);
SELECT pg_temp.denied('a member cannot block out somebody else',
  'INSERT INTO public.blockout_dates (person_id, starts_on, ends_on)
     VALUES (''00000000-0000-0000-0000-000000000e04'', current_date, current_date)');

-- ---------------------------------------------------------------------------
-- scheduled person (Dana, drums on plan A only): their plan and no other.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-000000000e04');
SELECT pg_temp.check('a scheduled person sees the plan they are on',
  (SELECT count(*) FROM public.service_plans WHERE id = '00000000-0000-0000-0000-000000000e11') = 1);
SELECT pg_temp.check('a scheduled person does NOT see a plan they are not on',
  (SELECT count(*) FROM public.service_plans WHERE id = '00000000-0000-0000-0000-000000000e12') = 0);
SELECT pg_temp.check('a scheduled person sees the order of service for their own plan',
  (SELECT count(*) FROM public.service_plan_items WHERE plan_id = '00000000-0000-0000-0000-000000000e11') = 1);
SELECT pg_temp.check('a scheduled person sees no items for another plan',
  (SELECT count(*) FROM public.service_plan_items WHERE plan_id = '00000000-0000-0000-0000-000000000e12') = 0);

-- THE attachment assertion: licensed files for a plan they are not on.
SELECT pg_temp.check('a scheduled person reads the chart for a song on their plan',
  (SELECT count(*) FROM public.song_attachments WHERE id = '00000000-0000-0000-0000-000000000c01') = 1);
SELECT pg_temp.check('a scheduled person CANNOT read the chart for a plan they are not on',
  (SELECT count(*) FROM public.song_attachments WHERE id = '00000000-0000-0000-0000-000000000c02') = 0);

SELECT pg_temp.check('a scheduled person sees their own assignment',
  (SELECT count(*) FROM public.service_assignments WHERE person_id = '00000000-0000-0000-0000-000000000e04') = 1);
SELECT pg_temp.check('a team member does not see somebody else''s assignment',
  (SELECT count(*) FROM public.service_assignments WHERE person_id = '00000000-0000-0000-0000-000000000e03') = 0);

-- Accept / decline is the point of the feature, so it must work…
UPDATE public.service_assignments SET status = 'accepted'
  WHERE id = '00000000-0000-0000-0000-000000000a11';
SELECT pg_temp.check('a scheduled person can accept their own assignment',
  (SELECT status FROM public.service_assignments WHERE id = '00000000-0000-0000-0000-000000000a11') = 'accepted');
SELECT pg_temp.check('accepting stamps responded_at without the app having to',
  (SELECT responded_at IS NOT NULL FROM public.service_assignments WHERE id = '00000000-0000-0000-0000-000000000a11'));
-- …and must not become a way to schedule yourself somewhere else.
SELECT pg_temp.denied('a scheduled person cannot reassign their row to someone else',
  'UPDATE public.service_assignments SET person_id = ''00000000-0000-0000-0000-000000000e05''
     WHERE id = ''00000000-0000-0000-0000-000000000a11''');
SELECT pg_temp.denied('a scheduled person cannot schedule themselves',
  'INSERT INTO public.service_assignments (plan_id, position_id, person_id)
     VALUES (''00000000-0000-0000-0000-000000000e12'',
             ''00000000-0000-0000-0000-000000000d01'',
             ''00000000-0000-0000-0000-000000000e04'')');
-- RLS-blocked UPDATE affects 0 rows rather than raising, so assert the effect.
UPDATE public.service_plan_items SET title = 'hijacked'
  WHERE plan_id = '00000000-0000-0000-0000-000000000e11';
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('a team member cannot edit the order of service',
  (SELECT count(*) FROM public.service_plan_items WHERE title = 'hijacked') = 0);
SELECT pg_temp.as_user('00000000-0000-0000-0000-000000000e04');

-- ---------------------------------------------------------------------------
-- team leader (Tom leads Tech): their own team only, and no member data.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-000000000e03');
SELECT pg_temp.check('a team leader reads every plan',
  (SELECT count(*) FROM public.service_plans) = 2);
SELECT pg_temp.check('a team leader reads the song library',
  (SELECT count(*) FROM public.songs) = 2);

-- Tech leader schedules Sound (his team): allowed.
INSERT INTO public.service_assignments (plan_id, position_id, person_id)
VALUES ('00000000-0000-0000-0000-000000000e12',
        '00000000-0000-0000-0000-000000000d03',
        '00000000-0000-0000-0000-000000000e05');
SELECT pg_temp.check('a team leader schedules a position on their own team',
  (SELECT count(*) FROM public.service_assignments
     WHERE position_id = '00000000-0000-0000-0000-000000000d03') = 2);

-- Tech leader schedules Drums (the Worship team): refused.
SELECT pg_temp.denied('a team leader cannot schedule another team''s position',
  'INSERT INTO public.service_assignments (plan_id, position_id, person_id)
     VALUES (''00000000-0000-0000-0000-000000000e12'',
             ''00000000-0000-0000-0000-000000000d01'',
             ''00000000-0000-0000-0000-000000000e05'')');
-- …and cannot remove one either. RLS makes this affect 0 rows, so assert the effect.
DELETE FROM public.service_assignments WHERE id = '00000000-0000-0000-0000-000000000a11';
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('a team leader cannot delete another team''s assignment',
  (SELECT count(*) FROM public.service_assignments WHERE id = '00000000-0000-0000-0000-000000000a11') = 1);
SELECT pg_temp.as_user('00000000-0000-0000-0000-000000000e03');

SELECT pg_temp.denied('a team leader cannot add a position to another team',
  'INSERT INTO public.service_positions (team_id, name)
     VALUES (''00000000-0000-0000-0000-000000000b01'', ''Bass'')');
-- A team leader is not staff: giving and member data stay out of reach.
SELECT pg_temp.check('a team leader sees no donations',
  (SELECT count(*) FROM public.donations) = 0);
SELECT pg_temp.check('a team leader reads blockout dates, to see scheduling conflicts',
  (SELECT count(*) FROM public.blockout_dates) = 1);
SELECT pg_temp.denied('a team leader cannot change somebody else''s blockout date',
  'INSERT INTO public.blockout_dates (person_id, starts_on, ends_on)
     VALUES (''00000000-0000-0000-0000-000000000e05'', current_date, current_date)');

-- ---------------------------------------------------------------------------
-- staff / admin: everything.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-000000000e01');
SELECT pg_temp.check('staff read every plan',        (SELECT count(*) FROM public.service_plans) = 2);
SELECT pg_temp.check('staff read every attachment',  (SELECT count(*) FROM public.song_attachments) = 2);
SELECT pg_temp.check('staff read every assignment',  (SELECT count(*) FROM public.service_assignments) = 3);
SELECT pg_temp.check('staff read every blockout',    (SELECT count(*) FROM public.blockout_dates) = 1);
INSERT INTO public.service_assignments (plan_id, position_id, person_id)
VALUES ('00000000-0000-0000-0000-000000000e12',
        '00000000-0000-0000-0000-000000000d01',
        '00000000-0000-0000-0000-000000000e04');
SELECT pg_temp.check('staff schedule any position on any team',
  (SELECT count(*) FROM public.service_assignments) = 4);
UPDATE public.service_plan_items SET title = 'Renamed' WHERE plan_id = '00000000-0000-0000-0000-000000000e11';
SELECT pg_temp.check('staff edit the order of service',
  (SELECT count(*) FROM public.service_plan_items WHERE title = 'Renamed') = 1);

-- ---------------------------------------------------------------------------
-- owner (super admin) — holds the admin role too, so everything.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_postgres();
INSERT INTO public.user_roles (user_id, role)
VALUES ('00000000-0000-0000-0000-000000000e01', 'superadmin');
SELECT pg_temp.as_user('00000000-0000-0000-0000-000000000e01');
SELECT pg_temp.check('an owner reads the whole song library',
  (SELECT count(*) FROM public.songs) = 2);
SELECT pg_temp.check('an owner reads every plan',
  (SELECT count(*) FROM public.service_plans) = 2);

-- ---------------------------------------------------------------------------
-- The private bucket must stay private, whatever else changes.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('song-files is a private bucket',
  (SELECT NOT public FROM storage.buckets WHERE id = 'song-files'));
SELECT pg_temp.check('no policy grants a browser SELECT on song files',
  NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND cmd IN ('SELECT','ALL')
      AND qual LIKE '%song-files%'
  ));

ROLLBACK;
