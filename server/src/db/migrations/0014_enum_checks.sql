ALTER TABLE "users" ADD CONSTRAINT "users_base_currency_check" CHECK ("users"."base_currency" IN ('ARS', 'USD', 'EUR'));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_theme_check" CHECK ("users"."theme" IN ('light', 'dark'));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_card_payment_mode_check" CHECK ("users"."card_payment_mode" IN ('pesos', 'dollars'));--> statement-breakpoint
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_type_check" CHECK ("expense_categories"."type" IN ('expense', 'income'));--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_type_check" CHECK ("transactions"."type" IN ('expense', 'income'));--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_currency_check" CHECK ("transactions"."currency" IN ('ARS', 'USD', 'EUR'));--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_base_currency_check" CHECK ("transactions"."base_currency" IN ('ARS', 'USD', 'EUR'));--> statement-breakpoint
ALTER TABLE "exchange_rates_cache" ADD CONSTRAINT "exchange_rates_cache_from_currency_check" CHECK ("exchange_rates_cache"."from_currency" IN ('USD'));--> statement-breakpoint
ALTER TABLE "exchange_rates_cache" ADD CONSTRAINT "exchange_rates_cache_to_currency_check" CHECK ("exchange_rates_cache"."to_currency" IN ('ARS'));--> statement-breakpoint
ALTER TABLE "exchange_rates_cache" ADD CONSTRAINT "exchange_rates_cache_rate_type_check" CHECK ("exchange_rates_cache"."rate_type" IN ('oficial', 'tarjeta'));--> statement-breakpoint
ALTER TABLE "habits" ADD CONSTRAINT "habits_frequency_type_check" CHECK ("habits"."frequency_type" IN ('daily', 'weekdays'));--> statement-breakpoint
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_kind_check" CHECK ("notification_deliveries"."kind" IN ('reminder', 'expenses_nudge', 'habits_nudge'));