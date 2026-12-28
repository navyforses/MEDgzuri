begin;
create or replace function public.mg_publish(record_code text, expected_revision int)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r mg.records; f text;
begin
 if not exists(select from public.profiles where id=auth.uid() and role='admin') then raise exception 'admin only'; end if;
 select * into r from mg.records where id=record_code and revision=expected_revision
 and verification_status='Verified' and ka is not null and issue is null
 and source_status in ('OPEN','RECRUITING') and last_checked_at>now()-interval '72 hours'
 and (expires_at is null or expires_at>now()) for update;
 if not found then raise exception 'stale'; end if;
 foreach f in array array['title','type','criteria','disease','residence','documents'] loop
  if f in ('residence','documents') and not (r.original?'apply') then continue; end if;
  if coalesce(r.ka->>f,'') !~ '[ა-ჰ]' or
    array(select regexp_matches(coalesce(r.original->>f,''),'NCT[0-9]{8}|[0-9]+(?:[.,][0-9]+)?|[≤≥<>%±=]+','g')) is distinct from
    array(select regexp_matches(r.ka->>f,'NCT[0-9]{8}|[0-9]+(?:[.,][0-9]+)?|[≤≥<>%±=]+','g')) then raise exception 'translation'; end if;
 end loop;
 foreach f in array array[r.original_url,coalesce(r.original->>'apply',r.original_url)] loop
  if f is null or f !~ '^https://(clinicaltrials[.]gov|healthwellfoundation[.]my[.]salesforce-sites[.]com|([a-z0-9-]+[.])*(healthwellfoundation[.]org|medicaid[.]gov|mayoclinic[.]org|patientadvocate[.]org|ema[.]europa[.]eu))/' then raise exception 'url'; end if;
 end loop;
 update mg.records set verification_status='Published',published_at=now(),revision=revision+1 where id=r.id;
 return '{"ok":true}';
end $$;
revoke all on function public.mg_publish(text,int) from public,anon,authenticated;
grant execute on function public.mg_publish(text,int) to authenticated;
update mg.sources set url='https://www.medicaid.gov/medicaid/eligibility-policy' where source_id='medicaid' and url='https://www.medicaid.gov/medicaid/eligibility/index.html';
notify pgrst,'reload schema';
commit;
