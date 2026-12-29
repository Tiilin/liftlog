ALTER TABLE "cheers" ADD COLUMN "reply" text;--> statement-breakpoint
ALTER TABLE "cheers" ADD COLUMN "replied_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cheers" ADD COLUMN "reply_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "friendships" ADD COLUMN "accepted_seen_at" timestamp with time zone;--> statement-breakpoint
-- Friends from before this existed are no news.
UPDATE "friendships" SET "accepted_seen_at" = now() WHERE "accepted_at" IS NOT NULL;
