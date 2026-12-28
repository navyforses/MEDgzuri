-- PUBLIC clients have no direct privileges on mg. Anonymous RPCs below never read contacts.
begin;
revoke all on all tables in schema mg from public, anon, authenticated;
create or replace function public.medgzuri_catalog()
returns setof mg.published
language sql stable security definer set search_path = ''
as $$ select * from mg.published order by published_at desc limit 200 $$;
revoke all on function public.medgzuri_catalog() from public,anon,authenticated;
grant execute on function public.medgzuri_catalog() to anon,authenticated;

-- Default off. Support is enabled separately after consent and retention review.
alter table mg.settings add column if not exists support_enabled boolean not null default false;
create or replace function public.medgzuri_support(record_code text,contact_email text,consent boolean)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if consent is not true or contact_email is null or length(contact_email)>254
      or contact_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
      or not exists(select from mg.settings where support_enabled)
      or not exists(select from mg.published where id=record_code) then return false; end if;
  perform pg_advisory_xact_lock(826408);
  if (select count(*) from mg.requests where consent_at>now()-interval '1 minute')>=15 then return false; end if;
  insert into mg.requests(record_id,email) values(record_code,lower(contact_email))
    on conflict do nothing;
  return true;
end $$;
revoke all on function public.medgzuri_support(text,text,boolean) from public,anon,authenticated;
grant execute on function public.medgzuri_support(text,text,boolean) to anon,authenticated;
alter table mg.sources enable row level security;
drop policy if exists sources_staff on mg.sources;
create policy sources_staff on mg.sources for all to mg_staff using (true) with check (true);
drop policy if exists sources_worker on mg.sources;
create policy sources_worker on mg.sources for all to mg_worker using (true) with check (true);
alter table mg.queue enable row level security;
drop policy if exists queue_staff on mg.queue;
create policy queue_staff on mg.queue for all to mg_staff using (true) with check (true);
drop policy if exists queue_worker on mg.queue;
create policy queue_worker on mg.queue for all to mg_worker using (true) with check (true);
alter table mg.settings enable row level security;
drop policy if exists settings_staff on mg.settings;
create policy settings_staff on mg.settings for all to mg_staff using (true) with check (true);
drop policy if exists settings_worker on mg.settings;
create policy settings_worker on mg.settings for select to mg_worker using (true);
notify pgrst, 'reload schema';
commit;
