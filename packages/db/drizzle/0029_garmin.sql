CREATE TABLE "garmin_connections" (
	"user_id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"auto" boolean DEFAULT true NOT NULL,
	"started_at" timestamp with time zone,
	"skipped" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "garmin_activity_id" text;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "avg_heart_rate" integer;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "climb_m" integer;--> statement-breakpoint
ALTER TABLE "garmin_connections" ADD CONSTRAINT "garmin_connections_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;