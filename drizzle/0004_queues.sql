-- Milestone 2: worker bookkeeping and Supabase Queues (spec §6 "Queues").

-- worker_ticks is a system table: RLS on, no policies, so only server code can read it.
ALTER TABLE public.worker_ticks ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.worker_ticks FROM anon, authenticated;--> statement-breakpoint

-- pgmq ships with Supabase. The local PGlite database has a compatible shim installed by
-- lib/db/core/local-bootstrap.ts before migrations run, so this is skipped there.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pgmq') THEN
    CREATE EXTENSION IF NOT EXISTS pgmq;
  END IF;
END $$;--> statement-breakpoint

-- One queue per pipeline stage, each with a dead-letter queue. pgmq.create is idempotent.
DO $$
DECLARE q text;
BEGIN
  FOREACH q IN ARRAY ARRAY['poll_board','qualify_posting','fetch_website','research_company','verify_claims','score_company','draft_email','deliver'] LOOP
    PERFORM pgmq.create(q);
    PERFORM pgmq.create(q || '_dlq');
  END LOOP;
END $$;
