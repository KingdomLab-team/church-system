
CREATE TABLE IF NOT EXISTS public.pending_member_approval_emails (
  user_id uuid PRIMARY KEY,
  scheduled_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pending_member_approval_emails_scheduled_idx
  ON public.pending_member_approval_emails (scheduled_at);

ALTER TABLE public.pending_member_approval_emails ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff read approval queue"
  ON public.pending_member_approval_emails
  FOR SELECT TO authenticated
  USING (public.is_staff(auth.uid()));

CREATE OR REPLACE FUNCTION public.queue_member_approval_email()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.affiliation IS DISTINCT FROM OLD.affiliation THEN
    IF NEW.affiliation = 'member' THEN
      INSERT INTO public.pending_member_approval_emails (user_id, scheduled_at)
      VALUES (NEW.id, now() + interval '5 minutes')
      ON CONFLICT (user_id) DO UPDATE
        SET scheduled_at = EXCLUDED.scheduled_at,
            created_at = now();
    ELSE
      DELETE FROM public.pending_member_approval_emails WHERE user_id = NEW.id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_queue_member_approval_email ON public.profiles;
CREATE TRIGGER trg_queue_member_approval_email
AFTER UPDATE OF affiliation ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.queue_member_approval_email();
