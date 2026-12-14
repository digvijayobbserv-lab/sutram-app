begin;
-- Private settings. The Product Owner can change defaults for future activations only.
create table app.trial_defaults(
 singleton boolean primary key default true check(singleton),
 days integer not null check(days between 1 and 365),
 project_cap integer not null check(project_cap between 1 and 100000)
);
insert into app.trial_defaults(days,project_cap) values(14,3);
alter table app.trial_defaults enable row level security;
revoke all on app.trial_defaults from public,anon,authenticated,service_role;

create function public.trial_policy(new_days integer default null) returns integer
language plpgsql security definer set search_path='' as $$
declare previous_days integer;
begin
 if app.is_platform_owner() is not true or not exists(
    select from public.account_profiles where user_id=auth.uid() and active)
 then raise exception 'Active Product Owner required'; end if;
 if new_days is null then return (select days from app.trial_defaults); end if;
 if new_days not between 1 and 365 then raise exception 'Choose 1 to 365 full days'; end if;
 select days into strict previous_days from app.trial_defaults where singleton for update;
 update app.trial_defaults set days=new_days where singleton;
 insert into public.account_audit_events(actor_user_id,action,target_type,details)
 values(auth.uid(),'trial.duration_changed','trial_defaults',
   jsonb_build_object('previous_days',previous_days,'days',new_days));
 return new_days;
end $$;
revoke all on function public.trial_policy(integer) from public,anon,service_role;
grant execute on function public.trial_policy(integer) to authenticated;

create function app.enrol_standard_trial(a uuid,trial_start timestamptz) returns void
language plpgsql security definer set search_path='' as $$
declare g public.agencies; s public.platform_subscriptions; cfg app.trial_defaults; last_day date; expires timestamptz;
begin
 select * into strict g from public.agencies where id=a for update;
 select * into strict s from public.platform_subscriptions where agency_id=a for update;
 select * into strict cfg from app.trial_defaults;
 if trial_start is null or trial_start<g.created_at or trial_start>clock_timestamp()
   or g.status<>'Active' or g.plan<>'Trial' or s.status<>'trialing' or s.plan<>'Trial'
   or s.current_period_end is not null or s.current_period_start is not null
   or exists(select from app.onboarding_access where agency_id=a)
   or exists(select from app.agency_capacity where agency_id=a and pilot)
   or not exists(select from public.agency_memberships m join public.account_profiles u on u.user_id=m.user_id
     where m.agency_id=a and m.user_id=g.owner_user_id and u.active and m.status='active' and m.role='super_admin')
 then raise exception 'Trial is not eligible'; end if;
 -- A day is exactly 24 elapsed hours across local midnight and DST changes.
 expires:=trial_start+cfg.days*interval '24 hours';
 last_day:=((expires-interval '1 microsecond') at time zone g.time_zone)::date;
 if expires<=clock_timestamp()
 then raise exception 'Trial has expired'; end if;
 insert into app.onboarding_access values(a,true,last_day,array['projects','catalogue','research','finance','reports']);
 insert into app.agency_capacity(agency_id,project_cap) values(a,cfg.project_cap) on conflict do nothing;
 update public.platform_subscriptions set current_period_start=trial_start,
 current_period_end=expires,updated_at=now() where agency_id=a;
 insert into public.op_audit(agency_id,actor,entity,record_id,action,snapshot)
 values(a,g.owner_user_id,'subscription',a,'TRIAL_START',jsonb_build_object('until',last_day,'start',trial_start,'expires',expires,'days',cfg.days));
end $$;
revoke all on function app.enrol_standard_trial(uuid,timestamptz) from public,anon,authenticated,service_role;

-- Keep legacy owner-enrolled pilots that predate subscription rows. A standard
-- trial must have both records. An operational grant cannot override a hold.
create or replace function app.onboarding_allowed(a uuid,feature text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(
   select from app.onboarding_access o
   join public.agencies g on g.id=o.agency_id
   left join public.platform_subscriptions s on s.agency_id=g.id
   where g.id=a and g.status='Active' and o.enabled and feature=any(o.modules)
     and (g.plan<>'Trial' or o.until_date is null or o.until_date>=(now() at time zone g.time_zone)::date)
     and (s.agency_id is null or (
       s.plan=g.plan and s.status=case when g.plan='Trial' then 'trialing' else 'active' end
       and (g.plan<>'Trial' or ((s.current_period_start is null or s.current_period_start<=statement_timestamp())
         and (s.current_period_end is null or statement_timestamp()<s.current_period_end)))))
     and (g.plan<>'Trial' or
       (o.until_date is not null and s.current_period_start is not null and s.current_period_end is not null)
       or not exists(select from public.op_audit e where e.agency_id=a and e.entity='subscription' and e.action='TRIAL_START'))
 )
$$;
revoke all on function app.onboarding_allowed(uuid,text) from public,anon,authenticated,service_role;

-- Only an explicit owner change to the end date can extend a dated trial.
-- Do not reset its start when the owner updates modules or the user signs in.
create function app.sync_trial_end() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.until_date is distinct from old.until_date and app.is_platform_owner() is true
    and exists(select from public.account_profiles where user_id=auth.uid() and active) then
   update public.platform_subscriptions s
      set current_period_end=((new.until_date+((s.current_period_end at time zone g.time_zone)::time)) at time zone g.time_zone),updated_at=now()
     from public.agencies g where g.id=new.agency_id and s.agency_id=g.id
       and g.plan='Trial' and s.plan='Trial' and s.current_period_start is not null
       and new.until_date is not null;
 end if;
 return new;
end $$;
revoke all on function app.sync_trial_end() from public,anon,authenticated,service_role;
create trigger sync_trial_end after update of until_date on app.onboarding_access
 for each row execute function app.sync_trial_end();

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
 perform app.enrol_standard_trial(a,clock_timestamp());
 return jsonb_build_object('agencyId',a);
end $$;
revoke all on function public.complete_trial(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.complete_trial(uuid,jsonb) to service_role;
commit;
