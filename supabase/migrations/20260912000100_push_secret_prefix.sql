-- Web Push credentials join the owner-only secret set.
--
-- The church app sends push notifications with a VAPID keypair generated in
-- Admin → App → Push. The PUBLIC key is stored under `app.vapid_public_key`
-- (it is handed to every browser that subscribes, so it is deliberately in
-- PUBLIC_SETTING_KEYS). The PRIVATE key is stored under `push.vapid_private_key`
-- and must get the same treatment as every other integration credential:
-- readable/writable by super admins via the browser, and by the service-role
-- client on the server (which bypasses RLS), never by a regular admin's browser.
--
-- The `app_settings` policies from 20260624000000_lock_integration_secrets.sql
-- call is_secret_setting_key(key) at query time, so extending the prefix list
-- is enough — no policy needs to be rewritten.
CREATE OR REPLACE FUNCTION public.is_secret_setting_key(_key text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT _key LIKE 'twilio.%'
      OR _key LIKE 'resend.%'
      OR _key LIKE 'stripe.%'
      OR _key LIKE 'llm.%'
      OR _key LIKE 'push.%'
$$;
