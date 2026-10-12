-- Workflows: linear follow-up pipelines so a first-time visitor never falls
-- through the cracks. Deliberately simple: ordered steps, each with an
-- assignee (a person or a role) and a due-after interval. No branching.
--
-- Cards are opened by database triggers on the existing creation paths, so
-- every way a record can be created (connect card from the website, CSV
-- import, form submission, admin "Add contact", SMS webhook, first check-in,
-- sign-up with membership interest) starts the right workflow without
-- polling and without every caller remembering to do it.
--
-- Access: staff only (admin / leader). Members and anon see nothing.

CREATE TABLE IF NOT EXISTS public.workflows (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name            text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  description     text,
  trigger_type    text NOT NULL DEFAULT 'manual' CHECK (trigger_type IN (
                    'manual','new_contact','connect_card','form_submission','first_checkin','membership_request')),
  trigger_form_id uuid REFERENCES public.forms(id) ON DELETE SET NULL,   -- form_submission only; null = any form
  active          boolean NOT NULL DEFAULT true,
  created_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.workflow_steps (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id      uuid NOT NULL REFERENCES public.workflows(id) ON DELETE CASCADE,
  name             text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  sort_order       integer NOT NULL DEFAULT 0,
  assignee_role    text CHECK (assignee_role IS NULL OR assignee_role IN ('admin','leader')),
  assignee_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  due_after_days   integer NOT NULL DEFAULT 2 CHECK (due_after_days BETWEEN 0 AND 365),
  instructions     text,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_workflow_steps_workflow ON public.workflow_steps(workflow_id, sort_order);

CREATE TABLE IF NOT EXISTS public.workflow_cards (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id          uuid NOT NULL REFERENCES public.workflows(id) ON DELETE CASCADE,
  contact_id           uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  current_step_id      uuid REFERENCES public.workflow_steps(id) ON DELETE SET NULL,
  assignee_user_id     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  assignee_role        text CHECK (assignee_role IS NULL OR assignee_role IN ('admin','leader')),
  status               text NOT NULL DEFAULT 'open' CHECK (status IN ('open','snoozed','completed','removed')),
  due_at               timestamptz,
  snoozed_until        timestamptz,
  notes                text,
  history              jsonb NOT NULL DEFAULT '[]'::jsonb,
  source               text,                    -- which trigger opened it
  assignee_notified_at timestamptz,
  overdue_notified_at  timestamptz,
  completed_at         timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
-- One live card per person per workflow.
CREATE UNIQUE INDEX IF NOT EXISTS uq_workflow_cards_live
  ON public.workflow_cards(workflow_id, contact_id) WHERE status IN ('open','snoozed');
CREATE INDEX IF NOT EXISTS idx_workflow_cards_assignee ON public.workflow_cards(assignee_user_id) WHERE status IN ('open','snoozed');
CREATE INDEX IF NOT EXISTS idx_workflow_cards_due ON public.workflow_cards(due_at) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS idx_workflow_cards_contact ON public.workflow_cards(contact_id);

DROP TRIGGER IF EXISTS touch_workflows ON public.workflows;
CREATE TRIGGER touch_workflows BEFORE UPDATE ON public.workflows
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
DROP TRIGGER IF EXISTS touch_workflow_cards ON public.workflow_cards;
CREATE TRIGGER touch_workflow_cards BEFORE UPDATE ON public.workflow_cards
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Card creation
-- ---------------------------------------------------------------------------
-- Open a card on every active workflow listening for `_trigger`, at the first
-- step, unless the person already has a live card on that workflow.
CREATE OR REPLACE FUNCTION public.workflow_start_cards(_trigger text, _contact_id uuid, _form_id uuid DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  w record;
  s record;
  n integer := 0;
BEGIN
  IF _contact_id IS NULL THEN RETURN 0; END IF;
  FOR w IN
    SELECT id FROM public.workflows
    WHERE active AND trigger_type = _trigger
      AND (trigger_type <> 'form_submission' OR trigger_form_id IS NULL OR trigger_form_id = _form_id)
  LOOP
    SELECT id, assignee_user_id, assignee_role, due_after_days INTO s
    FROM public.workflow_steps WHERE workflow_id = w.id ORDER BY sort_order, created_at LIMIT 1;
    IF s.id IS NULL THEN CONTINUE; END IF;   -- a workflow with no steps cannot hold cards
    INSERT INTO public.workflow_cards (workflow_id, contact_id, current_step_id, assignee_user_id, assignee_role, due_at, source, history)
    VALUES (
      w.id, _contact_id, s.id, s.assignee_user_id, s.assignee_role,
      now() + make_interval(days => s.due_after_days), _trigger,
      jsonb_build_array(jsonb_build_object('at', now(), 'type', 'created', 'source', _trigger))
    )
    ON CONFLICT DO NOTHING;
    IF FOUND THEN n := n + 1; END IF;
  END LOOP;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.workflow_start_cards(text, uuid, uuid) FROM PUBLIC, anon, authenticated;

-- The CRM contact for a profile (matched by email, as everywhere else).
CREATE OR REPLACE FUNCTION public.contact_id_for_profile(_profile_id uuid)
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT c.id FROM public.profiles p
  JOIN public.contacts c ON c.email IS NOT NULL AND p.email IS NOT NULL AND lower(c.email) = lower(p.email)
  WHERE p.id = _profile_id
  ORDER BY c.created_at LIMIT 1
$$;
REVOKE EXECUTE ON FUNCTION public.contact_id_for_profile(uuid) FROM PUBLIC, anon, authenticated;

-- 1. New contact (every creation path) + connect card.
CREATE OR REPLACE FUNCTION public.workflow_on_contact_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.workflow_start_cards('new_contact', NEW.id);
  IF NEW.source = 'connect_card' THEN
    PERFORM public.workflow_start_cards('connect_card', NEW.id);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS workflow_on_contact_insert ON public.contacts;
CREATE TRIGGER workflow_on_contact_insert AFTER INSERT ON public.contacts
  FOR EACH ROW EXECUTE FUNCTION public.workflow_on_contact_insert();

-- 2. Membership request (created by the sign-up trigger or in-app).
CREATE OR REPLACE FUNCTION public.workflow_on_membership_request()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.workflow_start_cards('membership_request', public.contact_id_for_profile(NEW.user_id));
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS workflow_on_membership_request ON public.membership_requests;
CREATE TRIGGER workflow_on_membership_request AFTER INSERT ON public.membership_requests
  FOR EACH ROW EXECUTE FUNCTION public.workflow_on_membership_request();

-- 3. Form submission (the submit server function fills contact_id when the
--    form maps to a contact; otherwise fall back to the signed-in submitter).
CREATE OR REPLACE FUNCTION public.workflow_on_form_submission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid;
BEGIN
  cid := COALESCE(NEW.contact_id, public.contact_id_for_profile(NEW.submitted_by));
  PERFORM public.workflow_start_cards('form_submission', cid, NEW.form_id);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS workflow_on_form_submission ON public.form_submissions;
CREATE TRIGGER workflow_on_form_submission AFTER INSERT ON public.form_submissions
  FOR EACH ROW EXECUTE FUNCTION public.workflow_on_form_submission();

-- 4. First-time check-in: the child's household's primary adult is the
--    person to follow up with. Their contact is found by profile or email,
--    or created from the household record so the card has someone to call.
CREATE OR REPLACE FUNCTION public.workflow_on_first_checkin()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  adult record;
  cid uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.checkin_sessions WHERE child_id = NEW.child_id AND id <> NEW.id) THEN
    RETURN NEW;   -- not their first time
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.workflows WHERE active AND trigger_type = 'first_checkin') THEN
    RETURN NEW;   -- nothing listening; skip the lookups
  END IF;
  SELECT hm.first_name, hm.last_name, hm.email, hm.phone, hm.profile_id INTO adult
  FROM public.household_members child
  JOIN public.household_members hm ON hm.household_id = child.household_id AND hm.member_kind = 'adult'
  WHERE child.id = NEW.child_id
  ORDER BY hm.is_primary DESC, hm.created_at
  LIMIT 1;
  IF adult IS NULL THEN RETURN NEW; END IF;
  IF adult.profile_id IS NOT NULL THEN cid := public.contact_id_for_profile(adult.profile_id); END IF;
  IF cid IS NULL AND adult.email IS NOT NULL THEN
    SELECT id INTO cid FROM public.contacts WHERE lower(email) = lower(adult.email) ORDER BY created_at LIMIT 1;
  END IF;
  IF cid IS NULL AND (adult.first_name IS NOT NULL OR adult.email IS NOT NULL) THEN
    INSERT INTO public.contacts (first_name, last_name, email, phone, contact_type, source)
    VALUES (COALESCE(adult.first_name, 'Parent'), adult.last_name, adult.email, adult.phone, 'visitor', 'checkin')
    RETURNING id INTO cid;
    IF cid IS NULL AND adult.email IS NOT NULL THEN   -- dedupe trigger merged it
      SELECT id INTO cid FROM public.contacts WHERE lower(email) = lower(adult.email) ORDER BY created_at LIMIT 1;
    END IF;
  END IF;
  PERFORM public.workflow_start_cards('first_checkin', cid);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS workflow_on_first_checkin ON public.checkin_sessions;
CREATE TRIGGER workflow_on_first_checkin AFTER INSERT ON public.checkin_sessions
  FOR EACH ROW EXECUTE FUNCTION public.workflow_on_first_checkin();

-- ---------------------------------------------------------------------------
-- RLS: staff only
-- ---------------------------------------------------------------------------
ALTER TABLE public.workflows      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workflow_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workflow_cards ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff manage workflows" ON public.workflows
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Staff manage workflow steps" ON public.workflow_steps
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Staff manage workflow cards" ON public.workflow_cards
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

REVOKE ALL ON public.workflows, public.workflow_steps, public.workflow_cards FROM anon;
