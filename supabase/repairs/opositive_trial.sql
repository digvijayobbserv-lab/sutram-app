-- Read-only preflight only. Do not infer trial dates or apply an entitlement repair here.
select g.id,
       g.status as agency_status,
       g.plan as agency_plan,
       g.created_at as agency_created_at,
       s.status as subscription_status,
       s.plan as subscription_plan,
       s.current_period_start,
       s.current_period_end,
       (select count(*) from public.clients c where c.agency_id=g.id) as client_count,
       o.enabled as operational_enrollment,
       o.until_date as access_until,
       c.pilot,
       c.project_cap
from public.agencies g
left join public.platform_subscriptions s on s.agency_id=g.id
left join app.onboarding_access o on o.agency_id=g.id
left join app.agency_capacity c on c.agency_id=g.id
where lower(trim(g.name))='opositive';
