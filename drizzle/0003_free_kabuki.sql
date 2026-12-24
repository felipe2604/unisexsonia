CREATE TYPE "public"."appointment_view" AS ENUM('day', 'week', 'month');--> statement-breakpoint
CREATE TABLE "appointment_preferences" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"default_view" "appointment_view" DEFAULT 'week' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "appointment_preferences" ADD CONSTRAINT "appointment_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;