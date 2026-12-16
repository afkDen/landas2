ALTER TABLE "reports" ADD COLUMN "submission_key" text;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "submission_hash" text;--> statement-breakpoint
CREATE UNIQUE INDEX "reports_submission_key" ON "reports" USING btree ("submission_key");