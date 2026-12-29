ALTER TABLE "garmin_connections" ADD COLUMN "usage_day" text;--> statement-breakpoint
ALTER TABLE "garmin_connections" ADD COLUMN "usage_requests" integer DEFAULT 0 NOT NULL;