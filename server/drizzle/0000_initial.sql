CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"token_hash" char(64) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"thanks_count" integer DEFAULT 0 NOT NULL,
	"suspended" boolean DEFAULT false NOT NULL,
	"suspended_at" timestamp with time zone,
	"last_seen_at" date,
	CONSTRAINT "accounts_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "accounts_token_hash_is_sha256" CHECK ("accounts"."token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "accounts_thanks_count_not_negative" CHECK ("accounts"."thanks_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "blocks" (
	"blocker_id" uuid NOT NULL,
	"blocked_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "blocks_pkey" PRIMARY KEY("blocker_id","blocked_id"),
	CONSTRAINT "blocks_not_self" CHECK ("blocks"."blocker_id" <> "blocks"."blocked_id")
);
--> statement-breakpoint
CREATE TABLE "report_messages" (
	"report_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"message_id" uuid NOT NULL,
	"from_side" text NOT NULL,
	"text" text NOT NULL,
	CONSTRAINT "report_messages_pkey" PRIMARY KEY("report_id","position"),
	CONSTRAINT "report_messages_position_in_range" CHECK ("report_messages"."position" BETWEEN 0 AND 49),
	CONSTRAINT "report_messages_from_side_known" CHECK ("report_messages"."from_side" IN ('reported', 'reporter')),
	CONSTRAINT "report_messages_text_length" CHECK (char_length("report_messages"."text") <= 1000)
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY NOT NULL,
	"reported_account_id" uuid NOT NULL,
	"reporter_account_id" uuid NOT NULL,
	"chat_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"unverified_count" integer DEFAULT 0 NOT NULL,
	"has_evidence" boolean NOT NULL,
	"priority" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"text_deleted_at" timestamp with time zone,
	CONSTRAINT "reports_reporter_chat_unique" UNIQUE("reporter_account_id","chat_id"),
	CONSTRAINT "reports_reason_known" CHECK ("reports"."reason" IN ('harassment', 'sexual', 'hate', 'spam', 'personal_info', 'minor', 'other')),
	CONSTRAINT "reports_status_known" CHECK ("reports"."status" IN ('open', 'dismissed', 'actioned')),
	CONSTRAINT "reports_unverified_count_not_negative" CHECK ("reports"."unverified_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "blocks" ADD CONSTRAINT "blocks_blocker_id_accounts_id_fk" FOREIGN KEY ("blocker_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blocks" ADD CONSTRAINT "blocks_blocked_id_accounts_id_fk" FOREIGN KEY ("blocked_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_messages" ADD CONSTRAINT "report_messages_report_id_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_reported_account_id_accounts_id_fk" FOREIGN KEY ("reported_account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_reporter_account_id_accounts_id_fk" FOREIGN KEY ("reporter_account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "blocks_blocked_idx" ON "blocks" USING btree ("blocked_id");--> statement-breakpoint
CREATE INDEX "reports_list_idx" ON "reports" USING btree ("status","priority" DESC NULLS LAST,"created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "reports_suspension_idx" ON "reports" USING btree ("reported_account_id","created_at") WHERE "reports"."has_evidence";--> statement-breakpoint
CREATE INDEX "reports_purge_idx" ON "reports" USING btree ("created_at") WHERE "reports"."text_deleted_at" IS NULL;