create table public.app_settings (
  key text primary key,
  value text,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

alter table public.app_settings enable row level security;

create policy "Admins read settings" on public.app_settings
  for select using (public.has_role(auth.uid(), 'admin'));

create policy "Admins insert settings" on public.app_settings
  for insert with check (public.has_role(auth.uid(), 'admin'));

create policy "Admins update settings" on public.app_settings
  for update using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));

create policy "Admins delete settings" on public.app_settings
  for delete using (public.has_role(auth.uid(), 'admin'));

create trigger app_settings_touch
  before update on public.app_settings
  for each row execute function public.touch_updated_at();