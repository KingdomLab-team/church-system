-- Turns a DEMO database into a public, self-resetting showcase.
--
-- Run on a demo database only, AFTER supabase/seed.demo.sql has loaded the
-- fictional church, and AFTER deleting any real accounts you do not want
-- visitors to see. It is safe to re-run: re-running takes a fresh baseline.
--
-- What it sets up (docs/DEMO.md explains the whole showcase):
--   1. Two shared logins with public passwords, used by the "Explore as..."
--      buttons the app shows when built with VITE_DEMO_MODE=true.
--   2. Guards so no visitor can lock the next one out: the demo logins cannot
--      be deleted, suspended, archived, re-passworded or stripped of a role.
--   3. A snapshot of every public table, and a pg_cron job that restores it
--      at 08:00 UTC every day, throwing away whatever visitors changed. Dates
--      move forward by whole weeks on each restore, so upcoming events stay
--      upcoming and Sunday services stay on Sundays.
--
-- It refuses to run unless app_settings carries demo.instance = 'true', the
-- marker seed.demo.sql requires too, so it cannot be pointed at a real church.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_settings WHERE key = 'demo.instance' AND value = 'true') THEN
    RAISE EXCEPTION 'showcase.sql refused: app_settings demo.instance is not true. This script wipes data nightly and must only run on a demo database.';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 1. The shared demo logins. Passwords match src/lib/demo.ts.
-- ---------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS demo_snapshot;

CREATE OR REPLACE FUNCTION demo_snapshot.demo_login_ids()
RETURNS uuid[] LANGUAGE sql STABLE AS $$
  SELECT ARRAY['de000000-0000-4000-8000-0000000000a1'::uuid, 'de000000-0000-4000-8000-0000000000a2'::uuid]
$$;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, reauthentication_token, phone_change, phone_change_token)
VALUES
  ('00000000-0000-0000-0000-000000000000', 'de000000-0000-4000-8000-0000000000a1', 'authenticated', 'authenticated',
   'demo-admin@example.org', extensions.crypt('explore-the-demo', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"first_name":"Demo","last_name":"Admin"}', now(), now(),
   '', '', '', '', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', 'de000000-0000-4000-8000-0000000000a2', 'authenticated', 'authenticated',
   'demo-member@example.org', extensions.crypt('explore-the-demo', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"first_name":"Demo","last_name":"Member"}', now(), now(),
   '', '', '', '', '', '', '', '')
ON CONFLICT (id) DO UPDATE SET encrypted_password = EXCLUDED.encrypted_password, banned_until = NULL;

INSERT INTO auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
SELECT gen_random_uuid(), u.id, u.id::text, 'email',
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), now(), now(), now()
FROM auth.users u
WHERE u.id = ANY (demo_snapshot.demo_login_ids())
  AND NOT EXISTS (SELECT 1 FROM auth.identities i WHERE i.user_id = u.id AND i.provider = 'email');

INSERT INTO public.profiles (id, email, first_name, last_name)
VALUES ('de000000-0000-4000-8000-0000000000a1', 'demo-admin@example.org', 'Demo', 'Admin'),
       ('de000000-0000-4000-8000-0000000000a2', 'demo-member@example.org', 'Demo', 'Member')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.user_roles (user_id, role)
VALUES ('de000000-0000-4000-8000-0000000000a1', 'admin'),
       ('de000000-0000-4000-8000-0000000000a1', 'member'),
       ('de000000-0000-4000-8000-0000000000a2', 'member')
ON CONFLICT DO NOTHING;

-- The member is a parent in a seeded family with children, confirmed, so the
-- member app shows family, children and check-in rather than empty screens.
DO $$
DECLARE v_household uuid;
BEGIN
  SELECT m.household_id INTO v_household
  FROM public.household_members m
  WHERE m.member_kind = 'child' AND m.source_system = 'demo'
  GROUP BY m.household_id ORDER BY count(*) DESC, m.household_id LIMIT 1;

  UPDATE public.profiles
  SET affiliation = 'member', is_suspended = false, archived_at = NULL,
      phone = '(615) 555-0142',
      home_address_line1 = '12 Maple Court', home_city = 'Franklin', home_state = 'TN', home_postal_code = '37064'
  WHERE id = ANY (demo_snapshot.demo_login_ids());

  IF v_household IS NOT NULL THEN
    -- The address trigger may have matched the member to some other household;
    -- set the seeded family explicitly (a NULL auth.uid() passes the guard).
    UPDATE public.profiles SET household_id = v_household, home_household_id = v_household
    WHERE id = 'de000000-0000-4000-8000-0000000000a2';
    UPDATE public.profiles SET household_verified_at = now(), household_verified_by = 'de000000-0000-4000-8000-0000000000a1'
    WHERE id = 'de000000-0000-4000-8000-0000000000a2';
    INSERT INTO public.household_members (household_id, profile_id, first_name, last_name, member_kind, is_primary, email)
    VALUES (v_household, 'de000000-0000-4000-8000-0000000000a2', 'Demo', 'Member', 'adult', false,
            'demo-member@example.org')
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Guards: one visitor cannot lock the next one out.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION demo_snapshot.guard_demo_auth_user()
RETURNS trigger LANGUAGE plpgsql
-- Runs as the owner: these fire for Supabase Auth's own role and for signed-in
-- users, neither of whom may read the demo_snapshot schema.
SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.id = ANY (demo_snapshot.demo_login_ids()) THEN
      RAISE EXCEPTION 'The demo accounts cannot be deleted.';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.id = ANY (demo_snapshot.demo_login_ids()) THEN
    NEW.encrypted_password := OLD.encrypted_password;
    NEW.email := OLD.email;
    NEW.banned_until := NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS demo_guard_auth_user ON auth.users;
CREATE TRIGGER demo_guard_auth_user BEFORE UPDATE OR DELETE ON auth.users
  FOR EACH ROW EXECUTE FUNCTION demo_snapshot.guard_demo_auth_user();

CREATE OR REPLACE FUNCTION demo_snapshot.guard_demo_profile()
RETURNS trigger LANGUAGE plpgsql
-- Runs as the owner: these fire for Supabase Auth's own role and for signed-in
-- users, neither of whom may read the demo_snapshot schema.
SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.id = ANY (demo_snapshot.demo_login_ids()) THEN
      RAISE EXCEPTION 'The demo accounts cannot be deleted.';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.id = ANY (demo_snapshot.demo_login_ids()) THEN
    NEW.is_suspended := false;
    NEW.archived_at := NULL;
    NEW.email := OLD.email;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS zz_demo_guard_profile ON public.profiles;
CREATE TRIGGER zz_demo_guard_profile BEFORE UPDATE OR DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION demo_snapshot.guard_demo_profile();

CREATE OR REPLACE FUNCTION demo_snapshot.guard_demo_roles()
RETURNS trigger LANGUAGE plpgsql
-- Runs as the owner: these fire for Supabase Auth's own role and for signed-in
-- users, neither of whom may read the demo_snapshot schema.
SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF current_setting('demo.resetting', true) = 'on' THEN
    RETURN COALESCE(OLD, NEW);
  END IF;
  IF OLD.user_id = ANY (demo_snapshot.demo_login_ids()) THEN
    RAISE EXCEPTION 'The demo accounts keep their roles so the next visitor can use them.';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
DROP TRIGGER IF EXISTS demo_guard_roles ON public.user_roles;
CREATE TRIGGER demo_guard_roles BEFORE UPDATE OR DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION demo_snapshot.guard_demo_roles();

-- ---------------------------------------------------------------------------
-- 3. Snapshot and nightly reset.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS demo_snapshot.meta (id int PRIMARY KEY DEFAULT 1, taken_at timestamptz NOT NULL);

CREATE OR REPLACE FUNCTION demo_snapshot.take()
RETURNS void LANGUAGE plpgsql AS $$
DECLARE t record;
BEGIN
  FOR t IN
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
  LOOP
    EXECUTE format('DROP TABLE IF EXISTS demo_snapshot.%I', 'tbl_' || t.table_name);
    EXECUTE format('CREATE TABLE demo_snapshot.%I AS TABLE public.%I', 'tbl_' || t.table_name, t.table_name);
  END LOOP;
  DROP TABLE IF EXISTS demo_snapshot.auth_user_ids;
  CREATE TABLE demo_snapshot.auth_user_ids AS SELECT id FROM auth.users;
  INSERT INTO demo_snapshot.meta (id, taken_at) VALUES (1, now())
    ON CONFLICT (id) DO UPDATE SET taken_at = EXCLUDED.taken_at;
END $$;

CREATE OR REPLACE FUNCTION demo_snapshot.restore()
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  t record;
  cols text;
  sel text;
  shift interval;
BEGIN
  -- Whole weeks since the snapshot, so weekdays (Sunday services) line up.
  SELECT make_interval(days => (floor(extract(epoch FROM (now() - taken_at)) / 604800) * 7)::int)
    INTO shift FROM demo_snapshot.meta WHERE id = 1;
  IF shift IS NULL THEN
    RAISE EXCEPTION 'No demo snapshot taken yet.';
  END IF;

  PERFORM set_config('demo.resetting', 'on', true);
  -- Skip FK checks and triggers while the tables are briefly inconsistent.
  SET LOCAL session_replication_role = replica;

  -- Accounts visitors created (invites, sign-ups) go; the snapshot's stay.
  DELETE FROM auth.users WHERE id NOT IN (SELECT id FROM demo_snapshot.auth_user_ids);

  FOR t IN
    SELECT replace(s.table_name, 'tbl_', '') AS name, s.table_name AS snap
    FROM information_schema.tables s
    JOIN information_schema.tables p
      ON p.table_schema = 'public' AND p.table_type = 'BASE TABLE'
     AND p.table_name = replace(s.table_name, 'tbl_', '')
    WHERE s.table_schema = 'demo_snapshot' AND s.table_name LIKE 'tbl\_%'
  LOOP
    -- Columns present in both, skipping generated ones. Dates shift forward.
    SELECT string_agg(format('%I', c.column_name), ', ' ORDER BY c.ordinal_position),
           string_agg(
             CASE WHEN c.data_type IN ('date', 'timestamp with time zone', 'timestamp without time zone')
                  THEN format('(%I + %L::interval)::%s', c.column_name, shift, c.data_type)
                  ELSE format('%I', c.column_name) END,
             ', ' ORDER BY c.ordinal_position)
      INTO cols, sel
    FROM information_schema.columns c
    JOIN information_schema.columns sc
      ON sc.table_schema = 'demo_snapshot' AND sc.table_name = t.snap AND sc.column_name = c.column_name
    WHERE c.table_schema = 'public' AND c.table_name = t.name AND c.is_generated = 'NEVER';

    EXECUTE format('DELETE FROM public.%I', t.name);
    IF cols IS NOT NULL THEN
      EXECUTE format('INSERT INTO public.%I (%s) OVERRIDING SYSTEM VALUE SELECT %s FROM demo_snapshot.%I',
                     t.name, cols, sel, t.snap);
    END IF;
  END LOOP;
END $$;

-- The baseline is taken now, from the data as this script leaves it.
SELECT demo_snapshot.take();

-- Nightly at 08:00 UTC (3 AM US Central). Re-running replaces the job.
DO $$
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    PERFORM cron.schedule('demo-nightly-reset', '0 8 * * *', 'SELECT demo_snapshot.restore()');
  END IF;
END $$;

-- Nobody but the database owner touches the snapshot.
REVOKE ALL ON SCHEMA demo_snapshot FROM PUBLIC, anon, authenticated;
