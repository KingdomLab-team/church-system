-- Scheduler: a single durable job table and an atomic claim, generalising the
-- email-queue cron (src/routes/api/email/queue/process.ts). An external
-- cron POSTs to /api/jobs/run with the service-role key; the worker claims
-- due jobs, dispatches by kind, and records success, retry-with-backoff, or
-- dead. Two overlapping invocations can never double-run a job because the
-- claim is one UPDATE ... FOR UPDATE SKIP LOCKED.
--
-- Job kinds (this run):
--   announcement.push   fire the push for a scheduled announcement at publish_at
--   serve.reminder      day-before reminders for volunteer slots (daily)
--   workflow.notify     workflow assignment + overdue reminders (daily)
--
-- dedupe_key makes enqueueing idempotent: "announcement.push:<id>",
-- "serve.reminder:<date>", "workflow.notify:<date>".

CREATE TABLE IF NOT EXISTS public.scheduled_jobs (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind         text NOT NULL CHECK (kind IN ('announcement.push','serve.reminder','workflow.notify')),
  run_at       timestamptz NOT NULL,
  payload      jsonb NOT NULL DEFAULT '{}'::jsonb,
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','succeeded','failed','dead')),
  attempts     integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 5,
  last_error   text,
  last_result  jsonb,
  locked_at    timestamptz,
  locked_by    text,
  dedupe_key   text UNIQUE,
  completed_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_scheduled_jobs_due ON public.scheduled_jobs(run_at) WHERE status IN ('pending','running');
CREATE INDEX IF NOT EXISTS idx_scheduled_jobs_recent ON public.scheduled_jobs(updated_at DESC);

DROP TRIGGER IF EXISTS touch_scheduled_jobs ON public.scheduled_jobs;
CREATE TRIGGER touch_scheduled_jobs BEFORE UPDATE ON public.scheduled_jobs
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Atomic claim. Also reclaims jobs a crashed worker left 'running' for more
-- than 10 minutes (attempts still counts, so a job that keeps crashing the
-- worker eventually goes dead instead of looping forever).
CREATE OR REPLACE FUNCTION public.claim_scheduled_jobs(_limit integer, _worker text)
RETURNS SETOF public.scheduled_jobs
LANGUAGE sql SECURITY DEFINER SET search_path = public
AS $$
  WITH due AS (
    SELECT id FROM public.scheduled_jobs
    WHERE (status = 'pending' AND run_at <= now())
       OR (status = 'running' AND locked_at < now() - interval '10 minutes')
    ORDER BY run_at
    LIMIT greatest(1, least(_limit, 100))
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.scheduled_jobs j
  SET status = 'running', locked_at = now(), locked_by = _worker, attempts = j.attempts + 1
  FROM due WHERE j.id = due.id
  RETURNING j.*;
$$;
REVOKE EXECUTE ON FUNCTION public.claim_scheduled_jobs(integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_scheduled_jobs(integer, text) TO service_role;

-- ---------------------------------------------------------------------------
-- announcement.push is enqueued by the database so every creation path
-- (admin UI today, importer or API tomorrow) schedules the push.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.schedule_announcement_push()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.scheduled_jobs WHERE dedupe_key = 'announcement.push:' || OLD.id AND status IN ('pending','failed');
    RETURN OLD;
  END IF;
  IF NEW.push_sent_at IS NOT NULL THEN
    -- Already pushed (by hand or by a job): nothing left to schedule.
    DELETE FROM public.scheduled_jobs WHERE dedupe_key = 'announcement.push:' || NEW.id AND status IN ('pending','failed');
    RETURN NEW;
  END IF;
  INSERT INTO public.scheduled_jobs (kind, run_at, payload, dedupe_key)
  VALUES ('announcement.push', NEW.publish_at, jsonb_build_object('announcement_id', NEW.id), 'announcement.push:' || NEW.id)
  ON CONFLICT (dedupe_key) DO UPDATE
    SET run_at = EXCLUDED.run_at,
        status = CASE WHEN public.scheduled_jobs.status IN ('pending','failed','dead') THEN 'pending' ELSE public.scheduled_jobs.status END,
        attempts = CASE WHEN public.scheduled_jobs.status IN ('failed','dead') THEN 0 ELSE public.scheduled_jobs.attempts END,
        last_error = NULL;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS schedule_announcement_push ON public.announcements;
CREATE TRIGGER schedule_announcement_push
  AFTER INSERT OR UPDATE OF publish_at, push_sent_at OR DELETE ON public.announcements
  FOR EACH ROW EXECUTE FUNCTION public.schedule_announcement_push();

-- Serve reminders are idempotent per signup.
ALTER TABLE public.volunteer_signups ADD COLUMN IF NOT EXISTS reminder_sent_at timestamptz;

-- ---------------------------------------------------------------------------
-- RLS: admins may read (the Settings → Scheduler panel); only the service
-- role writes. No member or anon access.
-- ---------------------------------------------------------------------------
ALTER TABLE public.scheduled_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read scheduled jobs" ON public.scheduled_jobs
  FOR SELECT USING (public.has_role(auth.uid(), 'admin'));
REVOKE ALL ON public.scheduled_jobs FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.scheduled_jobs FROM authenticated;
