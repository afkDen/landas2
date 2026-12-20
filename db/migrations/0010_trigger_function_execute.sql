-- Trigger functions are never called by a role directly: PostgreSQL checks EXECUTE on a trigger function only when the
-- trigger is created (by the owner), not when it fires. New functions are executable by PUBLIC by default, so the
-- definer-rights audit chain function was runnable by every role, including console_ro and snapshot_ro. Calling a
-- trigger function outside a trigger fails, so nothing was exposed; this closes it anyway so that every definer
-- function a runtime role may run is one it was granted on purpose (server/db-grants.test.ts).
REVOKE ALL ON FUNCTION audit_log_chain() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION audit_log_reject_change() FROM PUBLIC;
