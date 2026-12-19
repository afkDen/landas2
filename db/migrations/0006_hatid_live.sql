ALTER TABLE "hatid_push" ADD COLUMN "role" text DEFAULT 'contact' NOT NULL;--> statement-breakpoint
ALTER TABLE "hatid_sessions" ADD COLUMN "still_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "hatid_sessions" ADD COLUMN "beat_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "hatid_sessions" ADD COLUMN "checkin_push_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "hatid_sessions" ADD COLUMN "stop_told_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "hatid_sessions" ADD COLUMN "overdue_told_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "hatid_sessions" ADD COLUMN "viewers" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "hatid_push_session_endpoint_key" ON "hatid_push" USING btree ("session_id","endpoint");--> statement-breakpoint
ALTER TABLE "hatid_push" ADD CONSTRAINT "hatid_push_role" CHECK ("hatid_push"."role" in ('contact', 'walker'));--> statement-breakpoint
ALTER TABLE "hatid_push" ADD CONSTRAINT "hatid_push_endpoint_https" CHECK ("hatid_push"."endpoint" like 'https://%' and length("hatid_push"."endpoint") <= 1024);--> statement-breakpoint
ALTER TABLE "hatid_sessions" ADD CONSTRAINT "hatid_sessions_viewers_cap" CHECK (cardinality("hatid_sessions"."viewers") <= 20);