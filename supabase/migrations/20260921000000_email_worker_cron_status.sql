-- Is the email-queue worker scheduled? Read-only, for the Diagnostics panel.
--
-- Auth and transactional email is enqueued (pgmq) and drained by a pg_cron job
-- named `process-email-queue` that POSTs to /api/email/queue/process once a
-- minute (ONBOARDING step 5c, or the agent runbook). It is the one setup step
-- that is plain SQL, so it is the one most often skipped or pointed at an old
-- domain, and the symptom ("no reset email ever arrives") gives no hint. This
-- function lets Admin → Settings → Diagnostics say so in one line.
--
-- It never returns the job's command: that text carries the service-role key.
-- Only the schedule, the active flag, and the URL the job posts to come back.
-- Same access pattern as the other diagnostics helpers: SECURITY DEFINER,
-- service_role only, and a null answer (not an error) when pg_cron is absent.
CREATE OR REPLACE FUNCTION public.email_worker_cron_status()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  result jsonb;
BEGIN
  IF to_regclass('cron.job') IS NULL THEN
    RETURN NULL;
  END IF;
  EXECUTE $q$
    SELECT jsonb_build_object(
      'present',  true,
      'active',   coalesce(j.active, true),
      'schedule', j.schedule,
      'url',      substring(j.command from 'url\s*:=\s*''([^'']+)''')
    )
    FROM cron.job j
    WHERE j.jobname = 'process-email-queue'
    LIMIT 1
  $q$ INTO result;
  RETURN coalesce(result, jsonb_build_object('present', false));
END;
$$;

REVOKE EXECUTE ON FUNCTION public.email_worker_cron_status() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.email_worker_cron_status() FROM anon;
REVOKE EXECUTE ON FUNCTION public.email_worker_cron_status() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.email_worker_cron_status() TO service_role;
