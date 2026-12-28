begin;
create table if not exists mg.check_auth(singleton boolean primary key default true check(singleton), fingerprint text not null);
alter table mg.check_auth enable row level security;
revoke all on mg.check_auth from public,anon,authenticated,mg_worker,mg_staff;
alter table mg.sources add column if not exists last_attempt timestamptz;
create or replace function public.mg_check(secret text, report jsonb default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare src text; x jsonb; rec mg.records; idcode text; stamp text; result jsonb;
begin
 if not exists(select from mg.check_auth where fingerprint=encode(sha256(convert_to(secret,'UTF8')),'hex')) then raise exception 'denied'; end if;
 if not (select enabled from mg.settings) then return '{}'::jsonb; end if;
 if report is null then
   return jsonb_build_object('sources',array(select source_id from mg.sources where enabled and source_id in ('ctg','hw-cll')),
    'ids',array(select id from mg.records where source_id='ctg' and verification_status<>'Closed/Archived' order by (published_at is null),last_checked_at nulls first limit 5));
 end if;
 src:=report->>'source';
 if src not in ('ctg','hw-cll') or not exists(select from mg.sources where enabled and source_id=src) then raise exception 'invalid'; end if;
 perform pg_advisory_xact_lock(826407);
 if jsonb_array_length(report->'items')>10 or octet_length(report::text)>1000000 then raise exception 'size'; end if;
 for x in select value from jsonb_array_elements(report->'items') loop
   idcode:=x->>'id';
   if idcode is null or (src='ctg' and idcode !~ '^NCT[0-9]{8}$') or (src='hw-cll' and idcode<>'HW-CLL') then raise exception 'id'; end if;
   select * into rec from mg.records where id=idcode for update;
   if found and rec.source_id<>src then raise exception 'source'; end if;
   if not (x?'original') then
     update mg.records set source_status=x->>'status',last_checked_at=now(),
       verification_status=case when x->>'closed'='true' then 'Closed/Archived' else 'Needs recheck' end,
       revision=revision+case when source_status is distinct from x->>'status' then 1 else 0 end where id=idcode;
   else
     stamp:=x->>'hash';
     if rec.content_hash=stamp and rec.source_status=x->>'status' then
       update mg.records set last_checked_at=now(),source_updated_at=(x->>'updated')::timestamptz where id=idcode;
     else
       insert into mg.records(id,source_id,original_url,source_status,source_updated_at,verification_status,original,ka,content_hash,issue)
       values(idcode,src,case when src='ctg' then 'https://clinicaltrials.gov/study/'||idcode else (select url from mg.sources where source_id=src) end,
         x->>'status',(x->>'updated')::timestamptz,case when x?'ka' then 'Pending review' else 'Needs recheck' end,
         x->'original',x->'ka',stamp,case when not x?'ka' then 'translation' end)
       on conflict(id) do update set source_status=excluded.source_status,source_updated_at=excluded.source_updated_at,
         verification_status=excluded.verification_status,original=excluded.original,ka=excluded.ka,issue=excluded.issue,
         content_hash=excluded.content_hash,last_checked_at=now(),revision=mg.records.revision+1;
     end if;
   end if;
 end loop;
 update mg.sources set last_attempt=now(),last_success=case when report->>'ok'='true' then now() else last_success end,
   health=case when report->>'ok'='true' then 'OK' else 'Needs recheck' end where source_id=src;
 update mg.records set verification_status='Closed/Archived' where expires_at<=now() and verification_status<>'Closed/Archived';
 select jsonb_build_object('source',source_id,'health',health,'checked',last_attempt,'records',(select count(*) from mg.records where source_id=src)) into result from mg.sources where source_id=src;
 return result;
end $$;
revoke all on function public.mg_check(text,jsonb) from public,anon,authenticated;
grant execute on function public.mg_check(text,jsonb) to anon;
create or replace function public.mg_panel(cmd jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a text:=cmd->>'action'; k text:=cmd->>'id'; r mg.records; admin boolean; field text; src mg.sources; original jsonb; info jsonb;
begin
 select role='admin' into admin from public.profiles where id=auth.uid() and role in ('admin','operator');
 if admin is null then raise exception 'denied'; end if;
 if a='list' then
   info:=jsonb_build_object('requests',array(select to_jsonb(t) from mg.requests t where erase_after>now() order by consent_at desc limit 200));
   if admin then
     info:=info||jsonb_build_object('settings',array(select to_jsonb(t) from mg.settings t),
      'sources',array(select to_jsonb(t) from mg.sources t order by enabled desc,source_id),
      'records',array(select to_jsonb(t) from mg.records t order by last_checked_at desc nulls first limit 120),
      'queue',array(select to_jsonb(t) from mg.queue t order by attempted_at desc limit 120));
   end if;
   return info;
 elsif a='stage' then
   update mg.requests set stage=(cmd->>'stage')::int where id=k::bigint and erase_after>now();
 elsif not admin then raise exception 'admin only';
 elsif a='toggle' then
   update mg.sources set enabled=(cmd->>'enabled')::boolean where source_id=k and k in ('ctg','hw-cll');
 elsif a='settings' then
   update mg.settings set enabled=(cmd->>'enabled')::boolean where singleton and cmd->>'enabled' in ('true','false');
 elsif a='add' and k ~ '^NCT[0-9]{8}$' then
   insert into mg.records(id,source_id,original_url,source_status,verification_status,original,content_hash,last_checked_at)
    values(k,'ctg','https://clinicaltrials.gov/study/'||k,'UNKNOWN','Pending review','{}','pending',null) on conflict do nothing;
   return '{"ok":true}';
 elsif a='fund' and k ~ '^F-[A-Z0-9-]{2,45}$' and cmd->>'checked'='true' then
   select * into src from mg.sources where source_id=cmd->>'source' and not enabled and kind<>'trial' and source_id<>'hw-cll';
   if not found then raise exception 'source'; end if;
   foreach field in array array['url','apply'] loop
     if coalesce(cmd->>field,'') !~ '^https://[a-zA-Z0-9.-]+/[^[:space:]]+$' or split_part(cmd->>field,'/',3)<>split_part(src.url,'/',3) then raise exception 'domain'; end if;
   end loop;
   original:=jsonb_build_object('organization',src.owner_name,'country',src.country,'apply',cmd->>'apply');
   foreach field in array array['title','type','criteria','disease'] loop
     if coalesce(trim(cmd->>field),'')='' then raise exception 'empty'; end if;
     original:=original||jsonb_build_object(field,cmd->>field);
   end loop;
   insert into mg.records(id,source_id,original_url,original,source_status,verification_status,content_hash,issue,expires_at)
     values(k,src.source_id,cmd->>'url',original,'OPEN','Needs recheck',encode(sha256(convert_to(original::text,'UTF8')),'hex'),'translation',nullif(cmd->>'expires','')::timestamptz)
     on conflict(id) do update set original=excluded.original,verification_status='Needs recheck',ka=null,
     content_hash=excluded.content_hash,revision=mg.records.revision+1,expires_at=excluded.expires_at,last_checked_at=now()
     where mg.records.source_id=src.source_id and mg.records.original_url=excluded.original_url;
 elsif a='verify' then
   select * into r from mg.records where id=k and revision=(cmd->>'revision')::int and source_status in ('OPEN','RECRUITING')
    and verification_status in ('Pending review','Needs recheck','Verified') for update;
   if not found then raise exception 'stale'; end if;
   foreach field in array array['title','type','criteria','disease','residence','documents'] loop
     if field in ('residence','documents') and not (r.original?'apply') then continue; end if;
     if coalesce(cmd->'ka'->>field,'') !~ '[ა-ჰ]' or
        array(select regexp_matches(coalesce(r.original->>field,''),'[0-9]+(?:[.,][0-9]+)?','g')) is distinct from
        array(select regexp_matches(cmd->'ka'->>field,'[0-9]+(?:[.,][0-9]+)?','g')) then raise exception 'translation'; end if;
   end loop;
   update mg.records set ka=cmd->'ka',verification_status='Verified',issue=null,revision=revision+1 where id=k;
 elsif a='archive' then
   update mg.records set verification_status='Closed/Archived',revision=revision+1 where id=k and revision=(cmd->>'revision')::int;
 else raise exception 'unsupported';
 end if;
 if not found then raise exception 'not changed'; end if;
 return '{"ok":true}';
end $$;
revoke all on function public.mg_panel(jsonb) from public,anon,authenticated;
grant execute on function public.mg_panel(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
