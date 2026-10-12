
-- Volunteer signups: require non-empty name and limit field lengths
ALTER TABLE public.volunteer_signups
  ADD CONSTRAINT volunteer_signups_name_nonempty
  CHECK (length(btrim(name)) BETWEEN 1 AND 200) NOT VALID;

ALTER TABLE public.volunteer_signups VALIDATE CONSTRAINT volunteer_signups_name_nonempty;

ALTER TABLE public.volunteer_signups
  ADD CONSTRAINT volunteer_signups_email_len
  CHECK (email IS NULL OR length(email) <= 254) NOT VALID;
ALTER TABLE public.volunteer_signups VALIDATE CONSTRAINT volunteer_signups_email_len;

ALTER TABLE public.volunteer_signups
  ADD CONSTRAINT volunteer_signups_phone_len
  CHECK (phone IS NULL OR length(phone) <= 40) NOT VALID;
ALTER TABLE public.volunteer_signups VALIDATE CONSTRAINT volunteer_signups_phone_len;

-- Defense in depth: ensure anon role has no SELECT on PII columns
REVOKE SELECT (leader_email, leader_phone) ON public.programs FROM anon;
REVOKE SELECT (
  requester_name, requester_email, requester_phone,
  organization, purpose, internal_notes
) ON public.facility_reservations FROM anon;
