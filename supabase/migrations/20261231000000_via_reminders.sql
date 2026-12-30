-- Email students 24 hours before a volunteering session (2026-12-30).
-- NOT yet applied to the live project. Additive: one table, three functions, one timer. Safe to run twice.
--
-- Every 5 minutes run_via_reminders() looks for reminders that are due. If there are any it calls the
-- via-reminders Edge Function, which takes them with claim_via_reminders(), sends them, and reports back
-- with finish_via_reminder(). Setup: supabase/README.md.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- One row per student per session. The start time is in the key, so a session that moves gets a new reminder.
create table if not exists public.via_reminders (
  role_id     uuid not null references public.via_roles (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  starts_at   timestamptz not null,
  tries       int not null default 1,
  claimed_at  timestamptz not null default now(),
  sent_at     timestamptz,
  error       text,
  primary key (role_id, user_id, starts_at)
);
alter table public.via_reminders enable row level security;   -- no policies: only the functions below use it
revoke all on public.via_reminders from anon, authenticated;

-- The password between the timer and the Edge Function. Made here, never shown.
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'via_reminders_secret') then
    perform vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'via_reminders_secret');
  end if;
end $$;

-- Who needs a reminder now: accepted (alone or in a group), session starts within 24 hours, not away,
-- not sent yet, and not tried in the last 30 minutes.
create or replace function public.via_reminders_due()
returns table (role_id uuid, user_id uuid, starts_at timestamptz)
language sql stable security definer set search_path = public as $$
  select distinct r.id, p.user_id, s.starts_at
    from via_roles r
    join organisations o on o.id = r.org_id and o.status = 'verified'
    cross join lateral unnest(via_role_dates(r)) d
    cross join lateral (select (d + r.start_time) at time zone 'Asia/Singapore' as starts_at) s
    join via_applications a on a.role_id = r.id and a.status = 'accepted'
    cross join lateral via_application_people(a.id) p
   where r.status <> 'closed'
     and s.starts_at > now() and s.starts_at <= now() + interval '24 hours'
     and not exists (select 1 from via_absences x where x.role_id = r.id and x.user_id = p.user_id and x.date = d)
     and not exists (select 1 from via_reminders m where m.role_id = r.id and m.user_id = p.user_id and m.starts_at = s.starts_at
                       and (m.sent_at is not null or m.claimed_at > now() - interval '30 minutes'));
$$;

-- The Edge Function takes up to 50. Two calls at once can't take the same reminder.
create or replace function public.claim_via_reminders(p_secret text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if p_secret is distinct from (select decrypted_secret from vault.decrypted_secrets where name = 'via_reminders_secret') then
    raise exception 'Not allowed';
  end if;
  with taken as (
    insert into via_reminders as m (role_id, user_id, starts_at)
    select d.role_id, d.user_id, d.starts_at from via_reminders_due() d order by d.starts_at limit 50
    on conflict (role_id, user_id, starts_at) do update set claimed_at = now(), tries = m.tries + 1
      where m.sent_at is null and m.claimed_at <= now() - interval '30 minutes'
    returning m.role_id, m.user_id, m.starts_at)
  select coalesce(jsonb_agg(jsonb_build_object(
      'role_id', t.role_id, 'user_id', t.user_id, 'starts_at', t.starts_at,
      'to', u.email, 'name', v.first_name, 'title', r.title, 'org', o.name,
      'day', to_char(t.starts_at at time zone 'Asia/Singapore', 'FMDy FMDD FMMon'),
      'start', to_char(r.start_time, 'FMHH12:MI am'), 'end', to_char(r.end_time, 'FMHH12:MI am'),
      'where', concat_ws(', ', nullif(r.room, ''), nullif(r.location, ''),
                 case when r.location = '' and r.mode = 'centre' then nullif(o.address, '') end)
    )), '[]') into v
  from taken t
  join auth.users u on u.id = t.user_id and u.email is not null
  join volunteer_profiles v on v.id = t.user_id
  join via_roles r on r.id = t.role_id
  join organisations o on o.id = r.org_id;
  return v;
end $$;

create or replace function public.finish_via_reminder(p_secret text, p_role uuid, p_user uuid, p_starts timestamptz, p_error text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_secret is distinct from (select decrypted_secret from vault.decrypted_secrets where name = 'via_reminders_secret') then
    raise exception 'Not allowed';
  end if;
  update via_reminders set sent_at = case when p_error is null then now() end, error = left(p_error, 300)
   where role_id = p_role and user_id = p_user and starts_at = p_starts and sent_at is null;
end $$;

create or replace function public.run_via_reminders()
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from via_reminders_due()) then return; end if;
  perform net.http_post(
    url     := 'https://jyznsezzathcxoutpglt.supabase.co/functions/v1/via-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret',
                 (select decrypted_secret from vault.decrypted_secrets where name = 'via_reminders_secret')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 60000);
end $$;

revoke all on function public.via_reminders_due(), public.run_via_reminders(), public.claim_via_reminders(text),
  public.finish_via_reminder(text, uuid, uuid, timestamptz, text) from public, anon, authenticated;
grant execute on function public.claim_via_reminders(text), public.finish_via_reminder(text, uuid, uuid, timestamptz, text) to service_role;

select cron.schedule('via-reminders', '*/5 * * * *', 'select public.run_via_reminders()');
