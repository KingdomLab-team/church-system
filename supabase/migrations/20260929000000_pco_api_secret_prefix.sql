-- Planning Center API credentials join the owner-only secret set, and the
-- Web Push private key goes back into it.
--
-- The one-click Planning Center migration (Admin → Import) stores a Personal
-- Access Token under `pco.app_id` / `pco.secret`. Anyone holding that pair can
-- read the church's whole Planning Center account (people, giving), so it gets
-- the same treatment as every other integration credential: written and read
-- on the server with the service-role client, never readable by a plain
-- admin's browser.
--
-- 20260919000000_background_check_requests.sql redefined this function from
-- an older copy and dropped `push.%` (added in 20260912000100), which made the
-- VAPID private key readable by any admin's browser again. Restored here.
--
-- The `app_settings` policies call is_secret_setting_key(key) at query time,
-- so extending the list is enough; no policy needs to be rewritten.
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
      OR _key LIKE 'pco.%'
      OR _key = 'background_check.webhook_secret'
$$;
