ALTER TYPE public.program_kind ADD VALUE IF NOT EXISTS 'sunday_school';
ALTER TABLE public.programs ADD COLUMN IF NOT EXISTS audience text;