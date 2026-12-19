-- One paste for the SQL editor: migrations 0005 (grants) and 0004 (launch hardening) together.
-- Explicit table grants. Projects that do not expose new tables to the API automatically left
-- place_notes (0003) and the client logs (0004) unreadable from the app. Row level security still
-- decides which rows each user can touch; these grants only open the doors RLS then guards.
grant select on public.place_notes to anon, authenticated;
grant insert, delete on public.place_notes to authenticated;
grant insert on public.place_note_reports to authenticated;
grant select on public.place_note_summary to anon, authenticated;

-- Launch hardening (17 Dec 2026):
--   1. partner waitlist: the app never writes to it, so close the open anonymous insert (spam door).
--   2. anonymous usage counts and error reports from the app: insert-only, size-capped, throttled.
--      No location, no account link: a random install id made on the phone.
--   3. moderation: a queue view for the dashboard, and an email to the owner on every report
--      (sends only once a Resend key is put in Vault; until then it does nothing).

-- ---------------------------------------------------------------- 1. partner waitlist
drop policy if exists partner_interest_insert on public.partner_interest;

-- ---------------------------------------------------------------- 2. usage and errors
create table if not exists public.client_events (
  id          bigint generated always as identity primary key,
  install     uuid not null,
  name        text not null check (name in ('open','trip_logged','spot_saved','offline_saved','note_posted','export')),
  platform    text check (platform in ('ios','android','web')),
  version     text check (char_length(version) <= 40),
  lang        text check (char_length(lang) <= 8),
  country     text check (char_length(country) <= 4),
  created_at  timestamptz not null default now()
);
create index if not exists client_events_day_idx on public.client_events(created_at, name);
create index if not exists client_events_install_idx on public.client_events(install, created_at);

create table if not exists public.client_errors (
  id          bigint generated always as identity primary key,
  install     uuid not null,
  message     text not null check (char_length(message) <= 500),
  stack       text check (char_length(stack) <= 4000),
  screen      text check (char_length(screen) <= 80),
  fatal       boolean not null default false,
  platform    text check (platform in ('ios','android','web')),
  version     text check (char_length(version) <= 40),
  created_at  timestamptz not null default now()
);
create index if not exists client_errors_day_idx on public.client_errors(created_at);
create index if not exists client_errors_install_idx on public.client_errors(install, created_at);

-- A phone cannot flood: 300 events and 50 errors a day per install.
create or replace function public.client_throttle() returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  new.created_at := now();
  if tg_table_name = 'client_events' then
    select count(*) into n from public.client_events where install = new.install and created_at > now() - interval '1 day';
    if n >= 300 then return null; end if;
  else
    select count(*) into n from public.client_errors where install = new.install and created_at > now() - interval '1 day';
    if n >= 50 then return null; end if;
  end if;
  return new;
end $$;
drop trigger if exists client_events_throttle on public.client_events;
create trigger client_events_throttle before insert on public.client_events for each row execute function public.client_throttle();
drop trigger if exists client_errors_throttle on public.client_errors;
create trigger client_errors_throttle before insert on public.client_errors for each row execute function public.client_throttle();

alter table public.client_events enable row level security;
alter table public.client_errors enable row level security;
create policy client_events_insert on public.client_events for insert to anon, authenticated with check (true);
create policy client_errors_insert on public.client_errors for insert to anon, authenticated with check (true);
-- No select policy: read only in the dashboard.

-- Old rows go after 13 months (usage) and 90 days (errors).
create or replace function public.prune_client_logs() returns void language sql security definer set search_path = public as $$
  delete from public.client_events where created_at < now() - interval '13 months';
  delete from public.client_errors where created_at < now() - interval '90 days';
$$;
revoke all on function public.prune_client_logs() from public, anon, authenticated;

-- Dashboard views (no grants to the app roles).
create or replace view public.usage_daily as
  select date_trunc('day', created_at)::date as day, name, count(distinct install) as installs, count(*) as events
    from public.client_events group by 1, 2 order by 1 desc, 2;
create or replace view public.errors_daily as
  select date_trunc('day', created_at)::date as day, version, platform, left(message, 120) as message, count(*) as n, count(distinct install) as installs
    from public.client_errors group by 1, 2, 3, 4 order by 1 desc, 5 desc;
revoke all on public.usage_daily, public.errors_daily from anon, authenticated;

-- ---------------------------------------------------------------- 3. moderation
create or replace view public.moderation_queue as
  select n.id, n.place_key, n.body, n.rating, n.tags, n.hidden, n.reports, n.created_at,
         array_agg(r.reason order by r.created_at) as reasons, max(r.created_at) as last_report
    from public.place_notes n join public.place_note_reports r on r.note_id = n.id
   group by n.id order by max(r.created_at) desc;
revoke all on public.moderation_queue from anon, authenticated;

-- Email on each report through Resend. Put two secrets in Vault to switch it on:
--   select vault.create_secret('<resend api key>', 'resend_api_key');
--   select vault.create_secret('info@spaceexcelai.com', 'moderation_email');
create extension if not exists pg_net with schema extensions;
create or replace function public.notify_report() returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare k text; to_addr text; body text;
begin
  select decrypted_secret into k from vault.decrypted_secrets where name = 'resend_api_key';
  select decrypted_secret into to_addr from vault.decrypted_secrets where name = 'moderation_email';
  if k is null or to_addr is null then return new; end if;
  select format('Report (%s) on note %s: %s', new.reason, n.id, left(n.body, 300)) into body from public.place_notes n where n.id = new.note_id;
  perform net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || k, 'Content-Type', 'application/json'),
    body := jsonb_build_object('from', 'ANGLERFOLK <reports@spaceexcelai.com>', 'to', to_addr, 'subject', 'ANGLERFOLK: note reported', 'text', coalesce(body, '') || E'\n\nReview: Supabase > SQL > select * from moderation_queue;')
  );
  return new;
exception when others then
  return new; -- a mail problem must never block a report
end $$;
drop trigger if exists place_note_report_mail on public.place_note_reports;
create trigger place_note_report_mail after insert on public.place_note_reports for each row execute function public.notify_report();

grant insert on public.client_events, public.client_errors to anon, authenticated;
-- done
select 'ok' as result;
