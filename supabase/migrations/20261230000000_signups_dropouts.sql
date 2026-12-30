-- Sign-ups, approval limits, drop-outs and the levels a student can teach (2026-12-30).
-- NOT yet applied to the live project: run it when this change is merged, before the new pages go out.
-- Adds columns and one table; replaces some functions. No row is deleted. Safe to run twice.
--
-- Rules
--   * "Waitlisted" is not stored: it is a waiting application that doesn't fit in the places left.
--     The organisation still chooses who to approve.
--   * Dropping a role frees the place. Less than 24 hours before the next session there is no
--     replacement for that session: the place stays held until that session has started.
--   * On a role with several dates a student can also miss one session and keep their place.

alter table public.volunteer_profiles add column if not exists teaches text[] not null default '{}';
alter table public.via_applications add column if not exists dropped_at  timestamptz;
alter table public.via_applications add column if not exists drop_reason text not null default '';
alter table public.via_applications add column if not exists held_places int  not null default 0;
alter table public.via_applications add column if not exists held_until  timestamptz;

create table if not exists public.via_absences (
  role_id     uuid not null references public.via_roles (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  date        date not null,
  reason      text not null default '' check (length(reason) <= 120),
  created_at  timestamptz not null default now(),
  primary key (role_id, user_id, date)
);
alter table public.via_absences enable row level security;   -- no policies: only the functions below read or write it
revoke all on public.via_absences from anon, authenticated;

-- a role's dates, and when its next session starts (Singapore time); null once none are left
create or replace function public.via_role_dates(r public.via_roles)
returns date[] language sql stable as $$
  select case when cardinality(r.dates) > 0 then r.dates else array[r.starts_on] end;
$$;
create or replace function public.via_next_start(p_role uuid)
returns timestamptz language sql stable security definer set search_path = public as $$
  select min((d + r.start_time) at time zone 'Asia/Singapore')
    from via_roles r, unnest(via_role_dates(r)) d
   where r.id = p_role and (d + r.start_time) at time zone 'Asia/Singapore' > now();
$$;
-- places used: everyone accepted, plus places held by a last-minute drop-out
create or replace function public.via_places_taken(p_role uuid)
returns int language sql stable security definer set search_path = public as $$
  select (select count(*) from via_applications a, lateral via_application_people(a.id) p
           where a.role_id = p_role and a.status = 'accepted')::int
       + (select coalesce(sum(held_places), 0) from via_applications
           where role_id = p_role and held_until > now())::int;
$$;
-- is this student on this role (accepted, alone or in a group)?
create or replace function public.via_is_accepted(p_role uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from via_applications a, lateral via_application_people(a.id) p
                  where a.role_id = p_role and a.status = 'accepted' and p.user_id = p_user);
$$;
revoke all on function public.via_next_start(uuid), public.via_places_taken(uuid), public.via_is_accepted(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Student: profile (now with the levels they can teach)
-- ---------------------------------------------------------------------
drop function if exists public.save_volunteer_profile(text, text, int, text[]);
create or replace function public.save_volunteer_profile(p_first_name text, p_level text, p_birth_year int, p_subjects text[], p_teaches text[] default '{}')
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.me_2fa() is null then raise exception 'Log in first'; end if;
  if p_birth_year is null or volunteer_age(p_birth_year) < 13 or volunteer_age(p_birth_year) > 99 then
    raise exception 'Volunteers must be 13 or older';
  end if;
  if cardinality(coalesce(p_teaches, '{}')) > 12 or exists (select 1 from unnest(p_teaches) t where length(t) > 20) then
    raise exception 'Choose the levels from the list';
  end if;
  insert into volunteer_profiles (id, first_name, level, birth_year, subjects, teaches)
  values (public.me_2fa(), trim(p_first_name), trim(p_level), p_birth_year, coalesce(p_subjects, '{}'), coalesce(p_teaches, '{}'))
  on conflict (id) do update set first_name = excluded.first_name, level = excluded.level,
    birth_year = excluded.birth_year, subjects = excluded.subjects, teaches = excluded.teaches, updated_at = now();
end $$;

-- ---------------------------------------------------------------------
-- Student: cancel an application, drop a role, or miss one session
-- ---------------------------------------------------------------------
drop function if exists public.withdraw_via_application(uuid);
create or replace function public.withdraw_via_application(p_app uuid, p_reason text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare a via_applications; v_next timestamptz; v_late boolean := false; v_n int := 0;
begin
  select * into a from via_applications where id = p_app;
  if a is null or a.applicant_id is distinct from public.me_2fa() then raise exception 'Only the person who applied can withdraw'; end if;
  perform 1 from via_roles where id = a.role_id for update;          -- one change to a role's places at a time
  select * into a from via_applications where id = p_app for update;
  if a.status not in ('waiting', 'accepted') then raise exception 'This application is already closed'; end if;
  if a.status = 'accepted' then
    v_next := via_next_start(a.role_id);
    if v_next is null then raise exception 'This role has already finished'; end if;
    v_late := v_next - now() < interval '24 hours';
    if v_late then select count(*) into v_n from via_application_people(p_app); end if;
    update via_applications set status = 'withdrawn', decided_at = now(), dropped_at = now(),
      drop_reason = left(coalesce(trim(p_reason), ''), 120), held_places = v_n, held_until = case when v_late then v_next end
     where id = p_app;
    if to_regprocedure('public.chat_close_via(text,text,timestamptz)') is not null then
      execute 'select public.chat_close_via($1, $2, now())'
        using case when a.group_id is null then 'via_volunteer' else 'via_group' end, a.id::text;
    end if;
  else
    update via_applications set status = 'withdrawn', decided_at = now() where id = p_app;
  end if;
  return jsonb_build_object('late', v_late);
end $$;

create or replace function public.set_via_absence(p_role uuid, p_date date, p_away boolean, p_reason text default '')
returns void language plpgsql security definer set search_path = public as $$
declare r via_roles;
begin
  select * into r from via_roles where id = p_role;
  if r is null or not via_is_accepted(p_role, public.me_2fa()) then raise exception 'You are not on this role'; end if;
  if not (p_date = any (via_role_dates(r))) or (p_date + r.start_time) at time zone 'Asia/Singapore' <= now() then
    raise exception 'Choose a session that hasn''t started';
  end if;
  if p_away then
    insert into via_absences (role_id, user_id, date, reason) values (p_role, public.me_2fa(), p_date, left(coalesce(trim(p_reason), ''), 120))
    on conflict (role_id, user_id, date) do update set reason = excluded.reason, created_at = now();
  else
    delete from via_absences where role_id = p_role and user_id = public.me_2fa() and date = p_date;
  end if;
end $$;

-- Everything on the student's "Your sign-ups" list
create or replace function public.my_signups()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id, 'role_id', r.id, 'title', r.title, 'org', o.name, 'where', r.location,
      'dates', via_role_dates(r), 'start', to_char(r.start_time, 'HH24:MI'), 'end', to_char(r.end_time, 'HH24:MI'),
      'status', a.status, 'group', g.name, 'mine', a.applicant_id = public.me_2fa(),
      'size', (select count(*)::int from via_application_people(a.id)),
      'left', greatest(0, r.places - via_places_taken(r.id)),
      'away', coalesce((select jsonb_agg(x.date order by x.date) from via_absences x
                         where x.role_id = r.id and x.user_id = public.me_2fa()), '[]')
    ) order by r.starts_on, a.created_at), '[]')
  from via_applications a
  join via_roles r on r.id = a.role_id
  join organisations o on o.id = r.org_id
  left join via_groups g on g.id = a.group_id
  where (a.applicant_id = public.me_2fa() or (a.group_id is not null and is_via_group_member(a.group_id)))
    and (a.status <> 'withdrawn' or a.dropped_at is not null)
    and (via_role_dates(r))[cardinality(via_role_dates(r))] >= (now() at time zone 'Asia/Singapore')::date
    -- an old drop-out or "not this time" disappears once the student has applied again
    and not (a.status in ('withdrawn', 'declined') and exists (select 1 from via_applications n
          where n.role_id = a.role_id and n.created_at > a.created_at and n.status <> 'withdrawn'
            and (n.applicant_id = a.applicant_id or n.group_id = a.group_id)));
$$;

-- someone leaving an accepted group less than 24 hours before a session: their place is held too
create or replace function public.via_hold_leaver()
returns trigger language plpgsql security definer set search_path = public as $$
declare a record; v_next timestamptz;
begin
  for a in select id, role_id, held_places, held_until from via_applications where group_id = old.group_id and status = 'accepted' loop
    v_next := via_next_start(a.role_id);
    if v_next - now() < interval '24 hours' then
      update via_applications set held_places = case when a.held_until > now() then a.held_places else 0 end + 1, held_until = v_next where id = a.id;
    end if;
  end loop;
  return old;
end $$;
drop trigger if exists via_hold_leaver on public.via_group_members;
create trigger via_hold_leaver before delete on public.via_group_members for each row execute function public.via_hold_leaver();
revoke all on function public.via_hold_leaver() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Volunteer page cards: places held by a late drop-out count as filled
-- ---------------------------------------------------------------------
create or replace function public.via_role_cards()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'org', o.name, 'title', r.title, 'what', r.what, 'subjects', r.subjects, 'levels', r.levels,
      'dates', via_role_dates(r), 'weeks', r.weeks, 'start', to_char(r.start_time, 'HH24:MI'), 'end', to_char(r.end_time, 'HH24:MI'),
      'where', r.location, 'min_age', r.min_age, 'places', r.places, 'open', r.status = 'open' and o.status = 'verified',
      'filled', via_places_taken(r.id)
    ) order by r.starts_on, r.title), '[]')
  from via_roles r
  join organisations o on o.id = r.org_id
  where (r.status = 'open' and o.status = 'verified'
         and (via_role_dates(r))[cardinality(via_role_dates(r))] >= (now() at time zone 'Asia/Singapore')::date)
     or exists (select 1 from via_applications a where a.role_id = r.id and a.status in ('waiting', 'accepted')
                 and (a.applicant_id = public.me_2fa() or (a.group_id is not null and is_via_group_member(a.group_id))));
$$;

-- ---------------------------------------------------------------------
-- Organisation: applicant profiles, and approval that respects the places
-- ---------------------------------------------------------------------
create or replace function public.centre_applications(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not is_org_member(p_org) then raise exception 'Not a member of this centre'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', a.id, 'role_id', a.role_id, 'role', r.title, 'places', r.places, 'taken', via_places_taken(r.id),
      'status', case when a.status = 'withdrawn' then 'dropped' else a.status end,
      'note', case when a.status = 'withdrawn' then a.drop_reason else a.note end,
      'late', a.held_until is not null, 'dropped_at', a.dropped_at,
      'kind', case when a.group_id is null then 'one' else 'group' end, 'group', g.name,
      -- after a drop-out the organisation sees first names only
      'people', (select jsonb_agg(case when a.status = 'withdrawn' then jsonb_build_object('name', p.first_name)
                   else jsonb_build_object('name', p.first_name, 'level', p.level, 'subjects', p.subjects, 'minor', p.minor,
                     'teaches', (select v.teaches from volunteer_profiles v where v.id = p.user_id),
                     'hours', (select coalesce(sum(h.hours), 0) from via_hours h where h.user_id = p.user_id and h.status = 'confirmed'),
                     'away', coalesce((select jsonb_agg(jsonb_build_object('date', x.date, 'reason', x.reason) order by x.date)
                              from via_absences x where x.role_id = r.id and x.user_id = p.user_id and a.status = 'accepted'
                                and x.date >= (now() at time zone 'Asia/Singapore')::date), '[]')) end)
                   from via_application_people(a.id) p),
      'created_at', a.created_at
    ) order by a.created_at)
    from via_applications a join via_roles r on r.id = a.role_id left join via_groups g on g.id = a.group_id
   where r.org_id = p_org and (a.status <> 'withdrawn' or a.dropped_at is not null)), '[]');
end $$;

create or replace function public.decide_via_application(p_app uuid, p_accept boolean, p_consent_held boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare a via_applications; r via_roles; v_size int;
begin
  select * into a from via_applications where id = p_app;
  select * into r from via_roles where id = a.role_id for update;   -- one change to a role's places at a time
  if a is null or not is_org_member(r.org_id) then raise exception 'Not a member of this centre'; end if;
  select * into a from via_applications where id = p_app for update;
  if a.status = 'withdrawn' then raise exception 'The student withdrew this application'; end if;
  if p_accept and a.status <> 'accepted' then
    if via_next_start(a.role_id) is null then raise exception 'This role has already finished'; end if;
    select count(*) into v_size from via_application_people(p_app);
    if v_size > r.places - via_places_taken(r.id) then raise exception 'Not enough places left. They stay on the waitlist'; end if;
  end if;
  if p_accept and exists (select 1 from via_application_people(p_app) p where p.minor) and not coalesce(p_consent_held, false) then
    raise exception 'Confirm you hold a parent-signed consent form for each volunteer under 18';
  end if;
  update via_applications
     set status = case when p_accept then 'accepted' else 'declined' end,
         consent_confirmed_at = case when p_accept and p_consent_held then now() else consent_confirmed_at end,
         decided_by = public.me_2fa(), decided_at = now()
   where id = p_app;
  if p_accept then perform via_sync_chat(p_app); end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array['save_volunteer_profile(text,text,int,text[],text[])', 'withdraw_via_application(uuid,text)',
    'set_via_absence(uuid,date,boolean,text)', 'my_signups()', 'centre_applications(uuid)', 'decide_via_application(uuid,boolean,boolean)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke all on function public.via_role_cards() from public;
grant execute on function public.via_role_cards() to anon, authenticated;
