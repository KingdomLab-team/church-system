-- Background-check REQUESTS: the ordering workflow.
--
-- Tracking a completed check, warning before it expires and blocking sign-ups
-- already shipped. What was missing is the part before all that — actually
-- getting a check ordered, consent collected, and a result back.
--
-- DELIBERATELY PROVIDER-AGNOSTIC. No vendor is named anywhere in this schema.
-- A church may use a national screening company, a Zapier-style connector, or a
-- volunteer who walks the form to the county sheriff. All three produce the
-- same lifecycle, and the manual path is the first-class one because it is what
-- most small churches will actually do.
--
-- THE RULE THIS SCHEMA MUST NOT BREAK: requesting a check never loosens the
-- sign-up block. `background_checks` is the only thing the volunteer-signup
-- trigger consults, and nothing here writes 'cleared' into it except a recorded
-- RESULT. Opening a request touches that table not at all — so a person who is
-- already cleared keeps their clearance, and a person who is not stays blocked.

-- ---------------------------------------------------------------------------
-- 1. The request
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.background_check_requests (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Not unique: a person is re-checked every few years, and last time's paper
  -- trail is exactly what a church needs to keep.
  contact_id     uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  status         text NOT NULL DEFAULT 'requested' CHECK (status IN (
                   'requested', 'consent_sent', 'consent_signed',
                   'submitted', 'completed', 'cancelled')),
  -- Free text on purpose. "Acme Screening", "county sheriff", "the diocese".
  provider       text,
  provider_reference text,

  -- Consent, collected through the form builder rather than on paper.
  consent_form_id       uuid REFERENCES public.forms(id) ON DELETE SET NULL,
  consent_submission_id uuid REFERENCES public.form_submissions(id) ON DELETE SET NULL,
  -- The unguessable part of the personal consent link. Long enough that it
  -- cannot be walked, and it is the only thing tying a public form submission
  -- back to this request.
  consent_token  text UNIQUE,

  -- What came back. Null until a result is recorded, by hand or by webhook.
  result         text CHECK (result IS NULL OR result IN ('cleared', 'not_cleared')),
  result_notes   text,
  completed_on   date,
  expires_on     date,

  requested_by   uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  requested_at   timestamptz NOT NULL DEFAULT now(),
  consent_sent_at   timestamptz,
  consent_signed_at timestamptz,
  submitted_at      timestamptz,
  completed_at      timestamptz,
  cancelled_at      timestamptz,
  last_nudged_at    timestamptz,

  notes          text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT background_check_requests_dates
    CHECK (expires_on IS NULL OR completed_on IS NULL OR expires_on >= completed_on),
  -- A completed request has to say what the answer was. A "completed" request
  -- with no result is the state that lets somebody assume the best.
  CONSTRAINT background_check_requests_completed_has_result
    CHECK (status <> 'completed' OR result IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_bcr_contact ON public.background_check_requests (contact_id);
CREATE INDEX IF NOT EXISTS idx_bcr_open ON public.background_check_requests (status, requested_at)
  WHERE status NOT IN ('completed', 'cancelled');
CREATE INDEX IF NOT EXISTS idx_bcr_reference ON public.background_check_requests (provider_reference)
  WHERE provider_reference IS NOT NULL;

DROP TRIGGER IF EXISTS touch_background_check_requests ON public.background_check_requests;
CREATE TRIGGER touch_background_check_requests BEFORE UPDATE ON public.background_check_requests
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- 2. The paper trail
-- ---------------------------------------------------------------------------
-- Who did what, when. A church being asked why a particular person was allowed
-- to work with children needs to be able to answer, years later.
CREATE TABLE IF NOT EXISTS public.background_check_request_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id  uuid NOT NULL REFERENCES public.background_check_requests(id) ON DELETE CASCADE,
  from_status text,
  to_status   text,
  -- 'staff' (somebody pressed a button), 'consent' (the person signed),
  -- 'webhook' (a provider posted a result), 'system'.
  source      text NOT NULL DEFAULT 'staff'
                CHECK (source IN ('staff', 'consent', 'webhook', 'system')),
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  note        text,
  -- Set by the webhook so a redelivered result is recorded once. Providers
  -- retry, and a retry must not read as a second result.
  external_id text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_bcre_request
  ON public.background_check_request_events (request_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_bcre_external
  ON public.background_check_request_events (external_id)
  WHERE external_id IS NOT NULL;

-- Log every status change without every caller having to remember to.
CREATE OR REPLACE FUNCTION public.log_background_check_request_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.background_check_request_events (request_id, from_status, to_status, source, actor_user_id, note)
    VALUES (NEW.id, NULL, NEW.status, 'staff', auth.uid(), 'Check requested');
    RETURN NEW;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.background_check_request_events (request_id, from_status, to_status, source, actor_user_id)
    VALUES (NEW.id, OLD.status, NEW.status, 'staff', auth.uid());
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS log_background_check_request_status ON public.background_check_requests;
CREATE TRIGGER log_background_check_request_status
  AFTER INSERT OR UPDATE ON public.background_check_requests
  FOR EACH ROW EXECUTE FUNCTION public.log_background_check_request_status();

-- ---------------------------------------------------------------------------
-- 3. RLS — deliberately identical to `background_checks`.
-- Staff read, admins write, members nothing. Screening data is the most
-- sensitive thing in this database and this migration does not relax an inch
-- of what already guarded it.
-- ---------------------------------------------------------------------------
ALTER TABLE public.background_check_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.background_check_request_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.background_check_requests FROM anon;
REVOKE ALL ON public.background_check_request_events FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.background_check_requests TO authenticated;
GRANT SELECT ON public.background_check_request_events TO authenticated;

DROP POLICY IF EXISTS "Staff read background check requests" ON public.background_check_requests;
CREATE POLICY "Staff read background check requests" ON public.background_check_requests
  FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
DROP POLICY IF EXISTS "Admins insert background check requests" ON public.background_check_requests;
CREATE POLICY "Admins insert background check requests" ON public.background_check_requests
  FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Admins update background check requests" ON public.background_check_requests;
CREATE POLICY "Admins update background check requests" ON public.background_check_requests
  FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Admins delete background check requests" ON public.background_check_requests;
CREATE POLICY "Admins delete background check requests" ON public.background_check_requests
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Staff read background check events" ON public.background_check_request_events;
CREATE POLICY "Staff read background check events" ON public.background_check_request_events
  FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
-- Nobody writes the audit trail from a browser. It is written by the trigger
-- above and by the service role; an editable audit trail is not one.

-- ---------------------------------------------------------------------------
-- 4. What a member may see: their own, and only their own.
-- ---------------------------------------------------------------------------
-- Returns the signed-in person's own open request so the app can ask them to
-- sign consent. Deliberately returns no provider reference, no notes and no
-- result detail — only the stage they are at and where to sign.
CREATE OR REPLACE FUNCTION public.my_background_check_request()
RETURNS TABLE (status text, consent_token text, consent_slug text, requested_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.status, r.consent_token, f.slug, r.requested_at
  FROM public.background_check_requests r
  JOIN public.contacts c ON c.id = r.contact_id
  JOIN public.profiles p ON lower(p.email) = lower(c.email)
  LEFT JOIN public.forms f ON f.id = r.consent_form_id
  WHERE p.id = auth.uid()
    AND r.status IN ('requested', 'consent_sent')
  ORDER BY r.requested_at DESC
  LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.my_background_check_request() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_background_check_request() TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. Attaching a consent submission to a request.
-- ---------------------------------------------------------------------------
-- Called by the form submission path with the token from the personal link.
-- SECURITY DEFINER because the person signing consent is usually not staff and
-- may not be signed in at all; it can only ever move a request from requested
-- or consent_sent to consent_signed, and touches nothing else.
CREATE OR REPLACE FUNCTION public.attach_background_check_consent(
  _token text,
  _submission_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF _token IS NULL OR length(_token) < 16 THEN RETURN false; END IF;
  SELECT id INTO v_id FROM public.background_check_requests
   WHERE consent_token = _token AND status IN ('requested', 'consent_sent');
  IF v_id IS NULL THEN RETURN false; END IF;

  UPDATE public.background_check_requests
     SET status = 'consent_signed',
         consent_signed_at = now(),
         consent_submission_id = _submission_id
   WHERE id = v_id;

  INSERT INTO public.background_check_request_events (request_id, to_status, source, note)
  VALUES (v_id, 'consent_signed', 'consent', 'Consent signed through the form');
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.attach_background_check_consent(text, uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Do not let a request pretend to be a clearance.
-- ---------------------------------------------------------------------------
-- Belt and braces for the one rule that matters. `background_checks` is what
-- the volunteer-signup trigger consults; this table is not, and must never be
-- mistaken for it. The comment is the documentation a future change will read.
COMMENT ON TABLE public.background_check_requests IS
  'The workflow of ORDERING a background check. Never consulted when deciding '
  'whether somebody may serve — that is background_checks, written only when a '
  'result is recorded. Opening a request grants nothing.';

-- ---------------------------------------------------------------------------
-- 7. The inbound webhook's shared secret is a credential.
-- ---------------------------------------------------------------------------
-- Anyone holding it can post a screening result, so it belongs with the other
-- integration credentials: owner-visible, not readable by a plain admin from a
-- browser. This WIDENS the existing lock; it relaxes nothing.
CREATE OR REPLACE FUNCTION public.is_secret_setting_key(_key text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT _key LIKE 'twilio.%'
      OR _key LIKE 'resend.%'
      OR _key LIKE 'stripe.%'
      OR _key LIKE 'llm.%'
      OR _key = 'background_check.webhook_secret'
$$;
