ALTER TABLE "photos" ADD COLUMN "bytes" integer;--> statement-breakpoint
ALTER TABLE "photos" ADD COLUMN "content_type" text;--> statement-breakpoint
ALTER TABLE "report_votes" ADD COLUMN "weight" real DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "trusted_origin" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "photos_one_per_report" ON "photos" USING btree ("report_id") WHERE "photos"."status" <> 'rejected';--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_status" CHECK ("reports"."status" in ('open', 'unconfirmed', 'held', 'pending', 'verified', 'cleared', 'rejected', 'merged'));--> statement-breakpoint
-- Reports that went live at once came from trusted accounts (server/reports/routes.ts before this change).
UPDATE "reports" SET "trusted_origin" = true WHERE "tier" = 'temporary' AND "status" = 'open';--> statement-breakpoint
-- A reporter can never confirm or clear their own report (THREAT_MODEL R2: unique index plus check).
CREATE FUNCTION report_votes_not_own() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.user_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM reports WHERE id = NEW.report_id AND reporter_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'reporters cannot vote on their own report' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER report_votes_not_own BEFORE INSERT OR UPDATE OF user_id, report_id ON "report_votes"
  FOR EACH ROW EXECUTE FUNCTION report_votes_not_own();
