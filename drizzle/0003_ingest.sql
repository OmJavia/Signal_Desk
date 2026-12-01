CREATE TABLE "worker_ticks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trigger" "run_trigger" NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"processed" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"error" text
);
--> statement-breakpoint
ALTER TABLE "ats_boards" ADD COLUMN "source_url" text;--> statement-breakpoint
ALTER TABLE "ats_boards" ADD COLUMN "last_job_count" integer;--> statement-breakpoint
ALTER TABLE "ats_boards" ADD COLUMN "poll_enqueued_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "job_postings" ADD COLUMN "posted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "signals" ADD COLUMN "prefilter_family" text;--> statement-breakpoint
ALTER TABLE "stage_events" ADD COLUMN "idempotency_key" text;--> statement-breakpoint
ALTER TABLE "stage_events" ADD COLUMN "run_id" uuid;--> statement-breakpoint
CREATE INDEX "worker_ticks_started_idx" ON "worker_ticks" USING btree ("started_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "stage_events" ADD CONSTRAINT "stage_events_run_id_pipeline_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."pipeline_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "stage_events_succeeded_key_uq" ON "stage_events" USING btree ("stage","idempotency_key") WHERE "stage_events"."status" = 'succeeded' and "stage_events"."idempotency_key" is not null;