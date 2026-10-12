-- Planning Center importer: idempotency keys and run history.
--
-- Every imported record remembers where it came from (source_system +
-- source_id), so running the same export twice updates instead of
-- duplicating. Bulk imports must not behave like live events: they do not
-- open workflow cards and imported check-ins do not count as a "first"
-- check-in.

ALTER TABLE public.contacts          ADD COLUMN IF NOT EXISTS source_system text, ADD COLUMN IF NOT EXISTS source_id text;
ALTER TABLE public.households        ADD COLUMN IF NOT EXISTS source_system text, ADD COLUMN IF NOT EXISTS source_id text;
ALTER TABLE public.household_members ADD COLUMN IF NOT EXISTS source_system text, ADD COLUMN IF NOT EXISTS source_id text;
ALTER TABLE public.groups            ADD COLUMN IF NOT EXISTS source_system text, ADD COLUMN IF NOT EXISTS source_id text;
ALTER TABLE public.donations         ADD COLUMN IF NOT EXISTS source_system text, ADD COLUMN IF NOT EXISTS source_id text;
ALTER TABLE public.checkin_sessions  ADD COLUMN IF NOT EXISTS source_system text, ADD COLUMN IF NOT EXISTS source_id text,
                                     ADD COLUMN IF NOT EXISTS imported boolean NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS uq_contacts_source          ON public.contacts(source_system, source_id)          WHERE source_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_households_source        ON public.households(source_system, source_id)        WHERE source_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_household_members_source ON public.household_members(source_system, source_id) WHERE source_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_groups_source            ON public.groups(source_system, source_id)            WHERE source_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_donations_source         ON public.donations(source_system, source_id)         WHERE source_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_checkin_sessions_source  ON public.checkin_sessions(source_system, source_id)  WHERE source_id IS NOT NULL;

-- Run history: what was imported, when, by whom, and the per-row error report.
CREATE TABLE IF NOT EXISTS public.import_runs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_system text NOT NULL DEFAULT 'pco',
  kind          text NOT NULL CHECK (kind IN ('people','households','groups','group_members','giving','checkins')),
  file_name     text,
  dry_run       boolean NOT NULL DEFAULT false,
  row_count     integer NOT NULL DEFAULT 0,
  created_count integer NOT NULL DEFAULT 0,
  updated_count integer NOT NULL DEFAULT 0,
  skipped_count integer NOT NULL DEFAULT 0,
  error_count   integer NOT NULL DEFAULT 0,
  errors        jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{row, reason}]
  started_by    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.import_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read import runs" ON public.import_runs
  FOR SELECT USING (public.has_role(auth.uid(), 'admin'));
REVOKE ALL ON public.import_runs FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.import_runs FROM authenticated;

-- Bulk imports are not events: no follow-up cards for imported contacts.
CREATE OR REPLACE FUNCTION public.workflow_on_contact_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.source IN ('csv_import', 'pco_import') OR NEW.source_system IS NOT NULL THEN
    RETURN NEW;
  END IF;
  PERFORM public.workflow_start_cards('new_contact', NEW.id);
  IF NEW.source = 'connect_card' THEN
    PERFORM public.workflow_start_cards('connect_card', NEW.id);
  END IF;
  RETURN NEW;
END $$;

-- Imported check-in history is history, not a first-time visit.
CREATE OR REPLACE FUNCTION public.workflow_on_first_checkin()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  adult record;
  cid uuid;
BEGIN
  IF NEW.imported THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM public.checkin_sessions WHERE child_id = NEW.child_id AND id <> NEW.id) THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.workflows WHERE active AND trigger_type = 'first_checkin') THEN
    RETURN NEW;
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
    IF cid IS NULL AND adult.email IS NOT NULL THEN
      SELECT id INTO cid FROM public.contacts WHERE lower(email) = lower(adult.email) ORDER BY created_at LIMIT 1;
    END IF;
  END IF;
  PERFORM public.workflow_start_cards('first_checkin', cid);
  RETURN NEW;
END $$;

-- Imported gifts still sync to contacts (that is how a donor gets a CRM
-- record), but the giving importer sets contact_id itself, so nothing else.
