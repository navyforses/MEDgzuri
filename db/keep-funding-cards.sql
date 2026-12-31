-- DRAFT, not applied. Needs the owner's approval and a backup of mg.records first.
-- The primary catalog drops funding cards at their deadline and 72 hours after the last check.
-- This keeps published funding cards. The site then shows that applications have closed or need checking.
-- Trials keep the current rule. mg.published and everything else that reads it stay unchanged.
--
-- Read first, change nothing: compare the live definitions with this branch, then see what would appear.
--   select pg_get_viewdef('mg.published'::regclass), pg_get_functiondef('public.medgzuri_catalog()'::regprocedure);
--   select count(*) from mg.published;
--   select id, expires_at, last_checked_at from mg.records r where verification_status='Published'
--    and ka is not null and issue is null and source_id not in ('ctg','ctis') and id !~* '^NCT'
--    and source_status='OPEN' and original?'apply' and not exists(select from mg.published p where p.id=r.id);
-- Stop if the last query lists cards that should stay hidden, or if the total passes 500.
begin;
create or replace function public.medgzuri_catalog()
returns setof mg.published
language sql stable security definer set search_path = ''
as $$
 select id,source_id,original_url,source_status,source_updated_at,last_checked_at,published_at,expires_at,original,ka,revision
 from (
  select p.* from mg.published p
  union
  select id,source_id,original_url,source_status,source_updated_at,last_checked_at,published_at,expires_at,original,ka,revision
  from mg.records
  where verification_status='Published' and ka is not null and issue is null
   and source_id not in ('ctg','ctis') and id !~* '^NCT' and source_status='OPEN' and original?'apply'
 ) cards
 order by published_at desc limit 500
$$;
-- NORD gives no closing date for these three, only "for current year" (read on 31 December 2026).
update mg.records set expires_at=null
where id in ('MG-NR-131','MG-NR-132','MG-NR-193') and expires_at='2027-01-01T00:00:00Z';
commit;
