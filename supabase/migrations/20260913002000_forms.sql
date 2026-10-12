-- Form builder: church-defined forms (VBS signup, prayer request, volunteer
-- application, background-check consent, benevolence request) without a
-- developer ticket.
--
-- Field types reuse the custom-field vocabulary from
-- 20260913001000_custom_fields.sql so there is one type system, not two.
--
-- Access model:
--   * anon / members read forms that are not drafts (so a closed form can
--     explain that it is closed) and their fields. Nothing else.
--   * Submissions are NEVER inserted directly by the browser: the submitForm
--     server function validates, rate-limits and inserts with the service
--     role. There is deliberately no INSERT policy for anon or authenticated,
--     and no SELECT policy for anon, so anonymous submitters cannot read or
--     enumerate anything.
--   * A signed-in submitter can read their own submissions.
--   * Staff (admin / leader) manage forms, fields and submissions.

CREATE TABLE IF NOT EXISTS public.forms (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                  text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  title                 text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  description           text,
  status                text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','open','closed')),
  opens_at              timestamptz,
  closes_at             timestamptz,
  submission_limit      integer CHECK (submission_limit IS NULL OR submission_limit > 0),
  login_required        boolean NOT NULL DEFAULT false,
  notify_staff_user_ids uuid[] NOT NULL DEFAULT '{}',
  notify_emails         text[] NOT NULL DEFAULT '{}',
  confirmation_message  text,
  create_contact        boolean NOT NULL DEFAULT false,
  show_in_app           boolean NOT NULL DEFAULT true,
  created_by            uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_forms_status ON public.forms(status);

CREATE TABLE IF NOT EXISTS public.form_fields (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  form_id     uuid NOT NULL REFERENCES public.forms(id) ON DELETE CASCADE,
  key         text NOT NULL CHECK (key ~ '^[a-z][a-z0-9_]{0,63}$'),
  label       text NOT NULL CHECK (length(label) BETWEEN 1 AND 120),
  type        text NOT NULL CHECK (type IN (
                'text','long_text','number','date','single_select','multi_select',
                'checkbox','phone','email','url')),
  options     jsonb NOT NULL DEFAULT '[]'::jsonb,
  help_text   text,
  placeholder text,
  required    boolean NOT NULL DEFAULT false,
  sort_order  integer NOT NULL DEFAULT 0,
  -- Where this answer lands when the form creates/updates a contact:
  --   contact.first_name | contact.last_name | contact.email | contact.phone |
  --   contact.address | custom:<custom_field_definition id>
  map_to      text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (form_id, key)
);
CREATE INDEX IF NOT EXISTS idx_form_fields_form ON public.form_fields(form_id, sort_order);

CREATE TABLE IF NOT EXISTS public.form_submissions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  form_id       uuid NOT NULL REFERENCES public.forms(id) ON DELETE CASCADE,
  submitted_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,   -- null = anonymous
  contact_id    uuid,                                                     -- contact created/updated from mapped fields
  payload       jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_hash       text,                                                     -- sha256 prefix, for anonymous rate limiting only
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_form_submissions_form ON public.form_submissions(form_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_form_submissions_ip ON public.form_submissions(ip_hash, created_at DESC) WHERE ip_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_form_submissions_submitter ON public.form_submissions(submitted_by) WHERE submitted_by IS NOT NULL;

DROP TRIGGER IF EXISTS touch_forms ON public.forms;
CREATE TRIGGER touch_forms BEFORE UPDATE ON public.forms
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.forms            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.form_fields      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.form_submissions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Published forms are readable" ON public.forms
  FOR SELECT USING (status <> 'draft');
CREATE POLICY "Staff manage forms" ON public.forms
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

CREATE POLICY "Published form fields are readable" ON public.form_fields
  FOR SELECT USING (EXISTS (SELECT 1 FROM public.forms f WHERE f.id = form_id AND f.status <> 'draft'));
CREATE POLICY "Staff manage form fields" ON public.form_fields
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

CREATE POLICY "Staff read submissions" ON public.form_submissions
  FOR SELECT USING (public.is_staff(auth.uid()));
CREATE POLICY "Staff delete submissions" ON public.form_submissions
  FOR DELETE USING (public.is_staff(auth.uid()));
CREATE POLICY "Submitters read own submissions" ON public.form_submissions
  FOR SELECT TO authenticated USING (submitted_by = auth.uid());
-- No INSERT / UPDATE policies on purpose (see header).

-- Recipients that never leave the office: anon must not see who is notified.
REVOKE ALL ON public.forms FROM anon, authenticated;
GRANT SELECT (id, slug, title, description, status, opens_at, closes_at, submission_limit, login_required, confirmation_message, show_in_app, created_at, updated_at)
  ON public.forms TO anon, authenticated;
GRANT ALL ON public.forms TO authenticated;  -- staff writes still gated by the policy above
REVOKE ALL ON public.form_submissions FROM anon;
