-- Extensions live in the `extensions` schema (Supabase convention; mirrored locally).
CREATE SCHEMA IF NOT EXISTS extensions;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS citext WITH SCHEMA extensions;--> statement-breakpoint
DO $$ BEGIN
  CREATE DOMAIN public.citext_email AS extensions.citext;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
