create table public.sms_messages (
  id uuid primary key default gen_random_uuid(),
  to_phone text not null,
  to_name text,
  body text not null,
  status text not null check (status in ('sent','failed')),
  error_message text,
  twilio_sid text,
  sent_by uuid,
  created_at timestamptz not null default now()
);

alter table public.sms_messages enable row level security;

create policy "Staff view sms" on public.sms_messages
  for select using (public.is_staff(auth.uid()));

create index sms_messages_created_at_idx on public.sms_messages (created_at desc);