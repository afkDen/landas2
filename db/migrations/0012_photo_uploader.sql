ALTER TABLE "photos" ADD COLUMN "uploader_id" uuid;--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_uploader_id_users_id_fk" FOREIGN KEY ("uploader_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "photos_uploader_idx" ON "photos" USING btree ("uploader_id");
--> statement-breakpoint
-- Photos already stored: a waiting photo's path starts with its report's submission key, which names the sender even
-- after a merge. A shown photo belongs to the report's sender unless another report was merged into that one.
UPDATE "photos" p SET "uploader_id" = r."reporter_id" FROM "reports" r
	WHERE p."private_key" LIKE 'pending/%' AND length(split_part(substr(p."private_key", 9), '-', 1)) = 16
	AND left(r."submission_key", 16) = split_part(substr(p."private_key", 9), '-', 1);
--> statement-breakpoint
UPDATE "photos" p SET "uploader_id" = r."reporter_id" FROM "reports" r
	WHERE p."uploader_id" IS NULL AND r."id" = p."report_id"
	AND NOT EXISTS (SELECT 1 FROM "reports" m WHERE m."merged_into" = p."report_id");
