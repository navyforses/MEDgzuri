-- Apply only to the new, empty Supabase project. No legacy users, billing or leads.
begin;
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'user' check(role in ('user','operator','admin')),
  full_name text, phone text, subscription_tier text not null default 'free',
  subscription_expires timestamptz, created_at timestamptz default now(), updated_at timestamptz default now()
);
alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated;
grant select(id,role,full_name) on public.profiles to authenticated;
create policy mg_own_profile on public.profiles for select to authenticated using (auth.uid()=id);
commit;
