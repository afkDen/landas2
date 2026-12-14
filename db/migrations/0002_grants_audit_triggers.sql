-- account: grants per role, the append-only audit log and its hash chain (docs/THREAT_MODEL.md §6.7, C8).
-- Everything here is owned by the migration (owner) role. Nothing at runtime uses that role.

-- Nobody gets anything by default.
REVOKE ALL ON SCHEMA public FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO app_rw, console_ro, snapshot_ro;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
--> statement-breakpoint

-- app_rw: the API. Read-write on operational tables, read-only on reference data, INSERT only on audit_log.
GRANT SELECT, INSERT, UPDATE, DELETE ON
  users, passkeys, sessions, recovery_codes, auth_challenges, roles,
  reports, report_votes, photos, segment_checks, repairs,
  stations, facilities, venues, mapathons, audit_tasks, audits,
  hatid_sessions, hatid_push, weather_overrides, rate_limits
TO app_rw;
--> statement-breakpoint
GRANT SELECT ON jurisdictions TO app_rw;
--> statement-breakpoint
GRANT INSERT ON audit_log TO app_rw;
--> statement-breakpoint
GRANT USAGE ON SEQUENCE audit_log_id_seq, segment_checks_id_seq TO app_rw;
--> statement-breakpoint

-- console_ro: console reads. Only reference data until console adds the k >= 5 views (console_cells and friends).
-- No grant on users, reports, report_votes, segment_checks, photos, sessions, passkeys, recovery_codes,
-- hatid_*, rate_limits or audit_log.
GRANT SELECT ON jurisdictions TO console_ro;
--> statement-breakpoint
-- snapshot_ro: monthly snapshot job. Gets SELECT on the snapshot views when console creates them; nothing else.

-- ------------------------------------------------------------------ audit log: append-only + hash chain

CREATE FUNCTION audit_log_chain() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  last_hash text;
BEGIN
  -- One writer at a time keeps the chain linear.
  PERFORM pg_advisory_xact_lock(hashtext('landas.audit_log'));
  SELECT hash INTO last_hash FROM public.audit_log ORDER BY id DESC LIMIT 1;
  NEW.at := clock_timestamp();
  NEW.prev_hash := coalesce(last_hash, 'genesis');
  NEW.hash := encode(sha256(convert_to(concat_ws('|',
    NEW.prev_hash, NEW.id::text, to_char(NEW.at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
    coalesce(NEW.actor_id::text, ''), coalesce(NEW.role, ''), NEW.action, coalesce(NEW.target, ''),
    coalesce(NEW.details::text, '')
  ), 'UTF8')), 'hex');
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER audit_log_chain BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION audit_log_chain();
--> statement-breakpoint
CREATE FUNCTION audit_log_reject_change() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only (% rejected)', TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER audit_log_no_update_delete BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_reject_change();
--> statement-breakpoint
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_reject_change();
--> statement-breakpoint

-- Read access for the admin screen without granting SELECT on the table: a paged, definer-rights function.
CREATE FUNCTION audit_log_page(before_id bigint, page_size integer)
RETURNS TABLE (id bigint, actor_id uuid, role text, action text, target text, details jsonb, at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT a.id, a.actor_id, a.role, a.action, a.target, a.details, a.at
  FROM public.audit_log a
  WHERE before_id IS NULL OR a.id < before_id
  ORDER BY a.id DESC
  LIMIT least(greatest(page_size, 1), 200);
$$;
--> statement-breakpoint
-- Recomputes the chain; returns the id of the first broken row, or NULL when the chain is intact.
CREATE FUNCTION audit_log_verify() RETURNS bigint
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  r record;
  expected_prev text := 'genesis';
  computed text;
BEGIN
  FOR r IN SELECT * FROM public.audit_log ORDER BY id LOOP
    IF r.prev_hash IS DISTINCT FROM expected_prev THEN RETURN r.id; END IF;
    computed := encode(sha256(convert_to(concat_ws('|',
      r.prev_hash, r.id::text, to_char(r.at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
      coalesce(r.actor_id::text, ''), coalesce(r.role, ''), r.action, coalesce(r.target, ''),
      coalesce(r.details::text, '')
    ), 'UTF8')), 'hex');
    IF computed IS DISTINCT FROM r.hash THEN RETURN r.id; END IF;
    expected_prev := r.hash;
  END LOOP;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION audit_log_page(bigint, integer), audit_log_verify() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION audit_log_page(bigint, integer), audit_log_verify() TO app_rw;
