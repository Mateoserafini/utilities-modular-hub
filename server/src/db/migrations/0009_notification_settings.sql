CREATE TABLE "notification_deliveries" (
	"user_id" uuid NOT NULL,
	"kind" varchar(32) NOT NULL,
	"ref_key" varchar(80) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_deliveries_user_id_kind_ref_key_pk" PRIMARY KEY("user_id","kind","ref_key")
);
--> statement-breakpoint
CREATE TABLE "notification_preferences" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"reminders_enabled" boolean DEFAULT true NOT NULL,
	"expenses_nudge_enabled" boolean DEFAULT false NOT NULL,
	"expenses_nudge_time" time DEFAULT '21:00' NOT NULL,
	"habits_nudge_enabled" boolean DEFAULT false NOT NULL,
	"habits_nudge_time" time DEFAULT '20:00' NOT NULL,
	"quiet_start" time,
	"quiet_end" time,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_preferences_quiet_check" CHECK (("notification_preferences"."quiet_start" IS NULL) = ("notification_preferences"."quiet_end" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "reminders" ADD COLUMN "notify_before_minutes" smallint DEFAULT 0;--> statement-breakpoint
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notification_deliveries_created_at_idx" ON "notification_deliveries" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_notify_before_check" CHECK ("reminders"."notify_before_minutes" BETWEEN 0 AND 1440);