CREATE TABLE "exchange_rates_cache" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"from_currency" char(3) NOT NULL,
	"to_currency" char(3) NOT NULL,
	"rate_type" varchar(32) NOT NULL,
	"rate" numeric(14, 4) NOT NULL,
	"source" varchar(60) NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "exchange_rates_cache_pair_unique" UNIQUE("from_currency","to_currency","rate_type")
);
