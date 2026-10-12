ALTER TABLE public.contacts DROP CONSTRAINT contacts_created_by_fkey;
ALTER TABLE public.contacts ADD CONSTRAINT contacts_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.contact_activity DROP CONSTRAINT contact_activity_created_by_fkey;
ALTER TABLE public.contact_activity ADD CONSTRAINT contact_activity_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;