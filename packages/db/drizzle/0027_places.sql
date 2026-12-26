CREATE TYPE "public"."place_kind" AS ENUM('gym', 'home');--> statement-breakpoint
CREATE TABLE "places" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"kind" "place_kind" NOT NULL,
	"gear" jsonb NOT NULL,
	"dumbbells" jsonb,
	"kettlebells" jsonb,
	"bar_kg" real NOT NULL,
	"plates_kg" jsonb NOT NULL,
	"max_bar_kg" real,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "routines" ADD COLUMN "place_id" uuid;--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "places_user_synced_idx" ON "places" USING btree ("user_id","synced_at");