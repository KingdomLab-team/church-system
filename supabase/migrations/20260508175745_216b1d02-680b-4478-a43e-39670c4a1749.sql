ALTER TABLE public.people
  ADD COLUMN IF NOT EXISTS categories public.person_category[] NOT NULL DEFAULT '{}';

UPDATE public.people
  SET categories = ARRAY[category]::public.person_category[]
  WHERE categories IS NULL OR array_length(categories, 1) IS NULL;

CREATE INDEX IF NOT EXISTS people_categories_gin ON public.people USING GIN (categories);