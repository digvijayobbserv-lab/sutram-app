begin;
-- Private settings. Only an approved operator can change the default.
create table app.trial_defaults(
 singleton boolean primary key default true check(singleton),
 days integer not null check(days between 1 and 365),
 project_cap integer not null check(project_cap between 1 and 100000)
);
insert into app.trial_defaults(days,project_cap) values(14,3);
alter table app.trial_defaults enable row level security;
revoke all on app.trial_defaults from public,anon,authenticated,service_role;

create function app.enrol_standard_trial(a uuid,trial_start timestamptz) returns void
language plpgsql security definer set search_path='' as $$
declare g public.agencies; s public.platform_subscriptions; cfg app.trial_defaults; last_day date;
begin
 select * into strict g from public.agencies where id=a for update;
 select * into strict s from public.platform_subscriptions where agency_id=a for update;
 select * into strict cfg from app.trial_defaults;
 if trial_start is null or trial_start<g.created_at or trial_start>now()
   or g.status<>'Active' or g.plan<>'Trial' or s.status<>'trialing' or s.plan<>'Trial'
   or s.current_period_end is not null or s.current_period_start is not null
   or exists(select from app.onboarding_access where agency_id=a)
   or exists(select from app.agency_capacity where agency_id=a and pilot)
   or not exists(select from public.agency_memberships m join public.account_profiles u on u.user_id=m.user_id
     where m.agency_id=a and m.user_id=g.owner_user_id and u.active and m.status='active' and m.role='super_admin')
 then raise exception 'Trial is not eligible'; end if;
 last_day:=(trial_start at time zone g.time_zone)::date+cfg.days-1;
 if last_day<(now() at time zone g.time_zone)::date
 then raise exception 'Trial has expired'; end if;
 insert into app.onboarding_access values(a,true,last_day,array['projects','catalogue','research','finance','reports']);
 insert into app.agency_capacity(agency_id,project_cap) values(a,cfg.project_cap) on conflict do nothing;
 update public.platform_subscriptions set current_period_start=trial_start,
 current_period_end=((last_day+1)::timestamp at time zone g.time_zone),updated_at=now() where agency_id=a;
 insert into public.op_audit(agency_id,actor,entity,record_id,action,snapshot)
 values(a,g.owner_user_id,'subscription',a,'TRIAL_START',jsonb_build_object('until',last_day,'start',trial_start));
end $$;
revoke all on function app.enrol_standard_trial(uuid,timestamptz) from public,anon,authenticated,service_role;

-- Only the authenticated server can submit a freshly validated public profile.
create function public.complete_trial(principal uuid,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.agency_registration_requests; rid uuid; a uuid; mail text;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Server only'; end if;
 select * into r from jsonb_populate_record(null::public.agency_registration_requests,payload);
 select lower(email) into strict mail from auth.users where id=principal and email_confirmed_at is not null for update;
 if mail is distinct from lower(r.administrator_email) or r.website !~ '^https://[a-z0-9.-]+$'
   or nullif(trim(r.name),'') is null or nullif(trim(r.industry),'') is null or nullif(trim(r.country),'') is null
   or coalesce(cardinality(r.services),0)=0 or exists(select from public.account_profiles where user_id=principal and not active)
 then raise exception 'Verified applicant required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(r.website,0));
 if exists(select from public.agencies where owner_user_id=principal or regexp_replace(lower(website),'^https://www[.]','https://')=r.website)
   or exists(select from public.agency_registration_requests where status in ('activated','email_verified','awaiting_email')
     and (requested_user_id=principal or lower(administrator_email)=mail or website=r.website))
 then raise unique_violation using message='Trial already requested'; end if;
 insert into public.agency_registration_requests(name,legal_name,website,industry,services,public_contact,country,time_zone,currency,
   administrator_name,administrator_email,research_evidence,requested_user_id,status)
 values(r.name,'',r.website,r.industry,r.services,coalesce(r.public_contact,'{}'::jsonb),r.country,r.time_zone,r.currency,
   r.administrator_name,mail,r.research_evidence,principal,'email_verified') returning id into rid;
 if (r.research_evidence->>'manualReviewRequired')::boolean is distinct from false then
   return jsonb_build_object('review',true); end if;
 a:=app.activate_agency_registration(rid);
 perform app.enrol_standard_trial(a,now());
 return jsonb_build_object('agencyId',a);
end $$;
revoke all on function public.complete_trial(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.complete_trial(uuid,jsonb) to service_role;
commit;
