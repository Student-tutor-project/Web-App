-- Organisations apply, log in and post roles for real (2026-12-17).
-- Additive only: three new columns on via_roles (with defaults) and three new functions.
-- Nothing existing is changed or deleted. Safe to run twice.

-- A role can now run on any set of dates (the post form's calendar), with a public location.
alter table public.via_roles add column if not exists dates    date[] not null default '{}';
alter table public.via_roles add column if not exists location text   not null default '';
alter table public.via_roles add column if not exists weeks    int    not null default 1;
do $$ begin
  alter table public.via_roles add constraint via_roles_location_len check (length(location) <= 160);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.via_roles add constraint via_roles_weeks_range check (weeks between 1 and 52);
exception when duplicate_object then null; end $$;

-- Apply: a signed-in account asks to run an organisation. It waits as 'pending' until an admin says yes.
create or replace function public.apply_organisation(p_name text, p_contact text, p_phone text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  if auth.uid() is null then raise exception 'Log in first'; end if;
  if my_org() is not null then return my_org(); end if;   -- already applied: nothing new
  if length(trim(coalesce(p_name, ''))) not between 2 and 120 then raise exception 'Add your organisation''s name'; end if;
  if length(trim(coalesce(p_contact, ''))) not between 1 and 80 then raise exception 'Add your name'; end if;
  insert into organisations (name, kind, contact, phone, status)
  values (trim(p_name), 'other', trim(p_contact), left(trim(coalesce(p_phone, '')), 30), 'pending')
  returning id into v_org;
  insert into org_members (org_id, user_id, role, display_name) values (v_org, auth.uid(), 'owner', trim(p_contact));
  return v_org;
end $$;

-- My roles: the signed-in account's organisation and every role it has posted. Null if it has none.
create or replace function public.my_org_home()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', o.name, 'status', o.status, 'note', coalesce(o.decision_note, ''),
    'roles', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'title', r.title, 'subject', coalesce(r.subjects[1], ''), 'kids', coalesce(r.levels[1], ''),
        'start', to_char(r.start_time, 'HH24:MI'), 'end', to_char(r.end_time, 'HH24:MI'),
        'need', r.places, 'where', r.location, 'weeks', r.weeks, 'status', r.status,
        'dates', case when cardinality(r.dates) > 0 then to_jsonb(r.dates) else to_jsonb(array[r.starts_on]) end)
        order by r.starts_on, r.created_at)
      from via_roles r where r.org_id = o.id and r.status <> 'closed'), '[]'))
  from organisations o where o.id = my_org();
$$;

-- Post a role. Only approved organisations can post.
create or replace function public.post_via_role(
  p_title text, p_subject text, p_level text, p_dates date[], p_start time, p_end time,
  p_places int, p_location text, p_weeks int default 1)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_org uuid := my_org(); v_dates date[]; v_id uuid;
begin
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

revoke all on function public.apply_organisation(text, text, text) from public, anon;
revoke all on function public.my_org_home() from public, anon;
revoke all on function public.post_via_role(text, text, text, date[], time, time, int, text, int) from public, anon;
grant execute on function public.apply_organisation(text, text, text) to authenticated;
grant execute on function public.my_org_home() to authenticated;
grant execute on function public.post_via_role(text, text, text, date[], time, time, int, text, int) to authenticated;
