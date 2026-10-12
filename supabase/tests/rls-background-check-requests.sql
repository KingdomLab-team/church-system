-- Background-check REQUESTS: the ordering workflow.
--
-- The promise this file exists to prove, in the prompt's own words: requesting
-- a check must never loosen the sign-up block. Everything else here is the
-- ordinary staff-read / admin-write boundary the existing tracking already had,
-- asserted again because screening data is the most sensitive thing in this
-- database and a companion table is exactly where a boundary quietly slips.
BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-00000000ba01', '00000000-0000-0000-0000-000000000000', 'bradmin@test.local', 'authenticated', 'authenticated', '{"first_name":"Ada","last_name":"Admin"}',  now(), now()),
  ('00000000-0000-0000-0000-00000000ba02', '00000000-0000-0000-0000-000000000000', 'brlead@test.local',  'authenticated', 'authenticated', '{"first_name":"Lee","last_name":"Leader"}', now(), now()),
  ('00000000-0000-0000-0000-00000000ba03', '00000000-0000-0000-0000-000000000000', 'brmem@test.local',   'authenticated', 'authenticated', '{"first_name":"Mel","last_name":"Member"}', now(), now());
INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
FROM auth.users WHERE email LIKE 'br%@test.local' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-00000000ba01', 'admin'),
  ('00000000-0000-0000-0000-00000000ba02', 'leader');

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

-- Fixtures: a person who wants to help in the nursery, and a slot that requires
-- a cleared check.
SELECT pg_temp.as_postgres();
INSERT INTO public.contacts (id, first_name, last_name, email)
VALUES ('00000000-0000-0000-0000-00000000bb01', 'Pat', 'Volunteer', 'pat@test.local');
INSERT INTO public.volunteer_opportunities (id, title, starts_at, requires_background_check, is_active)
VALUES ('00000000-0000-0000-0000-00000000bc01', 'Nursery helper', now() + interval '7 days', true, true);

-- ===========================================================================
-- PART ONE: THE RULE. Requesting a check grants nothing.
-- ===========================================================================
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ba01');
INSERT INTO public.background_check_requests (id, contact_id, provider, consent_token)
VALUES ('00000000-0000-0000-0000-00000000bd01', '00000000-0000-0000-0000-00000000bb01',
        'Some screening service', 'tok_0123456789abcdef0123');

SELECT pg_temp.check('an admin can open a request',
  (SELECT status FROM public.background_check_requests
    WHERE id = '00000000-0000-0000-0000-00000000bd01') = 'requested');

SELECT pg_temp.check('opening a request writes NOTHING to the clearance record',
  (SELECT count(*) FROM public.background_checks
    WHERE contact_id = '00000000-0000-0000-0000-00000000bb01') = 0);

-- The status helper is revoked from `authenticated` (that lock predates this
-- migration and is left alone), so ask it as postgres.
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('…so the person is still not cleared',
  public.background_check_status_for(NULL, 'pat@test.local') = 'none');

SELECT pg_temp.denied('AND THE SIGN-UP BLOCK STILL HOLDS while a check is pending',
  'INSERT INTO public.volunteer_signups (opportunity_id, name, email)
     VALUES (''00000000-0000-0000-0000-00000000bc01'', ''Pat Volunteer'', ''pat@test.local'')');

-- Walking the request all the way to "submitted" must not help either.
UPDATE public.background_check_requests
   SET status = 'submitted', submitted_at = now()
 WHERE id = '00000000-0000-0000-0000-00000000bd01';
SELECT pg_temp.denied('a request sitting with the provider does not clear anybody',
  'INSERT INTO public.volunteer_signups (opportunity_id, name, email)
     VALUES (''00000000-0000-0000-0000-00000000bc01'', ''Pat Volunteer'', ''pat@test.local'')');

-- Only a recorded RESULT changes anything.
INSERT INTO public.background_checks (contact_id, status, checked_on, expires_on)
VALUES ('00000000-0000-0000-0000-00000000bb01', 'cleared', current_date, current_date + 365);
UPDATE public.background_check_requests
   SET status = 'completed', result = 'cleared', completed_on = current_date
 WHERE id = '00000000-0000-0000-0000-00000000bd01';
INSERT INTO public.volunteer_signups (opportunity_id, name, email)
VALUES ('00000000-0000-0000-0000-00000000bc01', 'Pat Volunteer', 'pat@test.local');
SELECT pg_temp.check('a recorded cleared result is what actually lets them sign up',
  (SELECT count(*) FROM public.volunteer_signups
    WHERE opportunity_id = '00000000-0000-0000-0000-00000000bc01') = 1);

-- ===========================================================================
-- PART TWO: a completed request has to say what the answer was.
-- ===========================================================================
SELECT pg_temp.as_postgres();
INSERT INTO public.contacts (id, first_name, email)
VALUES ('00000000-0000-0000-0000-00000000bb02', 'Sam', 'sam@test.local');
SELECT pg_temp.denied('a request cannot be "completed" with no result',
  'INSERT INTO public.background_check_requests (contact_id, status)
     VALUES (''00000000-0000-0000-0000-00000000bb02'', ''completed'')');
SELECT pg_temp.denied('a result outside cleared / not cleared is refused',
  'INSERT INTO public.background_check_requests (contact_id, result)
     VALUES (''00000000-0000-0000-0000-00000000bb02'', ''probably fine'')');
SELECT pg_temp.denied('a renewal date before the check date is refused',
  'INSERT INTO public.background_check_requests (contact_id, completed_on, expires_on)
     VALUES (''00000000-0000-0000-0000-00000000bb02'', ''2026-06-01'', ''2026-01-01'')');

-- ===========================================================================
-- PART THREE: who may see and touch any of this.
-- ===========================================================================
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ba02');  -- leader
SELECT pg_temp.check('a leader can read requests',
  (SELECT count(*) FROM public.background_check_requests) >= 1);
SELECT pg_temp.check('a leader can read the paper trail',
  (SELECT count(*) FROM public.background_check_request_events) >= 1);
SELECT pg_temp.denied('a leader cannot open a request',
  'INSERT INTO public.background_check_requests (contact_id)
     VALUES (''00000000-0000-0000-0000-00000000bb02'')');

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ba03');  -- member
SELECT pg_temp.check('a member sees no requests at all',
  (SELECT count(*) FROM public.background_check_requests) = 0);
SELECT pg_temp.check('a member sees no paper trail',
  (SELECT count(*) FROM public.background_check_request_events) = 0);
SELECT pg_temp.denied('a member cannot open a request for themselves',
  'INSERT INTO public.background_check_requests (contact_id)
     VALUES (''00000000-0000-0000-0000-00000000bb02'')');

-- An RLS-blocked UPDATE affects zero rows silently, so assert the row.
UPDATE public.background_check_requests
   SET status = 'completed', result = 'cleared'
 WHERE id = '00000000-0000-0000-0000-00000000bd01';
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('a member cannot mark their own check cleared',
  (SELECT result FROM public.background_check_requests
    WHERE id = '00000000-0000-0000-0000-00000000bd01') = 'cleared'
  AND (SELECT count(*) FROM public.background_check_requests
        WHERE contact_id = '00000000-0000-0000-0000-00000000bb02') = 0);

SELECT pg_temp.as_anon();
SELECT pg_temp.denied('anon cannot read requests',
  'SELECT count(*) FROM public.background_check_requests');
SELECT pg_temp.denied('anon cannot read the paper trail',
  'SELECT count(*) FROM public.background_check_request_events');

-- ===========================================================================
-- PART FOUR: the audit trail is not editable, by anybody with a browser.
-- ===========================================================================
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ba01');  -- admin
SELECT pg_temp.denied('not even an admin can forge an audit entry',
  'INSERT INTO public.background_check_request_events (request_id, to_status, source)
     VALUES (''00000000-0000-0000-0000-00000000bd01'', ''completed'', ''staff'')');
DELETE FROM public.background_check_request_events
 WHERE request_id = '00000000-0000-0000-0000-00000000bd01';
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('…and cannot delete one either',
  (SELECT count(*) FROM public.background_check_request_events
    WHERE request_id = '00000000-0000-0000-0000-00000000bd01') > 0);
SELECT pg_temp.check('the trail recorded the stages this request went through',
  (SELECT count(*) FROM public.background_check_request_events
    WHERE request_id = '00000000-0000-0000-0000-00000000bd01'
      AND to_status IN ('requested', 'submitted', 'completed')) = 3);

-- ===========================================================================
-- PART FIVE: consent, signed by somebody who may not even have a login.
-- ===========================================================================
SELECT pg_temp.as_postgres();
INSERT INTO public.forms (id, slug, title, status)
VALUES ('00000000-0000-0000-0000-00000000be01', 'volunteer-consent', 'Volunteer consent', 'open');
INSERT INTO public.background_check_requests (id, contact_id, consent_form_id, consent_token)
VALUES ('00000000-0000-0000-0000-00000000bd02', '00000000-0000-0000-0000-00000000bb02',
        '00000000-0000-0000-0000-00000000be01', 'tok_fedcba9876543210fedc');
INSERT INTO public.form_submissions (id, form_id, payload)
VALUES ('00000000-0000-0000-0000-00000000bf01', '00000000-0000-0000-0000-00000000be01', '{}'::jsonb);

SELECT pg_temp.check('a matching token advances the request to consent signed',
  public.attach_background_check_consent('tok_fedcba9876543210fedc',
    '00000000-0000-0000-0000-00000000bf01'));
SELECT pg_temp.check('…and records who signed it against the request',
  (SELECT consent_submission_id FROM public.background_check_requests
    WHERE id = '00000000-0000-0000-0000-00000000bd02')
    = '00000000-0000-0000-0000-00000000bf01');
SELECT pg_temp.check('a token that matches nothing changes nothing',
  public.attach_background_check_consent('tok_wrongwrongwrongwrong',
    '00000000-0000-0000-0000-00000000bf01') = false);
SELECT pg_temp.check('a short token is refused outright, so it cannot be walked',
  public.attach_background_check_consent('abc', '00000000-0000-0000-0000-00000000bf01') = false);
SELECT pg_temp.check('SIGNING CONSENT DOES NOT CLEAR ANYBODY',
  (SELECT count(*) FROM public.background_checks
    WHERE contact_id = '00000000-0000-0000-0000-00000000bb02') = 0);
SELECT pg_temp.check('a request already signed is not advanced twice',
  public.attach_background_check_consent('tok_fedcba9876543210fedc',
    '00000000-0000-0000-0000-00000000bf01') = false);

SELECT pg_temp.as_anon();
SELECT pg_temp.denied('anon cannot call the consent function directly',
  'SELECT public.attach_background_check_consent(''tok_fedcba9876543210fedc'',
     ''00000000-0000-0000-0000-00000000bf01'')');
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ba03');
SELECT pg_temp.denied('nor can a signed-in member',
  'SELECT public.attach_background_check_consent(''tok_fedcba9876543210fedc'',
     ''00000000-0000-0000-0000-00000000bf01'')');

-- ===========================================================================
-- PART SIX: the webhook secret is a credential, not a setting.
-- ===========================================================================
SELECT pg_temp.as_postgres();
INSERT INTO public.app_settings (key, value)
VALUES ('background_check.webhook_secret', 'whsec_supersecret')
ON CONFLICT (key) DO UPDATE SET value = excluded.value;
SELECT pg_temp.check('it is classified alongside the Stripe and Twilio keys',
  public.is_secret_setting_key('background_check.webhook_secret'));
SELECT pg_temp.check('and the existing credential keys are still classified',
  public.is_secret_setting_key('stripe.secret_key')
  AND public.is_secret_setting_key('twilio.auth_token')
  AND public.is_secret_setting_key('resend.api_key'));
SELECT pg_temp.check('while ordinary settings are not',
  NOT public.is_secret_setting_key('church.name'));

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ba01');  -- plain admin
SELECT pg_temp.check('a plain admin cannot read the webhook secret from a browser',
  (SELECT count(*) FROM public.app_settings
    WHERE key = 'background_check.webhook_secret') = 0);

-- Redelivery: a provider retrying must not record a second result.
SELECT pg_temp.as_postgres();
INSERT INTO public.background_check_request_events (request_id, to_status, source, external_id)
VALUES ('00000000-0000-0000-0000-00000000bd02', 'completed', 'webhook', 'bc:event:evt_1');
SELECT pg_temp.denied('the same provider delivery cannot be recorded twice',
  'INSERT INTO public.background_check_request_events (request_id, to_status, source, external_id)
     VALUES (''00000000-0000-0000-0000-00000000bd02'', ''completed'', ''webhook'', ''bc:event:evt_1'')');

SELECT pg_temp.as_postgres();
ROLLBACK;
