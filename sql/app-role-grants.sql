DO $$
DECLARE
  app_role text := coalesce(nullif(current_setting('drillmap.app_role', true), ''), 'drillmap_app');
  table_owner name;
BEGIN
  SELECT r.rolname INTO table_owner FROM pg_class c JOIN pg_roles r ON r.oid = c.relowner
    WHERE c.oid = 'public.accounts'::regclass;
  IF table_owner <> current_user THEN
    EXECUTE format('SET LOCAL ROLE %I', table_owner);
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = app_role) THEN
    RAISE EXCEPTION 'The app role does not exist. Run sql/app-role.sql as the Neon owner first.';
  END IF;
  IF EXISTS (
    SELECT FROM pg_roles r WHERE r.rolname = app_role AND (
      r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls
      OR r.rolinherit OR NOT r.rolcanlogin
      OR EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid)
      OR EXISTS (SELECT FROM pg_shdepend WHERE refclassid = 'pg_authid'::regclass AND refobjid = r.oid AND deptype = 'o')
    )
  ) THEN
    RAISE EXCEPTION 'The app role must have no administration rights, memberships, or owned objects.';
  END IF;
  REVOKE ALL PRIVILEGES ON TABLE public.accounts, public.students,
    public.analytics_snapshots, public.practice_test_results, public.weekly_schedules, public.activity_check_ins, public.action_counters, public.running_scans,
    public.scan_settings, public.scan_spending, public.pending_signups, public.reset_tokens, public.security_log, public.deletion_list,
    public.billing_records, public.free_weeks, public.used_free_weeks, public.stripe_messages, public.test_months FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.prune_security_log(), public.prune_deletion_list(), public.prune_used_free_weeks(), public.prune_stripe_messages(), public.is_on_deletion_list(uuid), public.keep_deleting_mark() FROM PUBLIC;
  EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.accounts, public.students, public.analytics_snapshots, public.practice_test_results, public.weekly_schedules, public.activity_check_ins, public.action_counters, public.running_scans, public.scan_settings, public.scan_spending, public.pending_signups, public.reset_tokens, public.security_log, public.deletion_list, public.billing_records, public.free_weeks, public.used_free_weeks, public.stripe_messages, public.test_months FROM %I', app_role);
  EXECUTE format('REVOKE ALL ON FUNCTION public.prune_security_log(), public.prune_deletion_list(), public.prune_used_free_weeks(), public.prune_stripe_messages(), public.is_on_deletion_list(uuid) FROM %I', app_role);
  EXECUTE format('REVOKE ALL ON FUNCTION public.log_admin_role_change(), public.log_emergency_switch() FROM %I', app_role);
  EXECUTE format('GRANT SELECT, DELETE, INSERT (email, name, google_id, password_hash), UPDATE (simulated_date, session_version, password_hash, deleting_since, last_signed_in_at, inactive_warning_sent_at) ON TABLE public.accounts TO %I', app_role);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.students, public.analytics_snapshots, public.practice_test_results, public.activity_check_ins, public.action_counters TO %I', app_role);
  EXECUTE format('GRANT SELECT, INSERT, DELETE ON TABLE public.weekly_schedules, public.running_scans TO %I', app_role);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.scan_spending, public.pending_signups, public.reset_tokens TO %I', app_role);
  EXECUTE format('GRANT SELECT ON TABLE public.scan_settings TO %I', app_role);
  EXECUTE format('GRANT INSERT (event, result, route, account_id, ip_address, email_hash, error_code, error_type, row_count) ON TABLE public.security_log TO %I', app_role);
  EXECUTE format('GRANT INSERT (account_id, email_hash) ON TABLE public.deletion_list TO %I', app_role);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON TABLE public.billing_records TO %I', app_role);
  EXECUTE format('GRANT SELECT, INSERT ON TABLE public.stripe_messages TO %I', app_role);
  EXECUTE format('GRANT SELECT, INSERT ON TABLE public.free_weeks, public.used_free_weeks TO %I', app_role);
  EXECUTE format('GRANT SELECT, INSERT, DELETE ON TABLE public.test_months TO %I', app_role);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.prune_security_log(), public.prune_deletion_list(), public.prune_used_free_weeks(), public.prune_stripe_messages(), public.is_on_deletion_list(uuid) TO %I', app_role);
END;
$$;
