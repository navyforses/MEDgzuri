begin;
create schema if not exists mg;
-- Direct profile updates without the Python service.
alter table public.profiles add column if not exists preferences jsonb default '{}'::jsonb;
revoke all on schema mg from public, anon, authenticated;
do $$ begin
 if not exists(select from pg_roles where rolname='mg_worker') then create role mg_worker nologin; end if;
 if not exists(select from pg_roles where rolname='mg_reader') then create role mg_reader nologin; end if;
end $$;
do $$ begin
 if not exists(select from pg_roles where rolname='mg_staff') then create role mg_staff nologin; end if;
end $$;
create table if not exists mg.sources(
 source_id text primary key, owner_name text not null, url text unique not null,
 country text not null, kind text not null, cadence text default 'daily',
 enabled boolean default false, last_success timestamptz, health text default 'Needs recheck',
 rules jsonb not null default '{}');
insert into mg.sources(source_id,owner_name,url,country,kind,enabled) values
 ('ctg','NIH / NLM','https://clinicaltrials.gov/api/v2/studies','US','trial',true),
 ('ctis','EMA','https://trialmap.ema.europa.eu/','EU','trial',false)
on conflict do nothing;
create table if not exists mg.records(
 id text primary key, source_id text references mg.sources not null, original_url text unique not null,
 source_status text not null, source_updated_at timestamptz, first_seen_at timestamptz default now(),
 last_checked_at timestamptz default now(), published_at timestamptz, expires_at timestamptz,
 verification_status text check(verification_status in ('Pending review','Verified','Published','Needs recheck','Closed/Archived')) not null,
 original jsonb not null, ka jsonb, content_hash text not null, revision int default 1, issue text);
create table if not exists mg.queue(
 record_id text references mg.records, revision int, message text not null,
 result text default 'queued', post_id text unique, attempted_at timestamptz, posted_at timestamptz, error text,
 primary key(record_id,revision));
create table if not exists mg.settings(
 singleton boolean primary key default true check(singleton), enabled boolean default false,
 auto_sources text[] default '{}', facebook boolean default false, daily_max int default 1 check(daily_max between 0 and 10));
insert into mg.settings default values on conflict do nothing;
create table if not exists mg.requests(
 id bigint generated always as identity primary key, record_id text references mg.records not null,
 email text not null, consent_at timestamptz default now(), erase_after timestamptz default now()+interval '30 days',
 stage int default 0 check(stage between 0 and 5), unique(email,record_id));
create or replace view mg.published as
 select id,source_id,original_url,source_status,source_updated_at,last_checked_at,published_at,expires_at,original,ka,revision
 from mg.records where verification_status='Published' and ka is not null
 and source_status in ('OPEN','RECRUITING') and (expires_at is null or expires_at>now())
 and last_checked_at>now()-interval '72 hours';
alter table mg.requests enable row level security;
alter table mg.records enable row level security;
drop policy if exists worker_records on mg.records;
create policy worker_records on mg.records to mg_worker using(true) with check(true);
grant usage on schema mg to mg_reader,mg_worker,mg_staff;
grant select,insert,update on mg.records,mg.queue,mg.sources,mg.settings,mg.requests to mg_staff;
grant select on mg.published to mg_staff;
grant usage on all sequences in schema mg to mg_staff;
drop policy if exists staff_records on mg.records;
create policy staff_records on mg.records to mg_staff using(true) with check(true);
drop policy if exists staff_requests on mg.requests;
create policy staff_requests on mg.requests to mg_staff using(erase_after>now()) with check(erase_after>now());
grant select on mg.published to mg_reader,mg_worker;
grant select,insert,update on mg.records,mg.queue,mg.sources to mg_worker;
grant select on mg.settings to mg_worker;
-- Block self-assigned privileges even if an old table-level UPDATE grant remains.
create or replace function mg.guard_profile() returns trigger language plpgsql as $$
begin
 if current_user in ('authenticated','anon') and
 (new.role is distinct from old.role or new.subscription_tier is distinct from old.subscription_tier
 or new.subscription_expires is distinct from old.subscription_expires) then
 raise exception 'protected profile'; end if;
 return new;
end $$;
drop trigger if exists mg_guard on public.profiles;
create trigger mg_guard before update on public.profiles for each row execute function mg.guard_profile();


insert into mg.sources(source_id,owner_name,url,country,kind,enabled) values
 ('hw-cll','HealthWell Foundation','https://www.healthwellfoundation.org/fund/chronic-lymphocytic-leukemia/','US','charity',true),
 ('medicaid','CMS','https://www.medicaid.gov/medicaid/eligibility/index.html','US','government',false),
 ('paf','Patient Advocate Foundation','https://www.patientadvocate.org/connect-with-services/financial-aid-funds/','US','association',false),
 ('mayo','Mayo Clinic','https://www.mayoclinic.org/forms/financial-assistance-application','US','clinic',false)
on conflict do nothing;
commit;
