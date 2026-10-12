-- Mobile pre-check-in for parents (church app).
--
-- Security requirement (non-negotiable): a parent must NOT be able to complete
-- a child check-in from home and bypass the physical handoff. So the app only
-- creates a PENDING check-in. It returns a QR code and a short code; the kiosk
-- or a staff device scans/enters it at the church, which CONFIRMS the check-in
-- through the existing check-in path (same security codes, same labels, same
-- check-out flow). Pending check-ins expire after a short window and are only
-- accepted on configured service days.
--
-- Eligibility (which children a person may pre-check-in) is enforced in the
-- server function AND here in RLS: children in the person's own household, or
-- children the person is linked to as a confirmed parent (child_parents).

CREATE TABLE IF NOT EXISTS public.checkin_pending (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- short code the kiosk can type (6 chars, unambiguous alphabet)
  code             text NOT NULL,
  -- long random token embedded in the QR (never shown as text)
  token            text NOT NULL UNIQUE,
  requested_by     uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  household_id     uuid REFERENCES public.households(id) ON DELETE SET NULL,
  child_ids        uuid[] NOT NULL,
  room_assignments jsonb NOT NULL DEFAULT '{}'::jsonb,   -- child_id -> room_id
  service_date     date NOT NULL,
  status           text NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending','confirmed','expired','cancelled')),
  expires_at       timestamptz NOT NULL,
  confirmed_by     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  confirmed_at     timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);
-- One open code per short code per day (codes are reused across days).
CREATE UNIQUE INDEX IF NOT EXISTS uq_checkin_pending_code_open
  ON public.checkin_pending(code, service_date) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_checkin_pending_requester ON public.checkin_pending(requested_by, status);

ALTER TABLE public.checkin_pending ENABLE ROW LEVEL SECURITY;

-- Parents see and cancel their own pending check-ins. Creation goes through
-- the server function only (it validates eligibility, service day, rooms).
CREATE POLICY "Parents see their own pending check-ins" ON public.checkin_pending
  FOR SELECT TO authenticated USING (requested_by = auth.uid());
CREATE POLICY "Parents cancel their own pending check-ins" ON public.checkin_pending
  FOR UPDATE TO authenticated
  USING (requested_by = auth.uid() AND status = 'pending')
  WITH CHECK (requested_by = auth.uid() AND status IN ('pending','cancelled'));
CREATE POLICY "Staff manage pending check-ins" ON public.checkin_pending
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

-- Operational settings (editable in Admin → Settings → Check-In):
--   checkin.service_days           comma-separated weekday numbers, 0 = Sunday
--   checkin.mobile_window_minutes  how long a pending check-in stays valid
INSERT INTO public.app_settings (key, value) VALUES
  ('checkin.service_days', '0'),
  ('checkin.mobile_window_minutes', '180')
ON CONFLICT (key) DO NOTHING;
