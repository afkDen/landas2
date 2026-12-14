-- account: PostGIS and the three runtime roles (docs/THREAT_MODEL.md §6.7, ARCHITECTURE.md §11.8).
-- Roles are created without LOGIN here; `npm run db:roles` gives each one a password and writes its
-- connection string to .env.local (never to stdout). The Neon owner role runs migrations only.
CREATE EXTENSION IF NOT EXISTS postgis;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rw') THEN
    CREATE ROLE app_rw NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'console_ro') THEN
    CREATE ROLE console_ro NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'snapshot_ro') THEN
    CREATE ROLE snapshot_ro NOLOGIN;
  END IF;
END
$$;
