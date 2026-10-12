-- 1) facility_reservations: explicitly restrict anon column access
REVOKE SELECT ON public.facility_reservations FROM anon;
GRANT SELECT (id, facility_id, starts_at, ends_at, status) ON public.facility_reservations TO anon;

-- 2) programs: ensure leader contact details are not exposed to anonymous visitors.
--    Public read policy applies to {public} (i.e. anon + authenticated). Lock down the PII columns
--    by revoking column-level SELECT from anon. Staff/admins read via authenticated role.
REVOKE SELECT (leader_email, leader_phone) ON public.programs FROM anon;

-- 3) volunteer_signups: tighten the open INSERT policy so anonymous spam can't create signups
--    against missing/inactive opportunities.
DROP POLICY IF EXISTS "Anyone can sign up" ON public.volunteer_signups;
CREATE POLICY "Anyone can sign up"
  ON public.volunteer_signups
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.volunteer_opportunities o
      WHERE o.id = opportunity_id AND o.is_active = true
    )
    AND length(btrim(name)) BETWEEN 1 AND 200
    AND (email IS NULL OR length(email) <= 254)
    AND (phone IS NULL OR length(phone) <= 40)
    AND (notes IS NULL OR length(notes) <= 2000)
  );
