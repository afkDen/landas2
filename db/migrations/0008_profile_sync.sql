CREATE TABLE "sync_consents" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"version" text NOT NULL,
	"consented_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_sync_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sync_consents_version_shape" CHECK ("sync_consents"."version" ~ '^backup-[0-9]{1,3}$')
);
--> statement-breakpoint
CREATE TABLE "synced_items" (
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"item_id" text NOT NULL,
	"rev" integer DEFAULT 1 NOT NULL,
	"body" "bytea",
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "synced_items_user_id_kind_item_id_pk" PRIMARY KEY("user_id","kind","item_id"),
	CONSTRAINT "synced_items_kind" CHECK ("synced_items"."kind" in ('profile', 'place', 'shortcut')),
	CONSTRAINT "synced_items_item_id_length" CHECK (length("synced_items"."item_id") between 1 and 128),
	CONSTRAINT "synced_items_body_size" CHECK ("synced_items"."body" is null or octet_length("synced_items"."body") <= 4096),
	CONSTRAINT "synced_items_rev_positive" CHECK ("synced_items"."rev" >= 1)
);
--> statement-breakpoint
ALTER TABLE "sync_consents" ADD CONSTRAINT "sync_consents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "synced_items" ADD CONSTRAINT "synced_items_user_id_sync_consents_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."sync_consents"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Backup of needs and saved places (SPEC AC5, AC25). Only the API role reads and writes these two tables. The console
-- and snapshot roles get nothing: a mobility profile is health information (THREAT_MODEL §5.5, §6.7).
GRANT SELECT, INSERT, UPDATE, DELETE ON sync_consents, synced_items TO app_rw;
--> statement-breakpoint
REVOKE ALL ON sync_consents, synced_items FROM console_ro, snapshot_ro;
