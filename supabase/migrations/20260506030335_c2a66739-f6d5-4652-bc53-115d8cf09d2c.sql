
CREATE UNIQUE INDEX IF NOT EXISTS tags_name_lower_unique ON public.tags (lower(name));

CREATE TABLE public.friend_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inviter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  first_name text NOT NULL,
  last_name text NOT NULL,
  status text NOT NULL DEFAULT 'sent',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX friend_invites_inviter_idx ON public.friend_invites (inviter_id, created_at DESC);
CREATE INDEX friend_invites_email_idx ON public.friend_invites (lower(email));

ALTER TABLE public.friend_invites ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own friend invites"
  ON public.friend_invites FOR SELECT TO authenticated
  USING (inviter_id = auth.uid());

CREATE POLICY "Staff view all friend invites"
  ON public.friend_invites FOR SELECT
  USING (public.is_staff(auth.uid()));
