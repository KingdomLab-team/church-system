
CREATE TYPE public.event_recurrence AS ENUM ('none','daily','weekly','monthly_nth_weekday');

CREATE TABLE public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  location text,
  starts_at timestamptz NOT NULL,
  duration_minutes integer NOT NULL DEFAULT 60,
  recurrence public.event_recurrence NOT NULL DEFAULT 'none',
  recurrence_until date,
  recurrence_count integer,
  is_service boolean NOT NULL DEFAULT false,
  published boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.event_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  occurrence_date date NOT NULL,
  cancelled boolean NOT NULL DEFAULT false,
  title text,
  description text,
  location text,
  starts_at timestamptz,
  duration_minutes integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, occurrence_date)
);

CREATE INDEX events_starts_at_idx ON public.events (starts_at);
CREATE INDEX event_overrides_event_id_idx ON public.event_overrides (event_id);

ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_overrides ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read published events" ON public.events
  FOR SELECT USING (published = true);
CREATE POLICY "Staff read all events" ON public.events
  FOR SELECT USING (public.is_staff(auth.uid()));
CREATE POLICY "Staff insert events" ON public.events
  FOR INSERT WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Staff update events" ON public.events
  FOR UPDATE USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Staff delete events" ON public.events
  FOR DELETE USING (public.is_staff(auth.uid()));

CREATE POLICY "Public read overrides" ON public.event_overrides
  FOR SELECT USING (true);
CREATE POLICY "Staff insert overrides" ON public.event_overrides
  FOR INSERT WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Staff update overrides" ON public.event_overrides
  FOR UPDATE USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Staff delete overrides" ON public.event_overrides
  FOR DELETE USING (public.is_staff(auth.uid()));

CREATE TRIGGER events_touch BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER event_overrides_touch BEFORE UPDATE ON public.event_overrides
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
