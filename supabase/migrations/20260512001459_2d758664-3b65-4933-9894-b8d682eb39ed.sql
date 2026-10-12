
-- 1) facility_reservations: revoke anon access to PII, expose only safe columns via a view
REVOKE SELECT ON public.facility_reservations FROM anon;
GRANT SELECT (id, facility_id, starts_at, ends_at, status) ON public.facility_reservations TO anon;

-- 2) profiles: revoke pin hash from regular users
REVOKE SELECT (staff_checkout_pin_hash) ON public.profiles FROM authenticated, anon;

-- 3) profiles: prevent self-elevation by revoking UPDATE on privileged columns
REVOKE UPDATE (affiliation, is_suspended, suspended_at, archived_at, staff_checkout_pin_hash)
  ON public.profiles FROM authenticated;

-- 4) assistance_requests: dedup notification trigger
ALTER TABLE public.assistance_requests
  ADD COLUMN IF NOT EXISTS notified_at timestamptz;

-- 5) Realtime channel policies — explicit allow for public broadcast topics
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'realtime' AND tablename = 'messages') THEN
    -- drop if previously created so this migration is idempotent
    EXECUTE 'DROP POLICY IF EXISTS "Public realtime read for public topics" ON realtime.messages';
    EXECUTE $p$
      CREATE POLICY "Public realtime read for public topics"
      ON realtime.messages
      FOR SELECT
      TO authenticated, anon
      USING (
        realtime.topic() IN (
          'events','event_overrides','facilities','facility_bookings',
          'programs','volunteer_opportunities'
        )
      )
    $p$;
  END IF;
END $$;
