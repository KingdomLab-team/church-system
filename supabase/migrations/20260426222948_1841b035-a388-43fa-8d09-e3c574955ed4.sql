create table public.email_messages (
  id uuid primary key default gen_random_uuid(),
  to_email text not null,
  to_name text,
  subject text not null,
  body_preview text not null,
  html text not null,
  status text not null check (status in ('sent','failed')),
  error_message text,
  resend_id text,
  sent_by uuid,
  created_at timestamptz not null default now()
);
alter table public.email_messages enable row level security;
create policy "Staff view email" on public.email_messages
  for select using (is_staff(auth.uid()));
create index email_messages_created_at_idx on public.email_messages (created_at desc);

create table public.email_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  subject text not null,
  html text not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.email_templates enable row level security;
create policy "Staff view templates" on public.email_templates
  for select using (is_staff(auth.uid()));
create policy "Staff manage templates" on public.email_templates
  for all using (is_staff(auth.uid())) with check (is_staff(auth.uid()));
create trigger email_templates_touch before update on public.email_templates
  for each row execute function public.touch_updated_at();

create table public.email_unsubscribes (
  email text primary key,
  token text not null unique,
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.email_unsubscribes enable row level security;
create policy "Staff view unsubs" on public.email_unsubscribes
  for select using (is_staff(auth.uid()));