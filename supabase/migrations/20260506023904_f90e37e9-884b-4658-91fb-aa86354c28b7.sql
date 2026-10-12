
-- 1. Assistance requests
CREATE TYPE public.assistance_kind AS ENUM ('prayer','financial','resource');
CREATE TYPE public.assistance_status AS ENUM ('open','in_progress','closed');

CREATE TABLE public.assistance_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  submitter_name text NOT NULL,
  submitter_email text,
  submitter_phone text,
  kind public.assistance_kind NOT NULL,
  subject text NOT NULL,
  details text,
  is_confidential boolean NOT NULL DEFAULT true,
  status public.assistance_status NOT NULL DEFAULT 'open',
  staff_notes text,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.assistance_requests ENABLE ROW LEVEL SECURITY;

-- Anyone can submit a prayer request; financial/resource require auth
CREATE POLICY "Anyone submit prayer" ON public.assistance_requests
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    kind = 'prayer'
    OR (auth.uid() IS NOT NULL AND user_id = auth.uid())
  );

CREATE POLICY "Submitter view own" ON public.assistance_requests
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Staff view all" ON public.assistance_requests
  FOR SELECT USING (public.is_staff(auth.uid()));

CREATE POLICY "Staff update" ON public.assistance_requests
  FOR UPDATE USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

CREATE POLICY "Staff delete" ON public.assistance_requests
  FOR DELETE USING (public.is_staff(auth.uid()));

CREATE TRIGGER assistance_requests_touch
  BEFORE UPDATE ON public.assistance_requests
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- 2. Profile gets sunday_school_program_id
ALTER TABLE public.profiles ADD COLUMN sunday_school_program_id uuid;

-- 3. Member-visible roster RLS additions

-- program_registrations: certified members can view all
CREATE POLICY "Members view registrations" ON public.program_registrations
  FOR SELECT TO authenticated
  USING (public.is_certified_member(auth.uid()));

-- volunteer_signups: certified members can view all
CREATE POLICY "Members view signups" ON public.volunteer_signups
  FOR SELECT TO authenticated
  USING (public.is_certified_member(auth.uid()));

-- 4. Sunday school roster function (returns sanitized names)
CREATE OR REPLACE FUNCTION public.get_sunday_school_roster(_program_id uuid)
RETURNS TABLE(first_name text, last_initial text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COALESCE(p.first_name, '') AS first_name,
    CASE WHEN p.last_name IS NOT NULL AND length(p.last_name) > 0
      THEN left(p.last_name, 1) ELSE '' END AS last_initial
  FROM public.profiles p
  WHERE p.sunday_school_program_id = _program_id
    AND p.archived_at IS NULL
    AND (public.is_certified_member(auth.uid()) OR public.is_staff(auth.uid()))
  ORDER BY p.first_name, p.last_name;
$$;

-- Roster of program registrants (sanitized) for members
CREATE OR REPLACE FUNCTION public.get_program_roster(_program_id uuid)
RETURNS TABLE(first_name text, last_initial text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COALESCE(p.first_name, '') AS first_name,
    CASE WHEN p.last_name IS NOT NULL AND length(p.last_name) > 0
      THEN left(p.last_name, 1) ELSE '' END AS last_initial
  FROM public.program_registrations r
  JOIN public.profiles p ON p.id = r.user_id
  WHERE r.program_id = _program_id
    AND p.archived_at IS NULL
    AND (public.is_certified_member(auth.uid()) OR public.is_staff(auth.uid()))
  ORDER BY p.first_name, p.last_name;
$$;

-- Roster of volunteer signups (sanitized) for members
CREATE OR REPLACE FUNCTION public.get_volunteer_roster(_opp_id uuid)
RETURNS TABLE(first_name text, last_initial text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COALESCE(split_part(s.name, ' ', 1), '') AS first_name,
    CASE WHEN length(split_part(s.name, ' ', 2)) > 0
      THEN left(split_part(s.name, ' ', 2), 1) ELSE '' END AS last_initial
  FROM public.volunteer_signups s
  WHERE s.opportunity_id = _opp_id
    AND (public.is_certified_member(auth.uid()) OR public.is_staff(auth.uid()))
  ORDER BY s.name;
$$;
