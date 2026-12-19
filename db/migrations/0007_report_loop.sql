CREATE TABLE "photo_flags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"photo_id" uuid NOT NULL,
	"flagger" text NOT NULL,
	"reason" text NOT NULL,
	"weight" real NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "photo_flags_reason" CHECK ("photo_flags"."reason" in ('person', 'private', 'unrelated', 'offensive'))
);
--> statement-breakpoint
CREATE TABLE "report_push" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_push_endpoint_https" CHECK ("report_push"."endpoint" like 'https://%' and length("report_push"."endpoint") <= 1024)
);
--> statement-breakpoint
ALTER TABLE "photos" ADD COLUMN "hidden_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "update_unseen" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "photo_flags" ADD CONSTRAINT "photo_flags_photo_id_photos_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."photos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_push" ADD CONSTRAINT "report_push_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "photo_flags_photo_flagger_key" ON "photo_flags" USING btree ("photo_id","flagger");--> statement-breakpoint
CREATE UNIQUE INDEX "report_push_user_endpoint_key" ON "report_push" USING btree ("user_id","endpoint");--> statement-breakpoint
-- The API role reads and writes the two new tables; the console and snapshot roles get nothing (THREAT_MODEL §6.7).
GRANT SELECT, INSERT, UPDATE, DELETE ON photo_flags, report_push TO app_rw;
