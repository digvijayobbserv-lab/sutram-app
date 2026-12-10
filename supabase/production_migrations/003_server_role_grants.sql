-- Sutram Phase A: least-privilege table access for the server's secret key (service_role).
-- Apply AFTER 002_phase_a_auth_isolation.sql, to the STAGING project first.
--
-- Why: newer Supabase projects no longer give service_role read/write access to tables
-- created by migrations. The Sutram account API (server/accounts.ts) uses the secret key,
-- after verifying the caller's session and agency role, so it needs explicit grants.
--
-- Scope: exactly the operations server/accounts.ts performs, nothing more.
--   * No DELETE or TRUNCATE on any table (audit history and payments stay intact).
--   * No access to employee_client_access or platform_subscription_payments (unused by the server).
--   * UPDATE is limited to the columns the server changes.
--   * No sequence grants: the only sequence backs an identity column, which does not
--     need a sequence privilege on INSERT.
--   * anon and authenticated (browser) privileges are not touched. RLS policies are not touched.
-- Forward-only and non-destructive: no rows are changed.

-- Start from nothing on Sutram tables (drops Supabase's default TRUNCATE/REFERENCES/TRIGGER/MAINTAIN).
revoke all on public.agencies, public.account_profiles, public.agency_memberships, public.clients,
  public.client_memberships, public.employee_directory, public.employee_client_access,
  public.agency_registration_requests, public.account_invitations, public.platform_owners,
  public.platform_subscriptions, public.platform_subscription_payments, public.account_audit_events
  from service_role;

-- Read access used for authorization checks and account screens.
grant select on public.agencies, public.account_profiles, public.agency_memberships,
  public.client_memberships, public.clients, public.employee_directory, public.account_invitations,
  public.agency_registration_requests, public.platform_owners, public.platform_subscriptions
  to service_role;

-- Inserts the server makes.
grant insert on public.agency_registration_requests, public.account_invitations, public.clients,
  public.employee_directory, public.account_audit_events to service_role;

-- Column-limited updates the server makes.
grant update (status, updated_at, rejection_reason, reviewed_by, reviewed_at)
  on public.agency_registration_requests to service_role;           -- expire, reject, review stamp
grant update (status, sent_at, expires_at, auth_user_id)
  on public.account_invitations to service_role;                     -- send, send_failed, revoke
grant update (role, status) on public.agency_memberships to service_role;  -- change access / suspend
grant update (role, status) on public.client_memberships to service_role;  -- change access / suspend
grant update (agency_id, name, department, designation, work_email, employee_code, source_key)
  on public.employee_directory to service_role;                      -- Employee Master upsert (same agency key)
