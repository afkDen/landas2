-- places and stations: stable station and facility ids from data/stations, planned repairs, who said it last, venue scope.
ALTER TABLE "facilities" ADD COLUMN "planned_from" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "facilities" ADD COLUMN "key" text;--> statement-breakpoint
ALTER TABLE "facilities" ADD COLUMN "source" text DEFAULT 'walker' NOT NULL;--> statement-breakpoint
ALTER TABLE "stations" ADD COLUMN "slug" text;--> statement-breakpoint
ALTER TABLE "stations" ADD COLUMN "psgc_code" text;--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "psgc_code" text;--> statement-breakpoint
CREATE UNIQUE INDEX "facilities_key_key" ON "facilities" USING btree ("key");--> statement-breakpoint
CREATE UNIQUE INDEX "stations_slug_key" ON "stations" USING btree ("slug");--> statement-breakpoint
ALTER TABLE "facilities" ADD CONSTRAINT "facilities_status" CHECK ("facilities"."status" in ('working', 'out_of_order', 'planned_closure', 'unknown'));--> statement-breakpoint
ALTER TABLE "facilities" ADD CONSTRAINT "facilities_source" CHECK ("facilities"."source" in ('walker', 'venue_manager'));--> statement-breakpoint
ALTER TABLE "facilities" ADD CONSTRAINT "facilities_planned" CHECK ("facilities"."planned_from" is null or "facilities"."planned_until" is null or "facilities"."planned_from" < "facilities"."planned_until");