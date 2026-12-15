CREATE TABLE "reminder_completions" (
	"reminder_id" uuid NOT NULL,
	"occurrence_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reminder_completions_reminder_id_occurrence_date_pk" PRIMARY KEY("reminder_id","occurrence_date")
);
--> statement-breakpoint
CREATE TABLE "reminders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title" varchar(120) NOT NULL,
	"notes" varchar(1000),
	"date" date,
	"time" time,
	"recurrence" varchar(16) DEFAULT 'none' NOT NULL,
	"weekdays" smallint[],
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reminders_recurrence_check" CHECK ("reminders"."recurrence" IN ('none', 'daily', 'weekly', 'monthly')),
	CONSTRAINT "reminders_recurring_needs_date_check" CHECK ("reminders"."recurrence" = 'none' OR "reminders"."date" IS NOT NULL),
	CONSTRAINT "reminders_weekdays_check" CHECK (("reminders"."recurrence" = 'weekly' AND "reminders"."weekdays" IS NOT NULL AND cardinality("reminders"."weekdays") > 0) OR ("reminders"."recurrence" <> 'weekly' AND "reminders"."weekdays" IS NULL)),
	CONSTRAINT "reminders_time_needs_date_check" CHECK ("reminders"."time" IS NULL OR "reminders"."date" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "reminder_completions" ADD CONSTRAINT "reminder_completions_reminder_id_reminders_id_fk" FOREIGN KEY ("reminder_id") REFERENCES "public"."reminders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reminders_user_id_idx" ON "reminders" USING btree ("user_id");