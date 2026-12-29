begin;
-- Apply after staging.sql and manual-publication.sql. Retain the live functions' ACLs and checks.
do $migration$
declare
  fn regprocedure;
  before_sql text;
  after_sql text;
  old_clause text := $old$source_status in ('OPEN','RECRUITING')$old$;
  policy text := $new$((source_id='ctg' and records.original->>'type'='INTERVENTIONAL'
      and source_status in ('RECRUITING','NOT_YET_RECRUITING','ACTIVE_NOT_RECRUITING','ENROLLING_BY_INVITATION'))
    or (source_id not in ('ctg','ctis') and id !~* '^NCT' and source_status='OPEN' and records.original?'apply'))$new$;
begin
  foreach fn in array array['public.mg_panel(jsonb)'::regprocedure,'public.mg_publish(text,integer)'::regprocedure] loop
    before_sql:=pg_get_functiondef(fn);
    after_sql:=replace(before_sql,old_clause,policy);
    if after_sql=before_sql and strpos(before_sql,policy)=0 then raise exception 'Unexpected policy in %',fn; end if;
    if after_sql<>before_sql then execute after_sql; end if;
  end loop;
  before_sql:=pg_get_functiondef('public.mg_check(text,jsonb)'::regprocedure);
  after_sql:=replace(before_sql,'last_checked_at nulls first limit 5','last_checked_at nulls first limit 9');
  if strpos(after_sql,'last_checked_at nulls first limit 9')=0 then raise exception 'Unexpected check limit'; end if;
  if after_sql<>before_sql then execute after_sql; end if;
  execute 'create or replace view mg.published as
    select id,source_id,original_url,source_status,source_updated_at,last_checked_at,published_at,expires_at,original,ka,revision
    from mg.records where verification_status=''Published'' and ka is not null and issue is null
    and (expires_at is null or expires_at>now()) and last_checked_at>now()-interval ''72 hours'' and '||policy;
end $migration$;
commit;
