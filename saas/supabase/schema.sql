-- ============================================================================
-- NewOpening Radar SaaS — Supabase Schema, Trigger & Row Level Security
-- Paste and execute in Supabase SQL Editor
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  subscription_status text not null default 'free'
    check (subscription_status in ('free', 'active', 'past_due', 'cancelled', 'expired')),
  lemonsqueezy_customer_id text,
  lemonsqueezy_subscription_id text,
  customer_portal_url text,
  created_at timestamptz not null default now()
);

create index if not exists idx_profiles_ls_subscription_id
  on public.profiles (lemonsqueezy_subscription_id)
  where lemonsqueezy_subscription_id is not null;

create index if not exists idx_profiles_ls_customer_id
  on public.profiles (lemonsqueezy_customer_id)
  where lemonsqueezy_customer_id is not null;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Idempotent backfill for any users created before running this schema
insert into public.profiles (id, full_name)
select
  id,
  nullif(trim(coalesce(raw_user_meta_data ->> 'full_name', '')), '')
from auth.users
on conflict (id) do nothing;

-- 2. saved_radars
create table if not exists public.saved_radars (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  city text not null,
  category text,
  radius_km integer not null default 5
    check (radius_km > 0 and radius_km <= 250),
  alerts_enabled boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_saved_radars_user_created
  on public.saved_radars (user_id, created_at desc);

-- 3. saved_places
create table if not exists public.saved_places (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  place_external_id text,
  place_name text not null,
  address text,
  category text,
  status text not null default 'new'
    check (status in ('new', 'contacted', 'visited', 'ignored')),
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_saved_places_user_created
  on public.saved_places (user_id, created_at desc);

-- Non-partial unique index so Supabase PostgREST upsert(onConflict: 'user_id,place_external_id') works
-- (PostgreSQL naturally allows multiple NULL place_external_id rows under a standard UNIQUE index)
drop index if exists public.idx_saved_places_user_external_unique;
create unique index idx_saved_places_user_external_unique
  on public.saved_places (user_id, place_external_id);

-- 4. Row Level Security & Column-Level Hardening
alter table public.profiles enable row level security;
alter table public.saved_radars enable row level security;
alter table public.saved_places enable row level security;

revoke all on public.profiles from anon;
revoke all on public.saved_radars from anon;
revoke all on public.saved_places from anon;

-- Authenticated users may only update full_name; billing columns are service_role only
revoke update on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;

grant select, insert, update, delete on public.saved_radars to authenticated;
grant select, insert, update, delete on public.saved_places to authenticated;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select to authenticated
  using (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "saved_radars_select_own" on public.saved_radars;
create policy "saved_radars_select_own"
  on public.saved_radars for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "saved_radars_insert_own" on public.saved_radars;
create policy "saved_radars_insert_own"
  on public.saved_radars for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "saved_radars_update_own" on public.saved_radars;
create policy "saved_radars_update_own"
  on public.saved_radars for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "saved_radars_delete_own" on public.saved_radars;
create policy "saved_radars_delete_own"
  on public.saved_radars for delete to authenticated
  using (auth.uid() = user_id);

drop policy if exists "saved_places_select_own" on public.saved_places;
create policy "saved_places_select_own"
  on public.saved_places for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "saved_places_insert_own" on public.saved_places;
create policy "saved_places_insert_own"
  on public.saved_places for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "saved_places_update_own" on public.saved_places;
create policy "saved_places_update_own"
  on public.saved_places for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "saved_places_delete_own" on public.saved_places;
create policy "saved_places_delete_own"
  on public.saved_places for delete to authenticated
  using (auth.uid() = user_id);
