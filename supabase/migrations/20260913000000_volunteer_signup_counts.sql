-- Public signup counts for volunteer opportunities.
--
-- volunteer_signups is (correctly) readable only by staff and by the signer,
-- so both Serve pages under-counted for everyone else ("0 of 8 signed up").
-- This exposes counts only: no names, no contact details.
CREATE OR REPLACE FUNCTION public.get_volunteer_signup_counts(_opp_ids uuid[])
RETURNS TABLE(opportunity_id uuid, signup_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.opportunity_id, count(*)::bigint AS signup_count
  FROM public.volunteer_signups s
  JOIN public.volunteer_opportunities o ON o.id = s.opportunity_id
  WHERE s.opportunity_id = ANY(_opp_ids)
    AND o.is_active = true
  GROUP BY s.opportunity_id;
$$;

REVOKE EXECUTE ON FUNCTION public.get_volunteer_signup_counts(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_volunteer_signup_counts(uuid[]) TO anon, authenticated;
