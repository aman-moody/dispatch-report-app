-- Dispatch Report App: database setup.
-- Run this once in Supabase: SQL Editor -> New query -> paste -> Run.
-- One daily report per day. Weekly and monthly reports are calculated in the app
-- from the daily reports, so only their written text and approval status are stored.

-- People and roles ---------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  email text,
  full_name text,
  role text not null default 'dispatcher' check (role in ('dispatcher','head','admin')),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

-- Daily reports ------------------------------------------------------------
create table if not exists public.daily_reports (
  report_date date primary key,
  status text not null default 'submitted' check (status in ('submitted','approved')),
  submitted_by uuid references public.profiles(id),
  dispatcher_name text,
  data jsonb not null,          -- every field of the daily form
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Written text the Head of Dispatch edits (summaries, plans, conclusions)
create table if not exists public.notes (
  key text primary key,          -- e.g. w-2026-10-W2-plan, m-2026-10-summary, d-2026-10-14-conclusion
  html text not null,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

-- Approval of weekly ('2026-10-W2') and monthly ('2026-10') reports
create table if not exists public.period_status (
  key text primary key,
  status text not null check (status in ('draft','approved')),
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

-- Company settings (one row)
create table if not exists public.app_settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null
);
insert into public.app_settings (id, data) values (1, '{
  "company":"MOFAT Company Limited","dept":"Operations","fleet":85,"pool":192,
  "head":"","headTitle":"Head of Dispatch Team",
  "routes":[{"code":"202","name":"Mbagala – Gerezani"},{"code":"201","name":"Mbagala – Kivukoni"},{"code":"204","name":"Mbagala – Ilala Boma"}]
}') on conflict (id) do nothing;

-- Latest licence register result (one row)
create table if not exists public.licence_register (
  id int primary key default 1 check (id = 1),
  data jsonb not null,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

-- Access rules ---------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.daily_reports enable row level security;
alter table public.notes enable row level security;
alter table public.period_status enable row level security;
alter table public.app_settings enable row level security;
alter table public.licence_register enable row level security;

-- Everyone signed in can read
create policy "read profiles" on public.profiles for select to authenticated using (true);
create policy "read reports" on public.daily_reports for select to authenticated using (true);
create policy "read notes" on public.notes for select to authenticated using (true);
create policy "read period status" on public.period_status for select to authenticated using (true);
create policy "read settings" on public.app_settings for select to authenticated using (true);
create policy "read licences" on public.licence_register for select to authenticated using (true);

-- Only admins change roles and settings
create policy "admin edits profiles" on public.profiles for update to authenticated
  using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy "admin edits settings" on public.app_settings for update to authenticated
  using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

-- Dispatchers submit as themselves; they can correct a report until it is approved.
-- Head of Dispatch and admins can change or approve any report.
create policy "submit report" on public.daily_reports for insert to authenticated
  with check ((submitted_by = auth.uid() and status = 'submitted') or public.my_role() in ('head','admin'));
create policy "edit report" on public.daily_reports for update to authenticated
  using ((submitted_by = auth.uid() and status = 'submitted') or public.my_role() in ('head','admin'))
  with check ((submitted_by = auth.uid() and status = 'submitted') or public.my_role() in ('head','admin'));
create policy "delete report" on public.daily_reports for delete to authenticated
  using (public.my_role() in ('head','admin'));

-- Report text and approvals: Head of Dispatch and admins
create policy "write notes" on public.notes for all to authenticated
  using (public.my_role() in ('head','admin')) with check (public.my_role() in ('head','admin'));
create policy "write period status" on public.period_status for all to authenticated
  using (public.my_role() in ('head','admin')) with check (public.my_role() in ('head','admin'));

-- Anyone signed in can upload a new licence register
create policy "write licences" on public.licence_register for all to authenticated
  using (true) with check (true);
