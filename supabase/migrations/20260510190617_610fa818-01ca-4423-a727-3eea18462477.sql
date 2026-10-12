-- Add retreat support and registration fields to events
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS event_type text NOT NULL DEFAULT 'event',
  ADD COLUMN IF NOT EXISTS ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS all_day boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS registration_mode text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS registration_deadline timestamptz,
  ADD COLUMN IF NOT EXISTS registration_url text;

ALTER TABLE public.events
  DROP CONSTRAINT IF EXISTS events_event_type_check;
ALTER TABLE public.events
  ADD CONSTRAINT events_event_type_check CHECK (event_type IN ('event','service','retreat'));

ALTER TABLE public.events
  DROP CONSTRAINT IF EXISTS events_registration_mode_check;
ALTER TABLE public.events
  ADD CONSTRAINT events_registration_mode_check CHECK (registration_mode IN ('none','rsvp','registration'));

-- Backfill event_type from is_service for existing rows
UPDATE public.events SET event_type = 'service' WHERE is_service = true AND event_type = 'event';