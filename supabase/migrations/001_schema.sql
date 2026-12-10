-- =====================================================================================
-- Sutram — legacy single-agency schema draft for Supabase (PostgreSQL 15+)
-- Migration 001: tables, constraints, indexes, audit columns, helper functions, legacy RLS.
--
-- STATUS: NOT TENANT-SAFE. This legacy draft has not been executed against a live
-- database and has no verified agency/client isolation. Do not apply it to production.
-- Redesign and verify the tenant-scoped schema, constraints and default-deny policies
-- as a separate backend phase before real data is loaded.
--
-- Design notes
--   * Every business table carries created_at / updated_at / created_by / updated_by.
--   * Authentication lives in auth.users (Supabase Auth). public.profiles holds the app
--     user record; passwords never live in app tables.
--   * Legacy RLS policies are not a production security boundary and are not tenant scoped.
--   * Multi-step workflows (deploy month, allocate, QA review, close/reopen month,
--     record payment) should run as SECURITY DEFINER RPCs ported from services.ts so
--     they stay atomic. Direct table writes are limited by the policies below, and the
--     most important business rules are also enforced by constraints and triggers.
-- =====================================================================================

create extension if not exists pgcrypto;
create schema if not exists app;

-- ---------- Enumerations ----------
create type app.role_key as enum (
  'super_admin','agency_mgmt','account_manager','project_manager',
  'seo_tl','content_tl','tech_tl','outreach_tl',
  'seo_exec','content_exec','tech_exec','outreach_exec',
  'qa_exec','finance_exec','client_admin','client_viewer'
);
create type app.team_key as enum ('SEO','Content','Technical','Outreach','Account Management','QA','Finance','Management');
create type app.project_status as enum ('Draft','Pending Approval','Active','On Hold','Inactive','Archived');
create type app.ownership as enum ('Agency','Client','Third-Party Vendor','Shared');
create type app.evidence_req as enum ('URL','Document','Before/After','Report File','Any');
create type app.task_status as enum ('Not Assigned','Assigned','In Progress','Submitted for QA','QA Approved','Completed','On Hold','Blocked','Rework Required','Cancelled');
create type app.priority as enum ('Low','Medium','High','Urgent');
create type app.dependency_status as enum ('Open','In Progress','Resolved','Escalated');
create type app.invoice_status as enum ('Draft','Generated','Sent','Cancelled');

-- ---------- Shared trigger: maintain updated_at / updated_by ----------
create or replace function app.touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end $$;

-- Audit columns, repeated on every business table
-- created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
-- created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id)

-- =====================================================================================
-- 1. Access control & organisation
-- =====================================================================================
create table public.roles (                                   -- 1
  key app.role_key primary key,
  label text not null,
  role_group text not null check (role_group in ('admin','management','manager','lead','executive','qa','finance','client')),
  is_client boolean not null default false
);

create table public.role_permissions (                        -- 2
  role app.role_key not null references public.roles(key) on delete cascade,
  module text not null,
  action text not null check (action in ('view','create','edit','assign','approve','reject','archive','export','publish')),
  primary key (role, module, action)
);

create table public.companies (                               -- 3
  id uuid primary key default gen_random_uuid(),
  name text not null,
  industry text not null default '',
  city text not null default '', state text not null default '', country text not null default '',
  gstin text not null default '',
  status text not null default 'Active' check (status in ('Active','Inactive')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid, updated_by uuid
);
create unique index companies_name_uq on public.companies (lower(name));

create table public.teams (                                   -- 4
  id uuid primary key default gen_random_uuid(),
  name text not null,
  key app.team_key not null,
  lead_id uuid,
  description text not null default '',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid, updated_by uuid
);

create table public.profiles (                                -- 5
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  email text not null,
  role app.role_key not null references public.roles(key),
  employee_code text unique,
  designation text not null default '',
  department text not null default '',
  team_id uuid references public.teams(id) on delete set null,
  manager_id uuid references public.profiles(id) on delete set null,
  company_id uuid references public.companies(id) on delete restrict,
  phone text not null default '',
  active boolean not null default true,
  color text not null default '#2563EB',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id),
  -- Client users must belong to a company; agency users must not.
  constraint profiles_client_company check (
    (role in ('client_admin','client_viewer') and company_id is not null) or
    (role not in ('client_admin','client_viewer') and company_id is null)
  )
);
create unique index profiles_email_uq on public.profiles (lower(email));
create index profiles_company_idx on public.profiles (company_id);
alter table public.teams add constraint teams_lead_fk foreign key (lead_id) references public.profiles(id) on delete set null;
alter table public.companies add constraint companies_created_by_fk foreign key (created_by) references public.profiles(id);

create table public.settings (                                -- 6 (single row)
  id boolean primary key default true check (id),
  agency_name text not null,
  currency text not null default 'INR',
  default_tax_rate numeric(5,2) not null default 18 check (default_tax_rate between 0 and 50),
  deployment_day int not null default 1 check (deployment_day between 1 and 28),
  closure_reminder_day int not null default 3 check (closure_reminder_day between 1 and 28),
  max_upload_mb int not null default 10 check (max_upload_mb between 1 and 50),
  allow_self_approval boolean not null default false,
  self_approval_policy text not null default '',
  invoice_prefix text not null default 'GRW',
  updated_at timestamptz not null default now(), updated_by uuid references public.profiles(id),
  constraint settings_policy_documented check (not allow_self_approval or length(trim(self_approval_policy)) >= 10)
);

-- =====================================================================================
-- 2. Projects & onboarding
-- =====================================================================================
create table public.projects (                                -- 7
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  product_name text not null,
  founder_name text not null default '',
  website text not null check (website ~* '^https?://'),
  industry text not null,
  business_model text not null default '',
  start_date date,
  city text not null default '', state text not null default '', country text not null,
  description text not null default '', target_audience text not null default '',
  target_location text not null default '', objectives text not null default '',
  status app.project_status not null default 'Draft',
  onboarding_step int not null default 1 check (onboarding_step between 1 and 9),
  account_manager_id uuid references public.profiles(id),
  project_manager_id uuid references public.profiles(id),
  seo_tl_id uuid references public.profiles(id),
  content_tl_id uuid references public.profiles(id),
  tech_tl_id uuid references public.profiles(id),
  outreach_tl_id uuid references public.profiles(id),
  submitted_by uuid references public.profiles(id),
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  color text not null default '#E10600',
  is_demo boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id),
  constraint projects_active_needs_am check (status not in ('Active','Pending Approval') or account_manager_id is not null)
);
create unique index projects_name_uq on public.projects (lower(product_name)) where status <> 'Archived';
create index projects_company_idx on public.projects (company_id);
create index projects_am_idx on public.projects (account_manager_id);

create table public.project_members (                         -- 8
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index project_members_user_idx on public.project_members (user_id);

create table public.project_contacts (                        -- 9
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null, designation text not null default '',
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text not null default '',
  is_primary boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id)
);
create unique index project_contacts_one_primary on public.project_contacts (project_id) where is_primary;

create table public.project_services (                        -- 10
  project_id uuid not null references public.projects(id) on delete cascade,
  service text not null,
  primary key (project_id, service)
);

create table public.project_competitors (                     -- 11
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  url text not null default '' check (url = '' or url ~* '^https?://'),
  category text not null default 'Direct' check (category in ('Direct','Indirect','SERP','Aspirational')),
  notes text not null default '',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id)
);

create table public.project_commercials (                     -- 12 (restricted: finance/AM/mgmt only)
  project_id uuid primary key references public.projects(id) on delete cascade,
  retainer numeric(14,2) not null default 0 check (retainer >= 0),
  billing_frequency text not null default 'Monthly' check (billing_frequency in ('Monthly','Quarterly','Half-Yearly','Yearly')),
  billing_model text not null default 'Prepaid' check (billing_model in ('Prepaid','Postpaid')),
  agreement_start date, agreement_end date,
  additional_budget numeric(14,2) not null default 0 check (additional_budget >= 0),
  tax_rate numeric(5,2) not null default 18 check (tax_rate between 0 and 50),
  notes text not null default '',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id),
  constraint commercial_dates check (agreement_end is null or agreement_start is null or agreement_end > agreement_start)
);

-- =====================================================================================
-- 3. Scope of work (versioned) & monthly deployment
-- =====================================================================================
create table public.sow_versions (                            -- 13
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  version int not null check (version > 0),
  status text not null default 'Draft' check (status in ('Draft','Approved','Superseded')),
  effective_from char(7) not null check (effective_from ~ '^\d{4}-\d{2}$'),
  change_note text not null default '',
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id),
  unique (project_id, version)
);
create unique index sow_one_draft on public.sow_versions (project_id) where status = 'Draft';

create table public.sow_deliverables (                        -- 14
  id uuid primary key default gen_random_uuid(),
  sow_version_id uuid not null references public.sow_versions(id) on delete cascade,
  name text not null,
  monthly_qty int not null check (monthly_qty > 0),
  team app.team_key not null,
  ownership app.ownership not null default 'Agency',
  evidence app.evidence_req not null default 'Any',
  completion_criteria text not null default '',
  frequency text not null default 'Monthly' check (frequency in ('Monthly','Weekly','Quarterly','One-time')),
  unique (sow_version_id, name)
);

create table public.monthly_deployments (                     -- 15
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  month char(7) not null check (month ~ '^\d{4}-\d{2}$'),
  sow_version_id uuid not null references public.sow_versions(id),
  status text not null default 'Draft' check (status in ('Draft','Deployed','Closed')),
  deployed_by uuid references public.profiles(id),
  deployed_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id),
  unique (project_id, month)                                   -- Rule: no duplicate deployment for a month
);

create table public.monthly_deliverables (                    -- 16
  id uuid primary key default gen_random_uuid(),
  deployment_id uuid not null references public.monthly_deployments(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  month char(7) not null,
  kind text not null check (kind in ('SOW','AdHoc')),           -- Section A (SOW) / C (ad hoc); B = backlog_items
  sow_deliverable_id uuid references public.sow_deliverables(id),
  name text not null,
  team app.team_key not null,
  ownership app.ownership not null,
  evidence app.evidence_req not null,
  completion_criteria text not null default '',
  contracted_qty int not null default 0 check (contracted_qty >= 0),
  planned_qty int not null check (planned_qty >= 0),
  variance_reason text not null default '',
  variance_approved_by uuid references public.profiles(id),
  due_date date not null,
  team_lead_id uuid references public.profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id),
  constraint variance_needs_reason check (kind = 'AdHoc' or planned_qty = contracted_qty or length(trim(variance_reason)) > 0)
);
create unique index monthly_deliverables_adhoc_uq on public.monthly_deliverables (deployment_id, lower(name)) where kind = 'AdHoc';
create index monthly_deliverables_project_month on public.monthly_deliverables (project_id, month);

-- =====================================================================================
-- 4. Backlog (keeps its original month; never negative)
-- =====================================================================================
create table public.backlog_items (                           -- 17
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  project_id uuid not null references public.projects(id) on delete cascade,
  original_month char(7) not null,                             -- never changes after creation
  source_deliverable_id uuid references public.monthly_deliverables(id) on delete set null,
  deliverable_name text not null,
  team app.team_key not null,
  evidence app.evidence_req not null,
  original_qty int not null check (original_qty > 0),
  reason text not null default '',
  dependency_id uuid,
  carried_to_month char(7) not null,
  status text not null default 'Open' check (status in ('Open','In Progress','Cleared','Cancelled')),
  team_lead_id uuid references public.profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id),
  constraint backlog_month_order check (carried_to_month > original_month),
  unique (project_id, source_deliverable_id)                   -- a deliverable produces at most one backlog item
);

create or replace function app.backlog_original_month_immutable() returns trigger language plpgsql as $$
begin
  if new.original_month <> old.original_month then
    raise exception 'Backlog keeps its original month (% → % not allowed)', old.original_month, new.original_month;
  end if;
  return new;
end $$;
create trigger backlog_keep_month before update on public.backlog_items for each row execute function app.backlog_original_month_immutable();

create table public.backlog_carry_history (                   -- 18
  backlog_id uuid not null references public.backlog_items(id) on delete cascade,
  month char(7) not null,
  remaining int not null check (remaining >= 0),
  primary key (backlog_id, month)                              -- no duplicate carry entries
);

create table public.backlog_adjustments (                     -- 19
  id uuid primary key default gen_random_uuid(),
  backlog_id uuid not null references public.backlog_items(id) on delete cascade,
  qty int not null check (qty > 0),
  kind text not null check (kind in ('Cancellation','Scope Adjustment')),
  reason text not null check (length(trim(reason)) >= 5),
  approved_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

-- =====================================================================================
-- 5. Tasks, evidence, QA, dependencies
-- =====================================================================================
create table public.tasks (                                   -- 20
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  project_id uuid not null references public.projects(id) on delete cascade,
  month char(7) not null,
  source_kind text not null check (source_kind in ('deliverable','backlog','standalone')),
  deliverable_id uuid references public.monthly_deliverables(id),
  backlog_id uuid references public.backlog_items(id),
  deliverable_type text not null,
  title text not null check (length(trim(title)) > 0),
  description text not null default '',
  team app.team_key not null,
  assignee_id uuid not null references public.profiles(id),   -- Rule: every task has an owner
  assigned_by_id uuid references public.profiles(id),
  start_date date not null,
  due_date date not null,                                       -- Rule: every task has a due date
  priority app.priority not null default 'Medium',
  status app.task_status not null default 'Assigned',
  quantity int not null check (quantity > 0),
  evidence_requirement app.evidence_req not null default 'Any',
  dependency_na boolean not null default false,
  submitted_at timestamptz, approved_at timestamptz,
  approved_by_id uuid references public.profiles(id),
  rework_count int not null default 0 check (rework_count >= 0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id),
  constraint task_dates check (due_date >= start_date),
  constraint task_source check (
    (source_kind = 'deliverable' and deliverable_id is not null and backlog_id is null) or
    (source_kind = 'backlog' and backlog_id is not null and deliverable_id is null) or
    (source_kind = 'standalone' and deliverable_id is null and backlog_id is null)
  )
);
create index tasks_project_month on public.tasks (project_id, month);
create index tasks_assignee on public.tasks (assignee_id) where status not in ('QA Approved','Completed','Cancelled');
create index tasks_deliverable on public.tasks (deliverable_id);
create index tasks_backlog on public.tasks (backlog_id);

-- Rule: no duplicate allocation. Allocated quantity can never exceed the planned / backlog quantity.
create or replace function app.enforce_allocation() returns trigger language plpgsql as $$
declare planned int; allocated int;
begin
  if new.status = 'Cancelled' then return new; end if;
  if new.deliverable_id is not null then
    select planned_qty into planned from public.monthly_deliverables where id = new.deliverable_id for update;
    select coalesce(sum(quantity),0) into allocated from public.tasks
      where deliverable_id = new.deliverable_id and status <> 'Cancelled' and id <> new.id;
  elsif new.backlog_id is not null then
    select b.original_qty - coalesce((select sum(qty) from public.backlog_adjustments a where a.backlog_id = b.id), 0)
      into planned from public.backlog_items b where b.id = new.backlog_id for update;
    select coalesce(sum(quantity),0) into allocated from public.tasks
      where backlog_id = new.backlog_id and status <> 'Cancelled' and id <> new.id;
  else
    return new;
  end if;
  if allocated + new.quantity > planned then
    raise exception 'Only % of % remain unallocated. Duplicate allocation is not allowed.', greatest(planned - allocated, 0), planned;
  end if;
  return new;
end $$;
create trigger tasks_allocation before insert or update of quantity, deliverable_id, backlog_id, status on public.tasks
  for each row execute function app.enforce_allocation();

create table public.task_evidence (                           -- 21
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  kind text not null check (kind in ('url','file','link')),
  label text not null default '',
  url text not null default '',
  storage_path text not null default '',                      -- Supabase Storage object (private bucket)
  file_name text not null default '', file_size bigint not null default 0 check (file_size >= 0), mime text not null default '',
  added_by uuid not null references public.profiles(id),
  added_at timestamptz not null default now(),
  constraint evidence_payload check ((kind = 'file' and storage_path <> '') or (kind <> 'file' and url ~* '^https?://'))
);
create index task_evidence_task on public.task_evidence (task_id);
create index task_evidence_url on public.task_evidence (url) where url <> '';

-- Rule: evidence before QA. A task cannot enter "Submitted for QA" without satisfying its evidence requirement.
create or replace function app.enforce_evidence() returns trigger language plpgsql as $$
declare n_url int; n_file int;
begin
  if new.status = 'Submitted for QA' and old.status is distinct from 'Submitted for QA' then
    select count(*) filter (where kind in ('url','link')), count(*) filter (where kind = 'file')
      into n_url, n_file from public.task_evidence where task_id = new.id;
    if n_url + n_file = 0 then raise exception 'Upload or link supporting evidence before submitting for QA.'; end if;
    if new.evidence_requirement = 'URL' and n_url = 0 then raise exception 'This deliverable requires a live URL as evidence.'; end if;
    if new.evidence_requirement = 'Before/After' and n_url + n_file < 2 then raise exception 'Before-and-after evidence needs at least two items.'; end if;
    new.submitted_at := now();
  end if;
  return new;
end $$;
create trigger tasks_evidence before update of status on public.tasks for each row execute function app.enforce_evidence();

create table public.task_comments (                           -- 22
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  body text not null check (length(trim(body)) > 0),
  internal boolean not null default true,
  created_at timestamptz not null default now()
);
create index task_comments_task on public.task_comments (task_id, created_at);

create table public.task_history (                            -- 23
  id bigint generated always as identity primary key,
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid references public.profiles(id),
  text text not null,
  created_at timestamptz not null default now()
);
create index task_history_task on public.task_history (task_id, created_at);

create table public.qa_reviews (                              -- 24
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id),
  decision text not null check (decision in ('Approved','Rejected','Rework Required')),
  comments text not null default '',
  criteria_met boolean not null default false,
  round int not null check (round > 0),
  submitted_at timestamptz not null,
  reviewed_at timestamptz not null default now(),
  self_approval_exception text not null default '',
  created_at timestamptz not null default now(),
  unique (task_id, round),
  constraint qa_reason_on_reject check (decision = 'Approved' or length(trim(comments)) > 0),
  constraint qa_criteria_on_approve check (decision <> 'Approved' or criteria_met)
);
create index qa_reviews_reviewer on public.qa_reviews (reviewer_id, reviewed_at desc);

-- Rule: no self-approval unless the documented exception is enabled and a reason is recorded.
create or replace function app.enforce_no_self_review() returns trigger language plpgsql as $$
declare assignee uuid; allowed boolean;
begin
  select assignee_id into assignee from public.tasks where id = new.task_id;
  if assignee = new.reviewer_id then
    select allow_self_approval into allowed from public.settings where id;
    if not coalesce(allowed, false) or length(trim(new.self_approval_exception)) < 10 then
      raise exception 'You cannot review your own work. Another QA reviewer must review it.';
    end if;
  end if;
  return new;
end $$;
create trigger qa_no_self_review before insert on public.qa_reviews for each row execute function app.enforce_no_self_review();

create table public.dependencies (                            -- 25
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  project_id uuid not null references public.projects(id) on delete cascade,
  type text not null check (type in ('Internal Agency','Client','Technical','Content','Third-Party','Approval','Access')),
  description text not null check (length(trim(description)) > 0),
  responsible_party text not null check (responsible_party in ('Agency','Client','Third-Party')),
  assignee_id uuid references public.profiles(id),
  assignee_name text not null default '',
  raised_at date not null default current_date,
  expected_date date not null,
  resolved_at date,
  impact text not null default 'Medium' check (impact in ('Low','Medium','High','Critical')),
  priority app.priority not null default 'Medium',
  status app.dependency_status not null default 'Open',
  client_visible boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id),
  constraint dependency_owner check (assignee_id is not null or length(trim(assignee_name)) > 0),
  constraint dependency_resolved check ((status = 'Resolved') = (resolved_at is not null))
);
create index dependencies_project_status on public.dependencies (project_id, status);
alter table public.backlog_items add constraint backlog_dependency_fk foreign key (dependency_id) references public.dependencies(id) on delete set null;

create table public.task_dependencies (                       -- 26
  task_id uuid not null references public.tasks(id) on delete cascade,
  dependency_id uuid not null references public.dependencies(id) on delete cascade,
  primary key (task_id, dependency_id)
);

create table public.dependency_comments (                     -- 27
  id uuid primary key default gen_random_uuid(),
  dependency_id uuid not null references public.dependencies(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  body text not null check (length(trim(body)) > 0),
  internal boolean not null default true,
  created_at timestamptz not null default now()
);

-- =====================================================================================
-- 6. Month-end closure (snapshot) & reopen log
-- =====================================================================================
create table public.monthly_closures (                        -- 28
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  month char(7) not null,
  status text not null check (status in ('Closed','Reopened')),
  approved_by uuid not null references public.profiles(id),
  approved_at timestamptz not null default now(),
  comments text not null check (length(trim(comments)) > 0),
  totals jsonb not null,                                      -- snapshot of the totals row
  backlog_created int not null default 0 check (backlog_created >= 0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id),
  unique (project_id, month)
);

create table public.monthly_closure_rows (                    -- 29 (immutable reconciliation snapshot)
  closure_id uuid not null references public.monthly_closures(id) on delete cascade,
  deliverable text not null,
  kind text not null check (kind in ('SOW','AdHoc')),
  planned int not null check (planned >= 0),
  previous_backlog int not null check (previous_backlog >= 0),
  total_workload int not null check (total_workload = planned + previous_backlog),
  qa_approved int not null check (qa_approved >= 0 and qa_approved <= total_workload),
  pending_qa int not null check (pending_qa >= 0),
  remaining int not null check (remaining = total_workload - qa_approved),
  completion_pct numeric(5,1) not null check (completion_pct between 0 and 100),
  primary key (closure_id, kind, deliverable)
);

create table public.closure_reopen_log (                      -- 30
  id uuid primary key default gen_random_uuid(),
  closure_id uuid not null references public.monthly_closures(id) on delete cascade,
  reopened_by uuid not null references public.profiles(id),
  reason text not null check (length(trim(reason)) >= 10),
  created_at timestamptz not null default now()
);

-- =====================================================================================
-- 7. Client collaboration, reports & documents
-- =====================================================================================
create table public.client_approvals (                        -- 31
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null, description text not null default '',
  type text not null check (type in ('Content','Recommendation','Technical','Report')),
  link text not null default '',
  task_id uuid references public.tasks(id) on delete set null,
  status text not null default 'Pending' check (status in ('Pending','Approved','Changes Requested')),
  requested_by uuid not null references public.profiles(id),
  responded_by uuid references public.profiles(id),
  responded_at timestamptz,
  client_comment text not null default '',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id)
);

create table public.reports (                                 -- 32
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  type text not null check (type in ('Weekly','Monthly')),
  title text not null,
  period text not null,
  status text not null default 'Draft' check (status in ('Draft','Published')),
  completed text not null default '', pending text not null default '', achievements text not null default '',
  updates text not null default '', next_priorities text not null default '', seo_notes text not null default '',
  metrics jsonb not null default '[]'::jsonb,                 -- manual, demo-labelled metrics
  published_at timestamptz, published_by uuid references public.profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id),
  unique (project_id, type, period)
);

create table public.report_links (                            -- 33
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  label text not null,
  url text not null check (url ~* '^https?://'),
  kind text not null default 'Other' check (kind in ('PDF','PPT','Excel','Google Sheets','Google Slides','Dashboard','Other'))
);

create table public.documents (                               -- 34
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  category text not null check (category in ('Client Agreement','Approved SOW','Commercial Proposal','Report','Supporting','Deliverable')),
  url text not null default '',
  storage_path text not null default '',
  file_name text not null default '', file_size bigint not null default 0, mime text not null default '',
  client_visible boolean not null default false,
  approved boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id)
);

-- =====================================================================================
-- 8. Billing
-- =====================================================================================
create table public.invoices (                                -- 35
  id uuid primary key default gen_random_uuid(),
  number text not null,
  project_id uuid not null references public.projects(id) on delete restrict,
  company_id uuid not null references public.companies(id) on delete restrict,
  billing_month char(7) not null check (billing_month ~ '^\d{4}-\d{2}$'),
  billing_model text not null check (billing_model in ('Prepaid','Postpaid')),
  invoice_date date not null,
  due_date date not null,
  retainer numeric(14,2) not null check (retainer >= 0),
  additional numeric(14,2) not null default 0 check (additional >= 0),
  discount numeric(14,2) not null default 0 check (discount >= 0),
  tax_rate numeric(5,2) not null check (tax_rate between 0 and 50),
  subtotal numeric(14,2) generated always as (greatest(retainer + additional - discount, 0)) stored,
  total numeric(14,2) generated always as (round(greatest(retainer + additional - discount, 0) * (1 + tax_rate / 100), 2)) stored,
  status app.invoice_status not null default 'Draft',
  notes text not null default '',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id),
  constraint invoice_due check (due_date >= invoice_date),
  constraint invoice_discount check (discount <= retainer + additional)
);
create unique index invoices_number_uq on public.invoices (lower(number));                         -- Rule: unique invoice numbers
create unique index invoices_one_per_month on public.invoices (project_id, billing_month) where status <> 'Cancelled';
create index invoices_company on public.invoices (company_id);

create table public.payments (                                -- 36
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  paid_on date not null,
  reference text not null check (length(trim(reference)) > 0),
  method text not null check (method in ('Bank Transfer','UPI','Cheque','Card','Other')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id)
);
create unique index payments_reference_uq on public.payments (lower(reference));
create index payments_invoice on public.payments (invoice_id);

-- Rule: outstanding = total − payments, never negative (no overpayment).
create or replace function app.enforce_payment() returns trigger language plpgsql as $$
declare inv_total numeric; paid numeric; st app.invoice_status;
begin
  select total, status into inv_total, st from public.invoices where id = new.invoice_id for update;
  if st in ('Draft','Cancelled') then raise exception 'Payments can only be recorded on issued invoices.'; end if;
  select coalesce(sum(amount),0) into paid from public.payments where invoice_id = new.invoice_id and id <> new.id;
  if paid + new.amount > inv_total + 0.001 then
    raise exception 'Payment exceeds the outstanding amount (%).', inv_total - paid;
  end if;
  return new;
end $$;
create trigger payments_guard before insert or update on public.payments for each row execute function app.enforce_payment();

create view public.invoice_balances with (security_invoker = true) as
  select i.id, i.number, i.total, coalesce(sum(p.amount),0)::numeric(14,2) as paid,
         case when i.status = 'Cancelled' then 0 else greatest(i.total - coalesce(sum(p.amount),0), 0) end::numeric(14,2) as outstanding
  from public.invoices i left join public.payments p on p.invoice_id = i.id
  group by i.id;

-- =====================================================================================
-- 9. Notifications & audit
-- =====================================================================================
create table public.notifications (                           -- 37
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null, body text not null default '', link text not null default '',
  read boolean not null default false,
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)                                 -- Rule: no duplicate notifications
);
create index notifications_unread on public.notifications (user_id, created_at desc) where not read;

create table public.notification_preferences (                -- 38
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  enabled boolean not null default true,
  primary key (user_id, type)
);

create table public.activity_log (                            -- 39 (append-only audit trail)
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid references public.profiles(id),
  action text not null,
  entity text not null,
  entity_id uuid,
  project_id uuid references public.projects(id) on delete set null,
  details text not null default ''
);
create index activity_project on public.activity_log (project_id, at desc);
create index activity_user on public.activity_log (user_id, at desc);

-- updated_at triggers
do $$
declare t text;
begin
  foreach t in array array['companies','teams','profiles','projects','project_contacts','project_competitors','project_commercials',
    'sow_versions','monthly_deployments','monthly_deliverables','backlog_items','tasks','dependencies','monthly_closures',
    'client_approvals','reports','documents','invoices','payments'] loop
    execute format('create trigger %I_touch before update on public.%I for each row execute function app.touch()', t, t);
  end loop;
end $$;

-- =====================================================================================
-- 10. Row-level security helpers (mirror src/core/permissions.ts)
-- =====================================================================================
create or replace function app.me() returns public.profiles
  language sql stable security definer set search_path = '' as $$
  select p from public.profiles p where p.id = auth.uid() and p.active
$$;

create or replace function app.my_role() returns app.role_key
  language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.active
$$;

create or replace function app.can(p_module text, p_action text) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.role_permissions rp where rp.role = app.my_role() and rp.module = p_module and rp.action = p_action)
$$;

create or replace function app.is_client() returns boolean
  language sql stable security definer set search_path = '' as $$
  select coalesce(app.my_role() in ('client_admin','client_viewer'), false)
$$;

create or replace function app.is_agency_wide() returns boolean
  language sql stable security definer set search_path = '' as $$
  select coalesce(app.my_role() in ('super_admin','agency_mgmt','project_manager','qa_exec','finance_exec'), false)
$$;

create or replace function app.can_see_project(pid uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select case
    when app.my_role() is null then false
    when app.is_client() then exists (
      select 1 from public.projects p where p.id = pid and p.company_id = (select company_id from public.profiles where id = auth.uid())
        and p.status in ('Active','On Hold'))
    when app.is_agency_wide() then true
    else exists (select 1 from public.projects p where p.id = pid and auth.uid() in
           (p.account_manager_id, p.project_manager_id, p.seo_tl_id, p.content_tl_id, p.tech_tl_id, p.outreach_tl_id))
      or exists (select 1 from public.project_members m where m.project_id = pid and m.user_id = auth.uid())
      or exists (select 1 from public.tasks t where t.project_id = pid and t.assignee_id = auth.uid())
  end
$$;

create or replace function app.can_manage_project(pid uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select app.my_role() = 'super_admin'
      or exists (select 1 from public.projects p where p.id = pid and p.account_manager_id = auth.uid() and app.my_role() = 'account_manager')
$$;

-- =====================================================================================
-- 11. Policies. Enable RLS everywhere; default deny.
-- =====================================================================================
do $$
declare t text;
begin
  foreach t in array array['roles','role_permissions','companies','teams','profiles','settings','projects','project_members',
    'project_contacts','project_services','project_competitors','project_commercials','sow_versions','sow_deliverables',
    'monthly_deployments','monthly_deliverables','backlog_items','backlog_carry_history','backlog_adjustments','tasks',
    'task_evidence','task_comments','task_history','qa_reviews','dependencies','task_dependencies','dependency_comments',
    'monthly_closures','monthly_closure_rows','closure_reopen_log','client_approvals','reports','report_links','documents',
    'invoices','payments','notifications','notification_preferences','activity_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- Reference data: any signed-in user can read roles/permissions; only super admin edits.
create policy roles_read on public.roles for select to authenticated using (true);
create policy perms_read on public.role_permissions for select to authenticated using (true);
create policy perms_admin on public.role_permissions for all to authenticated using (app.my_role() = 'super_admin') with check (app.my_role() = 'super_admin');

-- Profiles: agency staff see agency staff; clients see only themselves; admin manages.
create policy profiles_read on public.profiles for select to authenticated using (
  id = auth.uid() or (not app.is_client() and app.my_role() is not null and company_id is null) or app.can('users','view'));
create policy profiles_admin on public.profiles for all to authenticated using (app.can('users','edit')) with check (app.can('users','edit'));

create policy teams_read on public.teams for select to authenticated using (not app.is_client());
create policy teams_admin on public.teams for all to authenticated using (app.can('users','edit')) with check (app.can('users','edit'));

create policy companies_read on public.companies for select to authenticated using (
  app.can('clients','view') or id = (select company_id from public.profiles where id = auth.uid()));
create policy companies_write on public.companies for all to authenticated using (app.can('clients','edit')) with check (app.can('clients','create') or app.can('clients','edit'));

create policy settings_read on public.settings for select to authenticated using (not app.is_client());
create policy settings_admin on public.settings for update to authenticated using (app.can('settings','edit'));

-- Projects
create policy projects_read on public.projects for select to authenticated using (app.can_see_project(id));
create policy projects_insert on public.projects for insert to authenticated with check (app.can('projects','create'));
create policy projects_update on public.projects for update to authenticated using (app.can_manage_project(id) or app.can('projects','approve'));

-- Project child tables follow project visibility; writes need manage rights.
create policy pm_read on public.project_members for select to authenticated using (app.can_see_project(project_id) and not app.is_client());
create policy pm_write on public.project_members for all to authenticated using (app.can_manage_project(project_id)) with check (app.can_manage_project(project_id));
create policy pc_read on public.project_contacts for select to authenticated using (app.can_see_project(project_id));
create policy pc_write on public.project_contacts for all to authenticated using (app.can_manage_project(project_id)) with check (app.can_manage_project(project_id));
create policy ps_read on public.project_services for select to authenticated using (app.can_see_project(project_id));
create policy ps_write on public.project_services for all to authenticated using (app.can_manage_project(project_id)) with check (app.can_manage_project(project_id));
create policy pcomp_read on public.project_competitors for select to authenticated using (app.can_see_project(project_id) and not app.is_client());
create policy pcomp_write on public.project_competitors for all to authenticated using (app.can_manage_project(project_id)) with check (app.can_manage_project(project_id));
-- Commercial terms are confidential: finance, management, super admin and the project's AM only.
create policy commercial_read on public.project_commercials for select to authenticated using (app.can('commercial','view') and (app.is_agency_wide() or app.can_manage_project(project_id)));
create policy commercial_write on public.project_commercials for all to authenticated using (app.can('commercial','edit') and (app.can_manage_project(project_id) or app.my_role() = 'finance_exec')) with check (app.can('commercial','edit'));

-- SOW & deployment (internal)
create policy sow_read on public.sow_versions for select to authenticated using (app.can_see_project(project_id) and not app.is_client());
create policy sow_write on public.sow_versions for all to authenticated using (app.can_manage_project(project_id) or app.can('sow','approve')) with check (app.can_manage_project(project_id) or app.can('sow','approve'));
create policy sowd_read on public.sow_deliverables for select to authenticated using (exists (select 1 from public.sow_versions s where s.id = sow_version_id and app.can_see_project(s.project_id)) and not app.is_client());
create policy sowd_write on public.sow_deliverables for all to authenticated using (exists (select 1 from public.sow_versions s where s.id = sow_version_id and s.status = 'Draft' and app.can_manage_project(s.project_id)));
create policy dep_read on public.monthly_deployments for select to authenticated using (app.can_see_project(project_id) and not app.is_client());
create policy dep_write on public.monthly_deployments for all to authenticated using (app.can_manage_project(project_id)) with check (app.can_manage_project(project_id));
create policy md_read on public.monthly_deliverables for select to authenticated using (app.can_see_project(project_id) and not app.is_client());
create policy md_write on public.monthly_deliverables for all to authenticated using (app.can_manage_project(project_id) or team_lead_id = auth.uid()) with check (app.can_manage_project(project_id) or app.my_role() = 'project_manager');

-- Backlog
create policy bl_read on public.backlog_items for select to authenticated using (app.can_see_project(project_id) and not app.is_client());
create policy bl_write on public.backlog_items for update to authenticated using (app.can_manage_project(project_id) or app.can('backlog','approve'));
create policy blh_read on public.backlog_carry_history for select to authenticated using (exists (select 1 from public.backlog_items b where b.id = backlog_id and app.can_see_project(b.project_id)) and not app.is_client());
create policy bla_read on public.backlog_adjustments for select to authenticated using (exists (select 1 from public.backlog_items b where b.id = backlog_id and app.can_see_project(b.project_id)) and not app.is_client());
create policy bla_insert on public.backlog_adjustments for insert to authenticated with check (
  approved_by = auth.uid() and exists (select 1 from public.backlog_items b where b.id = backlog_id and (app.can_manage_project(b.project_id) or app.can('backlog','approve'))));

-- Tasks: executives see only their own; leads/managers see their projects; clients never.
create policy tasks_read on public.tasks for select to authenticated using (
  not app.is_client() and (
    assignee_id = auth.uid()
    or (app.my_role() not in ('seo_exec','content_exec','tech_exec','outreach_exec') and (app.is_agency_wide() or app.can_see_project(project_id) or assigned_by_id = auth.uid()))
  ));
create policy tasks_insert on public.tasks for insert to authenticated with check (app.can('tasks','create') and app.can_see_project(project_id) and assigned_by_id = auth.uid());
create policy tasks_update on public.tasks for update to authenticated using (
  assignee_id = auth.uid() or (app.can('tasks','edit') and (app.can_manage_project(project_id) or assigned_by_id = auth.uid() or app.my_role() in ('super_admin','project_manager'))));

create policy ev_read on public.task_evidence for select to authenticated using (exists (select 1 from public.tasks t where t.id = task_id));
create policy ev_write on public.task_evidence for insert to authenticated with check (
  added_by = auth.uid() and exists (select 1 from public.tasks t where t.id = task_id and t.status in ('Assigned','In Progress','Rework Required','Blocked','On Hold')));
create policy ev_delete on public.task_evidence for delete to authenticated using (
  exists (select 1 from public.tasks t where t.id = task_id and t.status in ('Assigned','In Progress','Rework Required','Blocked','On Hold') and (t.assignee_id = auth.uid() or t.assigned_by_id = auth.uid())));
create policy tc_read on public.task_comments for select to authenticated using (exists (select 1 from public.tasks t where t.id = task_id));
create policy tc_insert on public.task_comments for insert to authenticated with check (user_id = auth.uid() and exists (select 1 from public.tasks t where t.id = task_id));
create policy th_read on public.task_history for select to authenticated using (exists (select 1 from public.tasks t where t.id = task_id));
create policy td_read on public.task_dependencies for select to authenticated using (exists (select 1 from public.tasks t where t.id = task_id));
create policy td_write on public.task_dependencies for all to authenticated using (exists (select 1 from public.tasks t where t.id = task_id and app.can('tasks','edit')));

-- QA
create policy qa_read on public.qa_reviews for select to authenticated using (not app.is_client() and app.can_see_project(project_id));
create policy qa_insert on public.qa_reviews for insert to authenticated with check (
  reviewer_id = auth.uid() and ((decision = 'Approved' and app.can('qa','approve')) or (decision <> 'Approved' and app.can('qa','reject'))));

-- Dependencies: clients see only client-visible ones on their own projects.
create policy dpn_read on public.dependencies for select to authenticated using (app.can_see_project(project_id) and (not app.is_client() or client_visible));
create policy dpn_insert on public.dependencies for insert to authenticated with check (app.can('dependencies','create') and app.can_see_project(project_id));
create policy dpn_update on public.dependencies for update to authenticated using (app.can('dependencies','edit') and app.can_see_project(project_id));
create policy dpc_read on public.dependency_comments for select to authenticated using (
  exists (select 1 from public.dependencies d where d.id = dependency_id) and (not app.is_client() or not internal));
create policy dpc_insert on public.dependency_comments for insert to authenticated with check (
  user_id = auth.uid() and exists (select 1 from public.dependencies d where d.id = dependency_id)
  and (not app.is_client() or (app.my_role() = 'client_admin' and not internal)));

-- Closure: everyone on the project can read; AM/management close; only mgmt/admin reopen (via RPC).
create policy cls_read on public.monthly_closures for select to authenticated using (app.can_see_project(project_id) and not app.is_client());
create policy cls_write on public.monthly_closures for all to authenticated using (app.can_manage_project(project_id) or app.can('closure','approve'));
create policy clsr_read on public.monthly_closure_rows for select to authenticated using (exists (select 1 from public.monthly_closures c where c.id = closure_id));
create policy reopen_read on public.closure_reopen_log for select to authenticated using (exists (select 1 from public.monthly_closures c where c.id = closure_id));
create policy reopen_insert on public.closure_reopen_log for insert to authenticated with check (reopened_by = auth.uid() and app.my_role() in ('super_admin','agency_mgmt'));

-- Client approvals
create policy ca_read on public.client_approvals for select to authenticated using (app.can_see_project(project_id));
create policy ca_insert on public.client_approvals for insert to authenticated with check (app.can('approvals','create') and app.can_see_project(project_id));
create policy ca_respond on public.client_approvals for update to authenticated using (
  (app.my_role() = 'client_admin' and app.can_see_project(project_id) and status = 'Pending') or app.can_manage_project(project_id));

-- Reports: clients see published reports only.
create policy rpt_read on public.reports for select to authenticated using (app.can_see_project(project_id) and (not app.is_client() or status = 'Published'));
create policy rpt_write on public.reports for all to authenticated using (app.can('reports','edit') and app.can_see_project(project_id)) with check (app.can('reports','create') and app.can_see_project(project_id));
create policy rptl_read on public.report_links for select to authenticated using (exists (select 1 from public.reports r where r.id = report_id));
create policy rptl_write on public.report_links for all to authenticated using (exists (select 1 from public.reports r where r.id = report_id and app.can('reports','edit')));

-- Documents: clients see approved, client-visible documents only.
create policy doc_read on public.documents for select to authenticated using (app.can_see_project(project_id) and (not app.is_client() or (client_visible and approved)));
create policy doc_write on public.documents for all to authenticated using (app.can('documents','edit') and app.can_see_project(project_id)) with check (app.can('documents','create') and app.can_see_project(project_id));

-- Billing: finance/management/admin; client admins see their company's issued invoices.
create policy inv_read on public.invoices for select to authenticated using (
  (app.can('finance','view') and not app.is_client())
  or (app.my_role() = 'client_admin' and company_id = (select company_id from public.profiles where id = auth.uid()) and status in ('Generated','Sent')));
create policy inv_insert on public.invoices for insert to authenticated with check (app.can('finance','create'));
create policy inv_update on public.invoices for update to authenticated using (app.can('finance','edit'));
create policy pay_read on public.payments for select to authenticated using (
  (app.can('finance','view') and not app.is_client())
  or exists (select 1 from public.invoices i where i.id = invoice_id and app.my_role() = 'client_admin'
             and i.company_id = (select company_id from public.profiles where id = auth.uid())));
create policy pay_insert on public.payments for insert to authenticated with check (app.can('finance','create'));

-- Notifications: own only.
create policy ntf_read on public.notifications for select to authenticated using (user_id = auth.uid());
create policy ntf_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy ntfp_own on public.notification_preferences for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Activity log: append-only; readable by admin/management (all) and project members (their projects).
create policy act_read on public.activity_log for select to authenticated using (
  app.can('activity','view') or (project_id is not null and not app.is_client() and app.can_see_project(project_id)));
create policy act_insert on public.activity_log for insert to authenticated with check (user_id = auth.uid());
-- No update/delete policies: the audit trail cannot be edited or removed by any application role.

-- =====================================================================================
-- 12. Reference data
-- =====================================================================================
insert into public.roles (key, label, role_group, is_client) values
  ('super_admin','Super Admin','admin',false), ('agency_mgmt','Agency Management','management',false),
  ('account_manager','Account Manager','manager',false), ('project_manager','Project Manager','manager',false),
  ('seo_tl','SEO Team Leader','lead',false), ('content_tl','Content Team Leader','lead',false),
  ('tech_tl','Technical Team Leader','lead',false), ('outreach_tl','Outreach Team Leader','lead',false),
  ('seo_exec','SEO Executive','executive',false), ('content_exec','Content Executive','executive',false),
  ('tech_exec','Technical Executive','executive',false), ('outreach_exec','Outreach Executive','executive',false),
  ('qa_exec','QA Executive','qa',false), ('finance_exec','Finance Executive','finance',false),
  ('client_admin','Client Admin','client',true), ('client_viewer','Client Viewer','client',true);

insert into public.settings (agency_name) values ('Sutram');
-- role_permissions rows are generated from MATRIX in src/core/permissions.ts (see README → "Moving to Supabase").
