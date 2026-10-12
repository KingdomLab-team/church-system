-- 1) Programs: lock down anon access to non-PII columns only.
REVOKE ALL ON public.programs FROM anon;
GRANT SELECT (
  id, kind, title, description, photo_url, starts_on, ends_on, is_ongoing,
  schedule_note, is_active, display_order, leader_name, location, cost_cents,
  capacity, recurring_schedule, gallery_urls, meets_starts_at,
  meets_duration_minutes, meets_recurrence, meets_recurrence_until,
  meets_recurrence_count, audience, recurrence_rule, created_at, updated_at
) ON public.programs TO anon;

-- 2) Realtime: remove facility_reservations from the publication so PII isn't broadcast.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='facility_reservations'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime DROP TABLE public.facility_reservations';
  END IF;
END $$;

-- 3) Restrict the membership_requests realtime channel to staff.
DROP POLICY IF EXISTS "Staff can subscribe to membership_requests" ON realtime.messages;
CREATE POLICY "Staff can subscribe to membership_requests"
ON realtime.messages
FOR SELECT
TO authenticated
USING (
  (realtime.topic() = 'membership_requests')
  AND public.is_staff(auth.uid())
);