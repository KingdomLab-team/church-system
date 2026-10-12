-- Notification recipients per trigger
CREATE TABLE IF NOT EXISTS public.notification_recipients (
  trigger_key text PRIMARY KEY,
  staff_user_ids uuid[] NOT NULL DEFAULT '{}',
  extra_emails text[] NOT NULL DEFAULT '{}',
  forward_to_office boolean NOT NULL DEFAULT false,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_by uuid
);

ALTER TABLE public.notification_recipients ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff read notification_recipients"
  ON public.notification_recipients FOR SELECT
  USING (public.is_staff(auth.uid()));

CREATE POLICY "Admins insert notification_recipients"
  ON public.notification_recipients FOR INSERT
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins update notification_recipients"
  ON public.notification_recipients FOR UPDATE
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins delete notification_recipients"
  ON public.notification_recipients FOR DELETE
  USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER trg_notification_recipients_touch
  BEFORE UPDATE ON public.notification_recipients
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();