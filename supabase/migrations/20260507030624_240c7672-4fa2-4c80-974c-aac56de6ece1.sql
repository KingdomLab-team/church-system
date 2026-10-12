
CREATE TYPE public.sermon_notes_status AS ENUM ('pending','processing','ready','failed');

CREATE TABLE public.sermon_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sermon_id uuid NOT NULL UNIQUE,
  transcript text,
  transcript_source text,
  theme text,
  summary text,
  key_scriptures text[] NOT NULL DEFAULT '{}',
  main_points jsonb NOT NULL DEFAULT '[]'::jsonb,
  application text,
  reflection_prompts text[] NOT NULL DEFAULT '{}',
  discussion_questions text[] NOT NULL DEFAULT '{}',
  notes_markdown text,
  generation_status public.sermon_notes_status NOT NULL DEFAULT 'pending',
  error_message text,
  model_used text,
  generated_at timestamptz,
  is_hidden boolean NOT NULL DEFAULT false,
  manually_edited boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX sermon_notes_sermon_idx ON public.sermon_notes(sermon_id);

ALTER TABLE public.sermon_notes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read ready notes" ON public.sermon_notes
  FOR SELECT USING (
    generation_status = 'ready'
    AND is_hidden = false
    AND EXISTS (SELECT 1 FROM public.sermons s WHERE s.id = sermon_id AND s.is_hidden = false)
  );

CREATE POLICY "Staff read all notes" ON public.sermon_notes
  FOR SELECT USING (public.is_staff(auth.uid()));

CREATE POLICY "Staff insert notes" ON public.sermon_notes
  FOR INSERT WITH CHECK (public.is_staff(auth.uid()));

CREATE POLICY "Staff update notes" ON public.sermon_notes
  FOR UPDATE USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

CREATE POLICY "Staff delete notes" ON public.sermon_notes
  FOR DELETE USING (public.is_staff(auth.uid()));

CREATE TRIGGER touch_sermon_notes BEFORE UPDATE ON public.sermon_notes
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
