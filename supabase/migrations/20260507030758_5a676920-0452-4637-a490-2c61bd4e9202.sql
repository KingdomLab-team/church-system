ALTER TABLE public.sermon_notes
  ADD CONSTRAINT sermon_notes_sermon_fk
  FOREIGN KEY (sermon_id) REFERENCES public.sermons(id) ON DELETE CASCADE;