CREATE TABLE "routine_shares" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"routine_id" uuid NOT NULL,
	"owner_id" text NOT NULL,
	"friend_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"accepted_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "routine_shares" ADD CONSTRAINT "routine_shares_routine_id_routines_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."routines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_shares" ADD CONSTRAINT "routine_shares_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_shares" ADD CONSTRAINT "routine_shares_friend_id_user_id_fk" FOREIGN KEY ("friend_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "routine_shares_routine_friend_idx" ON "routine_shares" USING btree ("routine_id","friend_id");--> statement-breakpoint
CREATE INDEX "routine_shares_friend_idx" ON "routine_shares" USING btree ("friend_id","updated_at");--> statement-breakpoint
CREATE INDEX "routine_shares_owner_idx" ON "routine_shares" USING btree ("owner_id","updated_at");