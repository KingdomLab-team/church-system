-- SEC-03. profiles.stripe_customer_id is the church's answer to "whose giving
-- account is this?". The billing portal opens with the church's secret key on
-- the strength of that one column, so whoever can write it can read another
-- donor's giving history and cancel their recurring gift.
--
-- It shipped as a plain column documented as "written only by the server", with
-- nothing enforcing that. These checks are the enforcement.
--
-- Note the shape of every assertion: the guard trigger silently restores the old
-- value rather than raising, matching the other privileged columns, so a blocked
-- write succeeds as a statement and changes nothing. Assert the stored value,
-- never an error.
BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-00000000fc01', '00000000-0000-0000-0000-000000000000', 'fcmem@test.local',   'authenticated', 'authenticated', '{"first_name":"Mel","last_name":"Member"}', now(), now()),
  ('00000000-0000-0000-0000-00000000fc02', '00000000-0000-0000-0000-000000000000', 'fcgiver@test.local', 'authenticated', 'authenticated', '{"first_name":"Dee","last_name":"Donor"}',  now(), now()),
  ('00000000-0000-0000-0000-00000000fc03', '00000000-0000-0000-0000-000000000000', 'fcadmin@test.local', 'authenticated', 'authenticated', '{"first_name":"Ada","last_name":"Admin"}',  now(), now());
INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
FROM auth.users WHERE email LIKE 'fc%@test.local' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role)
VALUES ('00000000-0000-0000-0000-00000000fc03', 'admin');

CREATE OR REPLACE FUNCTION pg_temp.as_user(_uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', _uid, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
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

-- A real giver, mapped to their Stripe customer by the server.
SELECT pg_temp.as_postgres();
UPDATE public.profiles SET stripe_customer_id = 'cus_realgiver'
  WHERE id = '00000000-0000-0000-0000-00000000fc02';

-- ---------------------------------------------------------------------------
-- The attack from the audit: claim somebody else's giving account.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000fc01');

UPDATE public.profiles SET stripe_customer_id = 'cus_realgiver'
  WHERE id = '00000000-0000-0000-0000-00000000fc01';
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('a member cannot claim another giver''s Stripe customer',
  (SELECT stripe_customer_id FROM public.profiles
    WHERE id = '00000000-0000-0000-0000-00000000fc01') IS DISTINCT FROM 'cus_realgiver');

-- Clearing it is just as good an attack: the portal handler falls back to an
-- email lookup when the column is empty, so wiping it is how you reach the
-- fallback path.
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000fc02');
UPDATE public.profiles SET stripe_customer_id = NULL
  WHERE id = '00000000-0000-0000-0000-00000000fc02';
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('a giver cannot clear their own Stripe customer to reach the lookup fallback',
  (SELECT stripe_customer_id FROM public.profiles
    WHERE id = '00000000-0000-0000-0000-00000000fc02') = 'cus_realgiver');

-- ---------------------------------------------------------------------------
-- Staff are not an exception here. A profile form is no place to repoint
-- somebody at a different billing account.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000fc03');
UPDATE public.profiles SET stripe_customer_id = 'cus_staffpicked'
  WHERE id = '00000000-0000-0000-0000-00000000fc02';
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('an admin cannot repoint a giver at a different Stripe customer either',
  (SELECT stripe_customer_id FROM public.profiles
    WHERE id = '00000000-0000-0000-0000-00000000fc02') = 'cus_realgiver');

-- ---------------------------------------------------------------------------
-- The member's own profile still works. A guard that breaks profile editing is
-- not a fix.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000fc01');
UPDATE public.profiles SET first_name = 'Melanie', phone = '555-0101'
  WHERE id = '00000000-0000-0000-0000-00000000fc01';
SELECT pg_temp.check('a member can still edit their own name and phone',
  (SELECT first_name FROM public.profiles
    WHERE id = '00000000-0000-0000-0000-00000000fc01') = 'Melanie');

-- ---------------------------------------------------------------------------
-- The server still owns the mapping.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_postgres();
UPDATE public.profiles SET stripe_customer_id = 'cus_newmember'
  WHERE id = '00000000-0000-0000-0000-00000000fc01';
SELECT pg_temp.check('the service role can still record a new giver''s Stripe customer',
  (SELECT stripe_customer_id FROM public.profiles
    WHERE id = '00000000-0000-0000-0000-00000000fc01') = 'cus_newmember');

ROLLBACK;
