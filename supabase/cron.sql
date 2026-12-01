-- SignalDesk worker schedule for Supabase (spec §3). Run once in the SQL editor AFTER the
-- app is deployed at a public URL. Replace the two placeholders first.
--
-- Supabase Cron (pg_cron) calls a SQL function every minute; the function signs the request
-- with HMAC-SHA256 and sends it with pg_net. Secrets live in Supabase Vault, not in this file.

create extension if not exists pg_cron;
create extension if not exists pg_net;
create extension if not exists pgcrypto with schema extensions;

select vault.create_secret('https://YOUR-APP.vercel.app/api/worker/tick', 'signaldesk_worker_url');
select vault.create_secret('PASTE_WORKER_HMAC_SECRET_HERE', 'signaldesk_worker_secret');

create or replace function public.signaldesk_worker_tick()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  worker_url text := (select decrypted_secret from vault.decrypted_secrets where name = 'signaldesk_worker_url');
  secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'signaldesk_worker_secret');
  ts text := floor(extract(epoch from now()))::bigint::text;
  -- Sign the jsonb text form: pg_net sends jsonb::text, which normalises spacing.
  body text := ('{"source":"supabase-cron"}'::jsonb)::text;
  signature text := encode(extensions.hmac(ts || '.' || body, secret, 'sha256'), 'hex');
begin
  return net.http_post(
    url := worker_url,
    body := body::jsonb,
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-signaldesk-timestamp', ts,
      'x-signaldesk-signature', signature
    ),
    timeout_milliseconds := 55000
  );
end;
$$;

revoke all on function public.signaldesk_worker_tick() from public, anon, authenticated;

select cron.schedule('signaldesk-worker-tick', '* * * * *', $$ select public.signaldesk_worker_tick(); $$);

-- To stop:  select cron.unschedule('signaldesk-worker-tick');
