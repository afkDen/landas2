CREATE TABLE "hatid_ended" (
	"id" text PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	"ended_at" timestamp with time zone DEFAULT now() NOT NULL,
	"name_ciphertext" text,
	"purge_at" timestamp with time zone NOT NULL,
	CONSTRAINT "hatid_ended_id_shape" CHECK ("hatid_ended"."id" ~ '^[A-Za-z0-9_-]{22}$'),
	CONSTRAINT "hatid_ended_reason" CHECK ("hatid_ended"."reason" in ('arrived', 'stopped', 'expired')),
	CONSTRAINT "hatid_ended_name_len" CHECK ("hatid_ended"."name_ciphertext" is null or length("hatid_ended"."name_ciphertext") <= 600),
	CONSTRAINT "hatid_ended_cap_24h" CHECK ("hatid_ended"."purge_at" <= "hatid_ended"."ended_at" + interval '24 hours')
);
--> statement-breakpoint
ALTER TABLE "hatid_sessions" ADD COLUMN "name_ciphertext" text;--> statement-breakpoint
CREATE INDEX "hatid_ended_purge_idx" ON "hatid_ended" USING btree ("purge_at");--> statement-breakpoint
ALTER TABLE "hatid_sessions" ADD CONSTRAINT "hatid_sessions_name_len" CHECK ("hatid_sessions"."name_ciphertext" is null or length("hatid_sessions"."name_ciphertext") <= 600);--> statement-breakpoint
-- How a Hatid share ended (THREAT_MODEL H1, H2, H8). Only the API role reads and writes it; the console and snapshot
-- roles get nothing, like every hatid_* table. Rows hold no position, route or owner and are deleted at purge_at.
GRANT SELECT, INSERT, UPDATE, DELETE ON hatid_ended TO app_rw;
--> statement-breakpoint
REVOKE ALL ON hatid_ended FROM console_ro, snapshot_ro;
