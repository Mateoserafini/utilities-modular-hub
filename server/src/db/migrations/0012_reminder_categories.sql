CREATE TABLE "reminder_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" varchar(40) NOT NULL,
	"color" char(7) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reminders" ADD COLUMN "category_id" uuid;--> statement-breakpoint
ALTER TABLE "reminder_categories" ADD CONSTRAINT "reminder_categories_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reminder_categories_user_name_unique" ON "reminder_categories" USING btree ("user_id",lower("name"));--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_category_id_reminder_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."reminder_categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reminders_category_id_idx" ON "reminders" USING btree ("category_id");--> statement-breakpoint
INSERT INTO "reminder_categories" ("user_id", "name", "color")
SELECT u."id", d."name", d."color"
FROM "users" u
CROSS JOIN (VALUES ('Salud', '#c24136'), ('Trabajo', '#2576a6'), ('Casa', '#d9a426'), ('Pagos', '#2b7a4b'), ('Personal', '#884c9e')) AS d("name", "color");
