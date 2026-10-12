-- Background-check tracking for anyone serving with children.
--
-- One current record per CRM contact: status, who ran it, when, and when it
-- expires. Volunteer slots can require a cleared check; a database trigger
-- then blocks sign-ups from anyone who is not cleared (or whose check has
-- expired), so the rule holds no matter which screen the sign-up comes from.
-- No third-party vendor is integrated: tracking and enforcing is the point.

CREATE TABLE IF NOT EXISTS public.background_checks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id  uuid NOT NULL UNIQUE REFERENCES public.contacts(id) ON DELETE CASCADE,
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','cleared','not_cleared')),
  provider    text,            -- who ran it (a vendor name, "county sheriff", ...)
  reference   text,            -- their reference / report number
  checked_on  date,
  expires_on  date,
  notes       text,
  created_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT background_checks_dates CHECK (expires_on IS NULL OR checked_on IS NULL OR expires_on >= checked_on)
);
CREATE INDEX IF NOT EXISTS background_checks_expires_on_idx ON public.background_checks (expires_on);

DROP TRIGGER IF EXISTS touch_background_checks ON public.background_checks;
CREATE TRIGGER touch_background_checks BEFORE UPDATE ON public.background_checks
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.volunteer_opportunities
  ADD COLUMN IF NOT EXISTS requires_background_check boolean NOT NULL DEFAULT false;

-- ---------------------------------------------------------------------------
-- Effective status: what the record means today.
--   none | pending | cleared | expired | not_cleared
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.background_check_effective_status(_status text, _expires_on date, _today date DEFAULT current_date)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN _status IS NULL THEN 'none'
    WHEN _status = 'cleared' AND _expires_on IS NOT NULL AND _expires_on < _today THEN 'expired'
    ELSE _status
  END
$$;

-- Status for a person identified by login and/or email. Looks the contact up
-- by the login's profile email, then by the given email.
CREATE OR REPLACE FUNCTION public.background_check_status_for(_user_id uuid, _email text)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text := lower(nullif(trim(coalesce(_email, '')), ''));
  v_status text;
  v_expires date;
BEGIN
  IF _user_id IS NOT NULL THEN
    SELECT lower(p.email) INTO v_email FROM public.profiles p WHERE p.id = _user_id AND p.email IS NOT NULL;
    IF v_email IS NULL THEN
      v_email := lower(nullif(trim(coalesce(_email, '')), ''));
    END IF;
  END IF;
  IF v_email IS NULL THEN
    RETURN 'none';
  END IF;
  SELECT b.status, b.expires_on INTO v_status, v_expires
  FROM public.background_checks b
  JOIN public.contacts c ON c.id = b.contact_id
  WHERE lower(c.email) = v_email
  ORDER BY b.updated_at DESC
  LIMIT 1;
  RETURN public.background_check_effective_status(v_status, v_expires);
END $$;
REVOKE ALL ON FUNCTION public.background_check_status_for(uuid, text) FROM PUBLIC, anon, authenticated;

-- The signed-in person's own status (for the Serve pages). Never exposes rows.
CREATE OR REPLACE FUNCTION public.my_background_check_status()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.background_check_status_for(auth.uid(), NULL)
$$;
REVOKE ALL ON FUNCTION public.my_background_check_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_background_check_status() TO authenticated;

-- Block sign-ups to slots that require a cleared check.
CREATE OR REPLACE FUNCTION public.volunteer_signups_guard_background_check()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_required boolean;
  v_status text;
BEGIN
  SELECT requires_background_check INTO v_required
  FROM public.volunteer_opportunities WHERE id = NEW.opportunity_id;
  IF NOT coalesce(v_required, false) THEN
    RETURN NEW;
  END IF;
  v_status := public.background_check_status_for(NEW.user_id, NEW.email);
  IF v_status <> 'cleared' THEN
    RAISE EXCEPTION 'This role requires a cleared background check (current status: %). Please contact the church office to get started.', v_status
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS volunteer_signups_guard_background_check ON public.volunteer_signups;
CREATE TRIGGER volunteer_signups_guard_background_check
  BEFORE INSERT ON public.volunteer_signups
  FOR EACH ROW EXECUTE FUNCTION public.volunteer_signups_guard_background_check();

-- ---------------------------------------------------------------------------
-- RLS: staff read, admins write, nobody else (members use the RPC above).
-- ---------------------------------------------------------------------------
ALTER TABLE public.background_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.background_checks FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.background_checks TO authenticated;

DROP POLICY IF EXISTS "Staff read background checks" ON public.background_checks;
CREATE POLICY "Staff read background checks" ON public.background_checks
  FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
DROP POLICY IF EXISTS "Admins insert background checks" ON public.background_checks;
CREATE POLICY "Admins insert background checks" ON public.background_checks
  FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Admins update background checks" ON public.background_checks;
CREATE POLICY "Admins update background checks" ON public.background_checks
  FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Admins delete background checks" ON public.background_checks;
CREATE POLICY "Admins delete background checks" ON public.background_checks
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- ---------------------------------------------------------------------------
-- Daily reminder job kind for the scheduler (section 5).
-- ---------------------------------------------------------------------------
ALTER TABLE public.scheduled_jobs DROP CONSTRAINT IF EXISTS scheduled_jobs_kind_check;
ALTER TABLE public.scheduled_jobs ADD CONSTRAINT scheduled_jobs_kind_check
  CHECK (kind IN ('announcement.push','serve.reminder','workflow.notify','background_check.expiring'));
