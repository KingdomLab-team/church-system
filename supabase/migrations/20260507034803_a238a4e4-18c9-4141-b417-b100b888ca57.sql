
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS recurrence_rule jsonb;
ALTER TABLE public.programs ADD COLUMN IF NOT EXISTS recurrence_rule jsonb;
ALTER TABLE public.volunteer_opportunities ADD COLUMN IF NOT EXISTS recurrence_rule jsonb;
ALTER TABLE public.facility_reservations ADD COLUMN IF NOT EXISTS recurrence_rule jsonb;
