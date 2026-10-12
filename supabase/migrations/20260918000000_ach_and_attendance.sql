-- Giving completeness (ACH) and service attendance.
--
-- PART ONE: donation status.
--
-- Card payments settle in seconds, so until now a donation row could only mean
-- "this money arrived". ACH does not work that way: a bank transfer settles in
-- days and can fail afterwards, for insufficient funds or a closed account. A
-- gift can therefore be pending, and a gift that looked fine last week can turn
-- out never to have happened.
--
-- The reason this matters more than it sounds: A YEAR-END STATEMENT THAT COUNTS
-- A FAILED ACH GIFT IS A TAX PROBLEM for the giver. So `status` exists, every
-- existing row is backfilled to 'succeeded' (they were all cards that settled),
-- and the statement code counts succeeded gifts only.
--
-- PART TWO: service attendance. Reports only counted children's check-in, so
-- attendance trends missed most of the congregation.

-- ---------------------------------------------------------------------------
-- 1. Donation status
-- ---------------------------------------------------------------------------
ALTER TABLE public.donations
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'succeeded'
    CHECK (status IN ('pending', 'succeeded', 'failed'));

-- Why the money did not arrive, in Stripe's words, for the staff member who has
-- to telephone the giver about it.
ALTER TABLE public.donations
  ADD COLUMN IF NOT EXISTS failure_reason text,
  ADD COLUMN IF NOT EXISTS status_changed_at timestamptz;

-- Every row that existed before this migration was a settled card payment.
UPDATE public.donations SET status = 'succeeded' WHERE status IS NULL;

CREATE INDEX IF NOT EXISTS idx_donations_status ON public.donations (status)
  WHERE status <> 'succeeded';

-- Stamp status_changed_at so a staff member can see when a gift failed without
-- the application having to remember to set it.
CREATE OR REPLACE FUNCTION public.touch_donation_status()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.status_changed_at := now();
    IF NEW.status <> 'failed' THEN
      NEW.failure_reason := NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS donations_touch_status ON public.donations;
CREATE TRIGGER donations_touch_status
  BEFORE UPDATE ON public.donations
  FOR EACH ROW EXECUTE FUNCTION public.touch_donation_status();

-- ---------------------------------------------------------------------------
-- 2. Service attendance
-- ---------------------------------------------------------------------------
-- Headcounts taken on Sunday, by whoever counts. Deliberately simple: a date, a
-- service, and numbers. Anything more elaborate does not get filled in.
CREATE TABLE IF NOT EXISTS public.service_attendance (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_date     date NOT NULL,
  -- Free text, because "9am", "Traditional" and "Youth" are all how churches
  -- actually name these, and a lookup table would be one more thing to set up.
  service_name     text NOT NULL DEFAULT 'Sunday Service',
  campus_id        uuid REFERENCES public.campuses(id) ON DELETE SET NULL,
  adults           integer NOT NULL DEFAULT 0 CHECK (adults >= 0),
  children         integer NOT NULL DEFAULT 0 CHECK (children >= 0),
  youth            integer NOT NULL DEFAULT 0 CHECK (youth >= 0),
  online           integer NOT NULL DEFAULT 0 CHECK (online >= 0),
  -- When true, `children` is kept in step with the children's check-in count
  -- for that date rather than typed in. See `service-attendance.ts`.
  children_from_checkin boolean NOT NULL DEFAULT false,
  notes            text,
  recorded_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  -- One count per service per date per campus. Counting the same service twice
  -- is the most likely mistake, and it doubles the church's attendance figure.
  UNIQUE (service_date, service_name, campus_id)
);
CREATE INDEX IF NOT EXISTS idx_service_attendance_date
  ON public.service_attendance (service_date DESC);

DROP TRIGGER IF EXISTS service_attendance_touch_updated_at ON public.service_attendance;
CREATE TRIGGER service_attendance_touch_updated_at
  BEFORE UPDATE ON public.service_attendance
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.service_attendance ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.service_attendance FROM anon;

CREATE POLICY "Staff manage service attendance" ON public.service_attendance
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

-- Campus boundary, exactly as every other scoped table (see the campuses
-- migration). Trivially true while no campuses are in use.
DROP POLICY IF EXISTS "Campus scope" ON public.service_attendance;
CREATE POLICY "Campus scope" ON public.service_attendance AS RESTRICTIVE
  USING (public.can_see_campus(auth.uid(), campus_id));

-- The UNIQUE above does not bite when campus_id is NULL, because Postgres
-- treats NULLs as distinct — and NULL is exactly what campus_id is for every
-- church not using multi-site, which is most of them. Without this index the
-- commonest mistake (counting the same service twice) would silently double a
-- church's attendance figure on the very deployments least likely to notice.
CREATE UNIQUE INDEX IF NOT EXISTS idx_service_attendance_church_wide
  ON public.service_attendance (service_date, service_name)
  WHERE campus_id IS NULL;
