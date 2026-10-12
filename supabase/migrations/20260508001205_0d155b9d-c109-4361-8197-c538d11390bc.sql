ALTER TABLE public.children DROP CONSTRAINT IF EXISTS children_gender_check;
UPDATE public.children SET gender = NULL WHERE gender = 'other';
ALTER TABLE public.children ADD CONSTRAINT children_gender_check CHECK (gender IS NULL OR gender IN ('male','female'));