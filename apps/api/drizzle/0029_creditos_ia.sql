CREATE TABLE "ai_billing_alerts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"period" date NOT NULL,
	"level" text NOT NULL,
	"used_pct" numeric(7, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_billing_alerts_level_check" CHECK ("ai_billing_alerts"."level" IN ('warning', 'exhausted')),
	CONSTRAINT "ai_billing_alerts_period_check" CHECK (extract(day FROM "ai_billing_alerts"."period") = 1)
);
--> statement-breakpoint
CREATE TABLE "ai_credit_ledger" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"period" date NOT NULL,
	"kind" text NOT NULL,
	"credits" numeric(14, 4) NOT NULL,
	"usd_cost" numeric(12, 8),
	"reservation_id" uuid,
	"ai_run_id" uuid,
	"created_by" text,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_credit_ledger_period_check" CHECK (extract(day FROM "ai_credit_ledger"."period") = 1),
	CONSTRAINT "ai_credit_ledger_kind_check" CHECK ("ai_credit_ledger"."kind" IN ('grant', 'adjust', 'reserve', 'settle', 'release')),
	CONSTRAINT "ai_credit_ledger_shape_check" CHECK (CASE "ai_credit_ledger"."kind"
        WHEN 'grant' THEN "ai_credit_ledger"."credits" >= 0 AND "ai_credit_ledger"."reservation_id" IS NULL
        WHEN 'adjust' THEN "ai_credit_ledger"."credits" <> 0 AND "ai_credit_ledger"."reservation_id" IS NULL AND "ai_credit_ledger"."note" IS NOT NULL
        WHEN 'reserve' THEN "ai_credit_ledger"."credits" <= 0 AND "ai_credit_ledger"."reservation_id" IS NOT NULL
        WHEN 'settle' THEN "ai_credit_ledger"."credits" <= 0 AND "ai_credit_ledger"."reservation_id" IS NOT NULL AND "ai_credit_ledger"."usd_cost" IS NOT NULL
        WHEN 'release' THEN "ai_credit_ledger"."credits" = 0 AND "ai_credit_ledger"."reservation_id" IS NOT NULL
        ELSE false END),
	CONSTRAINT "ai_credit_ledger_usd_check" CHECK ("ai_credit_ledger"."usd_cost" >= 0),
	CONSTRAINT "ai_credit_ledger_note_check" CHECK (length("ai_credit_ledger"."note") BETWEEN 1 AND 200),
	CONSTRAINT "ai_credit_ledger_created_by_check" CHECK (length("ai_credit_ledger"."created_by") BETWEEN 1 AND 120)
);
--> statement-breakpoint
CREATE TABLE "tenant_ai_billing" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"billing_mode" text DEFAULT 'platform' NOT NULL,
	"monthly_credits" numeric(14, 4) DEFAULT '0' NOT NULL,
	"markup" numeric(6, 3) DEFAULT '1.5' NOT NULL,
	"alert_threshold_pct" smallint DEFAULT 80 NOT NULL,
	"hard_limit" boolean DEFAULT true NOT NULL,
	"updated_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tenant_ai_billing_mode_check" CHECK ("tenant_ai_billing"."billing_mode" IN ('platform', 'byok')),
	CONSTRAINT "tenant_ai_billing_credits_check" CHECK ("tenant_ai_billing"."monthly_credits" >= 0),
	CONSTRAINT "tenant_ai_billing_markup_check" CHECK ("tenant_ai_billing"."markup" > 0 AND "tenant_ai_billing"."markup" <= 10),
	CONSTRAINT "tenant_ai_billing_alert_check" CHECK ("tenant_ai_billing"."alert_threshold_pct" BETWEEN 1 AND 99),
	CONSTRAINT "tenant_ai_billing_updated_by_check" CHECK (length("tenant_ai_billing"."updated_by") BETWEEN 1 AND 120)
);
--> statement-breakpoint
ALTER TABLE "ai_billing_alerts" ADD CONSTRAINT "ai_billing_alerts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_credit_ledger" ADD CONSTRAINT "ai_credit_ledger_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_ai_billing" ADD CONSTRAINT "tenant_ai_billing_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ai_billing_alerts_unique" ON "ai_billing_alerts" USING btree ("tenant_id","period","level");--> statement-breakpoint
CREATE INDEX "ai_credit_ledger_tenant_period_idx" ON "ai_credit_ledger" USING btree ("tenant_id","period","kind");--> statement-breakpoint
CREATE INDEX "ai_credit_ledger_settle_created_idx" ON "ai_credit_ledger" USING btree ("created_at") WHERE "ai_credit_ledger"."kind" = 'settle';--> statement-breakpoint
CREATE UNIQUE INDEX "ai_credit_ledger_grant_unique" ON "ai_credit_ledger" USING btree ("tenant_id","period") WHERE "ai_credit_ledger"."kind" = 'grant';--> statement-breakpoint
CREATE UNIQUE INDEX "ai_credit_ledger_reserve_unique" ON "ai_credit_ledger" USING btree ("reservation_id") WHERE "ai_credit_ledger"."kind" = 'reserve';--> statement-breakpoint
CREATE UNIQUE INDEX "ai_credit_ledger_settle_unique" ON "ai_credit_ledger" USING btree ("reservation_id") WHERE "ai_credit_ledger"."kind" = 'settle';--> statement-breakpoint
CREATE UNIQUE INDEX "ai_credit_ledger_release_unique" ON "ai_credit_ledger" USING btree ("reservation_id") WHERE "ai_credit_ledger"."kind" = 'release';