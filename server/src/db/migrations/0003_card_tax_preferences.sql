ALTER TABLE "users" ADD COLUMN "card_payment_mode" varchar(16) DEFAULT 'pesos' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "iibb_rate" numeric(5, 2) DEFAULT '2.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "exchange_rate_details" jsonb;