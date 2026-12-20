-- Run in Supabase SQL Editor. This creates profiles and employee records with RLS.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  role text not null default 'employee' check (role in ('admin','employee')),
  must_change_password boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.employees (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  full_name text not null,
  department text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.employees enable row level security;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, role, must_change_password)
  values (
    new.id,
    new.email,
    case when lower(new.email) = lower('Muhammed.talaat6988@gmail.com') then 'admin' else 'employee' end,
    true
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  );
$$;

drop policy if exists "Users can read own profile" on public.profiles;
create policy "Users can read own profile" on public.profiles
for select to authenticated using (id = (select auth.uid()) or public.is_admin());

drop policy if exists "Users can update own password flag" on public.profiles;
create policy "Users can update own password flag" on public.profiles
for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists "Admins manage employee records" on public.employees;
create policy "Admins manage employee records" on public.employees
for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Employees read own linked record" on public.employees;
create policy "Employees read own linked record" on public.employees
for select to authenticated using (auth_user_id = (select auth.uid()));

grant select on public.profiles to authenticated;
revoke update on public.profiles from authenticated;
grant update (must_change_password) on public.profiles to authenticated;
grant select, insert, update, delete on public.employees to authenticated;