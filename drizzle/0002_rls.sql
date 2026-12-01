-- Row level security, auth.users links and the append-only audit log (spec §6, §10).
--
-- Model: user-facing server code runs inside withUserDb(), which does
--   SET LOCAL ROLE authenticated + request.jwt.claims = {"sub": <user id>}
-- so these policies apply. The worker and bootstrap code use the owner connection.

CREATE OR REPLACE FUNCTION public.is_workspace_member(ws uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.workspace_id = ws AND m.user_id = auth.uid()
  );
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.is_workspace_member(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.is_workspace_member(uuid) TO authenticated;--> statement-breakpoint

ALTER TABLE public.workspace_members
  ADD CONSTRAINT workspace_members_user_id_auth_users_fk
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;--> statement-breakpoint

-- Enable RLS on every table, then add the standard "member of workspace" policy to every
-- workspace-scoped table except the ones with stricter rules below.
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;

  FOR t IN
    SELECT c.table_name FROM information_schema.columns c
    JOIN information_schema.tables tb
      ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name AND tb.table_type = 'BASE TABLE'
    WHERE c.table_schema = 'public' AND c.column_name = 'workspace_id'
      AND c.table_name NOT IN ('workspace_members', 'audit_logs', 'oauth_tokens')
  LOOP
    EXECUTE format(
      'CREATE POLICY "member of workspace" ON public.%I FOR ALL TO authenticated '
      'USING (public.is_workspace_member(workspace_id)) '
      'WITH CHECK (public.is_workspace_member(workspace_id))',
      t.table_name);
  END LOOP;
END $$;--> statement-breakpoint

-- workspaces: members can read and rename; creation happens through bootstrap code.
CREATE POLICY "member can read workspace" ON public.workspaces
  FOR SELECT TO authenticated USING (public.is_workspace_member(id));--> statement-breakpoint
CREATE POLICY "member can update workspace" ON public.workspaces
  FOR UPDATE TO authenticated
  USING (public.is_workspace_member(id)) WITH CHECK (public.is_workspace_member(id));--> statement-breakpoint

-- workspace_members: read-only for members; membership changes go through server code.
CREATE POLICY "member can read memberships" ON public.workspace_members
  FOR SELECT TO authenticated USING (public.is_workspace_member(workspace_id));--> statement-breakpoint

-- prompt_versions is global (prompt files ship with the code).
CREATE POLICY "authenticated can read prompt versions" ON public.prompt_versions
  FOR SELECT TO authenticated USING (true);--> statement-breakpoint

-- oauth_tokens: no policy for `authenticated` at all. Only the owner connection, used
-- after a session check, can read encrypted refresh tokens.

-- audit_logs: append-only. Members can read and insert their own entries; nobody can
-- update, delete or truncate (enforced by a trigger, which also binds the table owner).
CREATE POLICY "member can read audit log" ON public.audit_logs
  FOR SELECT TO authenticated USING (public.is_workspace_member(workspace_id));--> statement-breakpoint
CREATE POLICY "member can append audit log" ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_member(workspace_id) AND user_id = auth.uid());--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.audit_logs_append_only()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only (% rejected)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;--> statement-breakpoint
CREATE TRIGGER audit_logs_no_update_delete
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.audit_logs_append_only();--> statement-breakpoint
CREATE TRIGGER audit_logs_no_truncate
  BEFORE TRUNCATE ON public.audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION public.audit_logs_append_only();--> statement-breakpoint

-- Table privileges. Supabase grants these by default; stated explicitly so the local
-- database matches. `anon` gets nothing.
GRANT USAGE ON SCHEMA public TO authenticated;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;--> statement-breakpoint
REVOKE UPDATE, DELETE, TRUNCATE ON public.audit_logs FROM authenticated;--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
