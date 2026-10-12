-- Schedule (or repair) the email-queue worker from inside the app.
--
-- Until now the `process-email-queue` pg_cron job was the one setup step that
-- had to be pasted into the SQL Editor by hand (ONBOARDING step 5c). This
-- function lets the app do it: the site calls it with its own address and the
-- service-role key it already holds, right after the owner claims the install
-- (and from a "Set up now" button on Diagnostics whenever the row is red).
--
-- Guard rails:
--   * service_role only; every caller is the app's admin-gated server code.
--   * the URL must be an https address ending in /api/email/queue/process,
--     so the job can never be pointed anywhere but this app's worker route;
--   * `cron.schedule(name, ...)` upserts by name, so re-running after a domain
--     change simply rewrites the one job rather than stacking duplicates;
--   * on a database without pg_cron / pg_net (a restore, the db:verify shim
--     has stubs) it returns {ok:false, reason} instead of raising.
CREATE OR REPLACE FUNCTION public.ensure_email_worker_cron(worker_url text, worker_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  cmd text;
BEGIN
  -- Overload-agnostic existence checks: pg_cron declares the job name as
  -- `name`, the db:verify shim as `text`, and pg_net has several http_post
  -- signatures, so to_regprocedure() cannot be used here.
  IF to_regclass('cron.job') IS NULL OR NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'cron' AND p.proname = 'schedule'
  ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'pg_cron is not available on this database');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'net' AND p.proname = 'http_post'
  ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'pg_net is not available on this database');
  END IF;
  IF worker_url IS NULL OR worker_url !~ '^https://[^/\s]+/api/email/queue/process$' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'worker_url must look like https://<your-site>/api/email/queue/process'
    );
  END IF;
  IF coalesce(length(worker_token), 0) < 20 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'worker_token is missing or too short');
  END IF;

  cmd := format(
    'select net.http_post(url := %L, headers := jsonb_build_object(%L, %L));',
    worker_url, 'Authorization', 'Bearer ' || worker_token
  );
  EXECUTE 'select cron.schedule($1, $2, $3)' USING 'process-email-queue', '* * * * *', cmd;

  RETURN jsonb_build_object('ok', true)
    || coalesce(public.email_worker_cron_status(), '{}'::jsonb);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.ensure_email_worker_cron(text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.ensure_email_worker_cron(text, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.ensure_email_worker_cron(text, text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_email_worker_cron(text, text) TO service_role;
