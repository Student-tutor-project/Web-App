-- 2FA for every account (2026-12-19). Admins must use it (20261217000000_admin_2fa.sql);
-- organisations can choose to turn it on from the account page.
--
-- 1. mfa_ok(): true when this session has passed 2FA, or the account has no 2FA turned on.
--    The organisation functions (My roles, Post a role) now need it, so once an organisation
--    turns 2FA on, its password alone can't read or post roles, even with the page's code changed.
-- 2. Backup codes: 8 one-use codes for a lost phone. Only their SHA-256 hashes are stored.
--    mfa_new_backup_codes() makes a fresh set (needs a 2FA session; old codes stop working).
--    mfa_use_backup_code() works after the password step: a right code turns 2FA off for that
--    account, so the person can log in and set it up again on a new phone. Admins are then
--    asked to set it up again straight away (is_admin() still needs 2FA).
--    Wrong guesses are limited to 5 per hour per account.
-- Additive: no table or column is removed. Safe to run twice.

create or replace function public.mfa_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or not exists (select 1 from auth.mfa_factors where user_id = auth.uid() and status = 'verified')
$$;
revoke execute on function public.mfa_ok() from public, anon;
grant execute on function public.mfa_ok() to authenticated;

create table if not exists public.mfa_backup_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now(),
  used_at timestamptz
);
create index if not exists mfa_backup_codes_user on public.mfa_backup_codes (user_id);
create table if not exists public.mfa_backup_tries (
  user_id uuid not null references auth.users (id) on delete cascade,
  tried_at timestamptz not null default now()
);
create index if not exists mfa_backup_tries_user on public.mfa_backup_tries (user_id, tried_at);
-- Nobody reads or writes these tables directly: RLS on, no policies. Only the functions below.
alter table public.mfa_backup_codes enable row level security;
alter table public.mfa_backup_tries enable row level security;
revoke all on public.mfa_backup_codes, public.mfa_backup_tries from public, anon, authenticated;

-- Make 8 new backup codes (like "k7m2-q9xp-4tnw"). Shown once. Needs a session that passed 2FA.
create or replace function public.mfa_new_backup_codes()
returns text[] language plpgsql volatile security definer set search_path = '' as $$
declare
  v_abc constant text := 'abcdefghjkmnpqrstuvwxyz23456789';  -- no 0/o, 1/l/i look-alikes
  v_codes text[] := '{}'; v_code text; v_bytes bytea;
begin
  if auth.uid() is null then raise exception 'Log in first'; end if;
  if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then raise exception 'Enter your 2FA code first'; end if;
  delete from public.mfa_backup_codes where user_id = auth.uid();
  for i in 1..8 loop
    v_bytes := extensions.gen_random_bytes(12); v_code := '';
    for j in 0..11 loop
      v_code := v_code || substr(v_abc, 1 + get_byte(v_bytes, j) % length(v_abc), 1);
      if j in (3, 7) then v_code := v_code || '-'; end if;
    end loop;
    v_codes := v_codes || v_code;
    insert into public.mfa_backup_codes (user_id, code_hash)
    values (auth.uid(), encode(extensions.digest(replace(v_code, '-', ''), 'sha256'), 'hex'));
  end loop;
  return v_codes;
end $$;

-- How many unused backup codes the signed-in account has left (0 if 2FA is off).
create or replace function public.mfa_backup_left()
returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.mfa_backup_codes where user_id = auth.uid() and used_at is null
$$;

-- Lost phone: after the password step, a right backup code turns 2FA off for this account.
-- Returns true if the code worked. Never says why a code failed.
create or replace function public.mfa_use_backup_code(p_code text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare v_id uuid; v_clean text := lower(regexp_replace(coalesce(p_code, ''), '[^a-zA-Z0-9]', '', 'g'));
begin
  if auth.uid() is null then raise exception 'Log in first'; end if;
  if (select count(*) from public.mfa_backup_tries where user_id = auth.uid() and tried_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many tries. Wait an hour and try again.';
  end if;
  select id into v_id from public.mfa_backup_codes
   where user_id = auth.uid() and used_at is null
     and code_hash = encode(extensions.digest(v_clean, 'sha256'), 'hex')
   limit 1;
  if v_id is null then
    insert into public.mfa_backup_tries (user_id) values (auth.uid());
    return false;
  end if;
  update public.mfa_backup_codes set used_at = now() where id = v_id;
  delete from auth.mfa_factors where user_id = auth.uid();         -- 2FA off; challenges go with it
  delete from public.mfa_backup_codes where user_id = auth.uid();  -- the rest are void too
  delete from public.mfa_backup_tries where user_id = auth.uid();
  return true;
end $$;

revoke all on function public.mfa_new_backup_codes() from public, anon;
revoke all on function public.mfa_backup_left() from public, anon;
revoke all on function public.mfa_use_backup_code(text) from public, anon;
grant execute on function public.mfa_new_backup_codes() to authenticated;
grant execute on function public.mfa_backup_left() to authenticated;
grant execute on function public.mfa_use_backup_code(text) to authenticated;

-- Organisation functions now need mfa_ok(). Bodies are otherwise the same as 20261217120000.
create or replace function public.my_org_home()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.mfa_ok() then raise exception 'Enter your 2FA code first'; end if;
  return (select jsonb_build_object(
    'name', o.name, 'status', o.status, 'note', coalesce(o.decision_note, ''),
    'roles', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'title', r.title, 'subject', coalesce(r.subjects[1], ''), 'kids', coalesce(r.levels[1], ''),
        'start', to_char(r.start_time, 'HH24:MI'), 'end', to_char(r.end_time, 'HH24:MI'),
        'need', r.places, 'where', r.location, 'weeks', r.weeks, 'status', r.status,
        'dates', case when cardinality(r.dates) > 0 then to_jsonb(r.dates) else to_jsonb(array[r.starts_on]) end)
        order by r.starts_on, r.created_at)
      from via_roles r where r.org_id = o.id and r.status <> 'closed'), '[]'))
  from organisations o where o.id = my_org());
end $$;

create or replace function public.post_via_role(
  p_title text, p_subject text, p_level text, p_dates date[], p_start time, p_end time,
  p_places int, p_location text, p_weeks int default 1)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_org uuid := my_org(); v_dates date[]; v_id uuid;
begin
  if not public.mfa_ok() then raise exception 'Enter your 2FA code first'; end if;
  if v_org is null then raise exception 'Apply as an organisation first'; end if;
  if (select status from organisations where id = v_org) <> 'verified' then
    raise exception 'You can post once we''ve approved your organisation';
  end if;
  select array_agg(distinct d order by d) into v_dates from unnest(p_dates) d;
  if v_dates is null then raise exception 'Pick at least one date'; end if;
  if cardinality(v_dates) > 400 then raise exception 'Too many dates'; end if;
  if v_dates[1] < (now() at time zone 'Asia/Singapore')::date then raise exception 'Dates can''t be in the past'; end if;
  if length(trim(coalesce(p_title, ''))) not between 3 and 60 then raise exception 'Role name: 3 to 60 characters'; end if;
  if length(trim(coalesce(p_location, ''))) not between 3 and 160 then raise exception 'Add where volunteers should go'; end if;
  if p_places not between 1 and 8 then raise exception 'Students needed: 1 to 8'; end if;
  if p_end <= p_start and p_end <> '00:00' then raise exception 'End time must be after the start'; end if;

  insert into via_roles (org_id, title, subjects, levels, day, start_time, end_time, starts_on, mode, places, status,
                         dates, location, weeks)
  values (v_org, trim(p_title), array[left(trim(coalesce(p_subject, '')), 40)], array[left(trim(coalesce(p_level, '')), 40)],
          trim(to_char(v_dates[1], 'Day')) || 's', p_start,
          case when p_end = '00:00' then '24:00'::time else p_end end,
          v_dates[1], 'centre', p_places, 'open', v_dates, trim(p_location), least(52, greatest(1, coalesce(p_weeks, 1))))
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.my_org_home() from public, anon;
revoke all on function public.post_via_role(text, text, text, date[], time, time, int, text, int) from public, anon;
grant execute on function public.my_org_home() to authenticated;
grant execute on function public.post_via_role(text, text, text, date[], time, time, int, text, int) to authenticated;
