-- Sermon Content. Stores the repurposed "content pack" generated from a sermon
-- transcript: a blog post, social captions, and a small-group discussion guide.
-- Gated by the `sermonContent` feature flag in the app.
-- Reuses the existing sermon_notes_status enum (pending/processing/ready/failed).

CREATE TABLE public.sermon_content (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sermon_id uuid NOT NULL UNIQUE REFERENCES public.sermons(id) ON DELETE CASCADE,
  blog_markdown text,
  /** { "facebook": "...", "instagram": "...", "x": "..." } */
  social_posts jsonb NOT NULL DEFAULT '{}'::jsonb,
  discussion_guide_markdown text,
  generation_status public.sermon_notes_status NOT NULL DEFAULT 'pending',
  error_message text,
  model_used text,
  transcript_source text,
  manually_edited boolean NOT NULL DEFAULT false,
  generated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX sermon_content_sermon_idx ON public.sermon_content(sermon_id);

ALTER TABLE public.sermon_content ENABLE ROW LEVEL SECURITY;

-- Public can read a blog post once it's ready (lets us surface a blog later);
-- staff manage everything.
CREATE POLICY "Public read ready sermon_content" ON public.sermon_content
  FOR SELECT USING (generation_status = 'ready' OR public.is_staff(auth.uid()));
CREATE POLICY "Staff insert sermon_content" ON public.sermon_content
  FOR INSERT WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Staff update sermon_content" ON public.sermon_content
  FOR UPDATE USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Staff delete sermon_content" ON public.sermon_content
  FOR DELETE USING (public.is_staff(auth.uid()));

CREATE TRIGGER touch_sermon_content BEFORE UPDATE ON public.sermon_content
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
