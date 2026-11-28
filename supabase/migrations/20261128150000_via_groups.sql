-- =====================================================================
-- VIA volunteering with community centres: centres, their roles, student
-- volunteer profiles, VIA groups (apply as a team) and applications.
--
-- How a team applies:
--   1. Every student has their own account and a short volunteer profile
--      (first name, school level, birth year, subjects). No grades, no parent account.
--   2. One student creates a group and gets a join code. Friends join with the code.
--   3. The lead applies to a centre's role for the whole group.
--      While an application is waiting or accepted, the group is closed to new
--      members, so the centre decides on a fixed list of people.
--   4. Centre staff accept or decline the group as one. If anyone is under 18,
--      the centre must confirm it holds a parent-signed consent form for them.
--   5. On acceptance, the VIA group chat opens (if the chat migration is installed).
--
-- Privacy: centres see first names, school level, subjects and an under-18 flag.
-- Never birth years, schools, emails or phone numbers. Students see a role's room
-- only once accepted. All writes go through the functions below; tables are
-- read-only to the browser, and only the rows a person is allowed to see.
--
-- Run in the Supabase SQL editor. Safe to run twice.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Centres and their staff (set up by our team; founding centres get a setup link later)
-- ---------------------------------------------------------------------
create table if not exists public.organisations (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (length(name) between 2 and 120),
  kind          text not null default 'community_club'
                check (kind in ('community_club', 'family_service_centre', 'charity', 'other')),
  address       text,
  area          text,                       -- shown to students before acceptance, e.g. "Bedok"
  registration  text,                       -- UEN or charity number, checked by our team
  status        text not null default 'pending' check (status in ('pending', 'verified', 'suspended')),
  verified_at   timestamptz,
  created_at    timestamptz not null default now()
);

create table if not exists public.org_members (
  org_id        uuid not null references public.organisations (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  role          text not null default 'staff' check (role in ('owner', 'staff')),
  display_name  text not null default '',
  created_at    timestamptz not null default now(),
  primary key (org_id, user_id)
);

create or replace function public.is_org_member(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from org_members where org_id = p_org and user_id = auth.uid());
$$;

-- ---------------------------------------------------------------------
-- A centre's volunteering roles
-- ---------------------------------------------------------------------
create table if not exists public.via_roles (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organisations (id) on delete cascade,
  title       text not null check (length(title) between 3 and 60),
  what        text not null default '' check (length(what) <= 300),
  subjects    text[] not null default '{}',
  levels      text[] not null default '{}',
  day         text not null check (day in ('Mondays','Tuesdays','Wednesdays','Thursdays','Fridays','Saturdays','Sundays')),
  start_time  time not null,
  end_time    time not null check (end_time > start_time),
  starts_on   date not null,
  mode        text not null default 'centre' check (mode in ('centre', 'online')),
  room        text not null default '',     -- private until a student is accepted
  places      int  not null default 4 check (places between 1 and 30),
  min_age     int  not null default 13 check (min_age in (13, 15, 17)),
  status      text not null default 'open' check (status in ('draft', 'open', 'closed')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists via_roles_org on public.via_roles (org_id);

-- ---------------------------------------------------------------------
-- Student volunteers
-- ---------------------------------------------------------------------
create table if not exists public.volunteer_profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  first_name  text not null check (length(first_name) between 1 and 40),
  level       text not null check (length(level) between 2 and 40),   -- "Secondary 3", "JC 1", "Polytechnic, Year 1"
  birth_year  int  not null,
  subjects    text[] not null default '{}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- age this year; it can be one year high before a student's birthday, which is fine for a minimum age
create or replace function public.volunteer_age(p_birth_year int)
returns int language sql immutable as $$ select extract(year from now())::int - p_birth_year; $$;

create table if not exists public.via_groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(name) between 2 and 60),
  lead_id     uuid not null references auth.users (id) on delete cascade,
  join_code   text not null unique,
  created_at  timestamptz not null default now()
);

create table if not exists public.via_group_members (
  group_id    uuid not null references public.via_groups (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  joined_at   timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists via_group_members_user on public.via_group_members (user_id);

create or replace function public.is_via_group_member(p_group uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from via_group_members where group_id = p_group and user_id = auth.uid());
$$;

-- ---------------------------------------------------------------------
-- Applications: one student alone (group_id null) or a whole group
-- ---------------------------------------------------------------------
create table if not exists public.via_applications (
  id                    uuid primary key default gen_random_uuid(),
  role_id               uuid not null references public.via_roles (id) on delete cascade,
  group_id              uuid references public.via_groups (id) on delete cascade,
  applicant_id          uuid not null references auth.users (id) on delete cascade,   -- the student, or the group's lead
  note                  text not null default '' check (length(note) <= 300),
  status                text not null default 'waiting' check (status in ('waiting', 'accepted', 'declined', 'withdrawn')),
  consent_confirmed_at  timestamptz,       -- the centre confirmed it holds parent consent forms for every under-18
  decided_by            uuid references auth.users (id) on delete set null,
  decided_at            timestamptz,
  created_at            timestamptz not null default now()
);
create unique index if not exists via_app_one_solo  on public.via_applications (role_id, applicant_id) where group_id is null and status in ('waiting', 'accepted');
create unique index if not exists via_app_one_group on public.via_applications (role_id, group_id)     where group_id is not null and status in ('waiting', 'accepted');

-- who an application covers: the group's members, or the one student
create or replace function public.via_application_people(p_app uuid)
returns table (user_id uuid, first_name text, level text, subjects text[], minor boolean)
language sql stable security definer set search_path = public as $$
  select v.id, v.first_name, v.level, v.subjects, volunteer_age(v.birth_year) < 18
    from via_applications a
    join volunteer_profiles v on v.id in (
      select m.user_id from via_group_members m where a.group_id is not null and m.group_id = a.group_id
      union select a.applicant_id where a.group_id is null)
   where a.id = p_app;
$$;
revoke all on function public.via_application_people(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Row-level security: reads only. Every write goes through a function.
-- ---------------------------------------------------------------------
alter table public.organisations      enable row level security;
alter table public.org_members        enable row level security;
alter table public.via_roles          enable row level security;
alter table public.volunteer_profiles enable row level security;
alter table public.via_groups         enable row level security;
alter table public.via_group_members  enable row level security;
alter table public.via_applications   enable row level security;

drop policy if exists "orgs: members and admin read" on public.organisations;
create policy "orgs: members and admin read" on public.organisations for select
  using (public.is_org_member(id) or public.is_admin());

drop policy if exists "org members: same centre and admin read" on public.org_members;
create policy "org members: same centre and admin read" on public.org_members for select
  using (public.is_org_member(org_id) or public.is_admin());

drop policy if exists "roles: centre staff and admin read" on public.via_roles;
create policy "roles: centre staff and admin read" on public.via_roles for select
  using (public.is_org_member(org_id) or public.is_admin());

drop policy if exists "volunteer: read own" on public.volunteer_profiles;
create policy "volunteer: read own" on public.volunteer_profiles for select
  using (id = auth.uid() or public.is_admin());

drop policy if exists "groups: members read" on public.via_groups;
create policy "groups: members read" on public.via_groups for select
  using (public.is_via_group_member(id) or public.is_admin());

drop policy if exists "group members: same group read" on public.via_group_members;
create policy "group members: same group read" on public.via_group_members for select
  using (public.is_via_group_member(group_id) or public.is_admin());

drop policy if exists "applications: own, group or centre read" on public.via_applications;
create policy "applications: own, group or centre read" on public.via_applications for select
  using (applicant_id = auth.uid()
         or (group_id is not null and public.is_via_group_member(group_id))
         or public.is_org_member((select r.org_id from public.via_roles r where r.id = role_id))
         or public.is_admin());

revoke insert, update, delete on public.organisations, public.org_members, public.via_roles, public.volunteer_profiles,
  public.via_groups, public.via_group_members, public.via_applications from anon, authenticated;

-- ---------------------------------------------------------------------
-- Group chat hook: works whether or not the chat migration is installed.
-- Context is the application id, so one group at two centres gets two chats.
-- ---------------------------------------------------------------------
create or replace function public.via_sync_chat(p_app uuid)
returns void language plpgsql security definer set search_path = public as $$
declare a record; v_staff jsonb; v_vols jsonb;
begin
  if to_regprocedure('public.chat_open_via(text,text,uuid,text,jsonb,jsonb,timestamptz)') is null then return; end if;
  select x.*, r.org_id, r.title into a from via_applications x join via_roles r on r.id = x.role_id where x.id = p_app;
  if a is null or a.status <> 'accepted' then return; end if;
  select coalesce(jsonb_agg(jsonb_build_object('user_id', m.user_id, 'name', m.display_name)), '[]') into v_staff
    from org_members m where m.org_id = a.org_id;
  select coalesce(jsonb_agg(jsonb_build_object('user_id', p.user_id, 'name', p.first_name, 'minor', p.minor)), '[]') into v_vols
    from via_application_people(p_app) p;
  execute 'select public.chat_open_via($1, $2, $3, $4, $5, $6, null)'
    using case when a.group_id is null then 'via_volunteer' else 'via_group' end, p_app::text, a.org_id, a.title, v_staff, v_vols;
end $$;
revoke all on function public.via_sync_chat(uuid) from public, anon, authenticated;

create or replace function public.via_close_chats(p_role uuid)
returns void language plpgsql security definer set search_path = public as $$
declare a record;
begin
  if to_regprocedure('public.chat_close_via(text,text,timestamptz)') is null then return; end if;
  for a in select id, group_id from via_applications where role_id = p_role and status = 'accepted' loop
    execute 'select public.chat_close_via($1, $2, now())'
      using case when a.group_id is null then 'via_volunteer' else 'via_group' end, a.id::text;
  end loop;
end $$;
revoke all on function public.via_close_chats(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Student functions
-- ---------------------------------------------------------------------
create or replace function public.save_volunteer_profile(p_first_name text, p_level text, p_birth_year int, p_subjects text[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Log in first'; end if;
  if p_birth_year is null or volunteer_age(p_birth_year) < 13 or volunteer_age(p_birth_year) > 99 then
    raise exception 'Volunteers must be 13 or older';
  end if;
  insert into volunteer_profiles (id, first_name, level, birth_year, subjects)
  values (auth.uid(), trim(p_first_name), trim(p_level), p_birth_year, coalesce(p_subjects, '{}'))
  on conflict (id) do update set first_name = excluded.first_name, level = excluded.level,
    birth_year = excluded.birth_year, subjects = excluded.subjects, updated_at = now();
end $$;

-- a code friends can type: no 0/O or 1/I, shown as ABC-234
create or replace function public.new_join_code()
returns text language plpgsql volatile as $$
declare chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text := ''; i int;
begin
  loop
    c := '';
    for i in 1..6 loop c := c || substr(chars, 1 + floor(random() * length(chars))::int, 1); end loop;
    c := substr(c, 1, 3) || '-' || substr(c, 4, 3);
    exit when not exists (select 1 from via_groups where join_code = c);
  end loop;
  return c;
end $$;

create or replace function public.via_group_locked(p_group uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from via_applications where group_id = p_group and status in ('waiting', 'accepted'));
$$;

create or replace function public.create_via_group(p_name text)
returns table (id uuid, join_code text) language plpgsql security definer set search_path = public as $$
declare g via_groups;
begin
  if not exists (select 1 from volunteer_profiles where volunteer_profiles.id = auth.uid()) then raise exception 'Fill in your volunteer profile first'; end if;
  if (select count(*) from via_group_members m where m.user_id = auth.uid()) >= 5 then raise exception 'You can be in up to 5 groups'; end if;
  insert into via_groups (name, lead_id, join_code) values (trim(p_name), auth.uid(), new_join_code()) returning * into g;
  insert into via_group_members (group_id, user_id) values (g.id, auth.uid());
  return query select g.id, g.join_code;
end $$;

create or replace function public.join_via_group(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare g via_groups; v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if not exists (select 1 from volunteer_profiles where id = auth.uid()) then raise exception 'Fill in your volunteer profile first'; end if;
  if length(v_code) <> 6 then raise exception 'Group codes have 6 letters and numbers'; end if;
  select * into g from via_groups where join_code = substr(v_code, 1, 3) || '-' || substr(v_code, 4, 3);
  if g is null then raise exception 'No group has that code'; end if;
  if exists (select 1 from via_group_members where group_id = g.id and user_id = auth.uid()) then return g.id; end if;
  if via_group_locked(g.id) then raise exception 'This group has applied, so it is closed to new members'; end if;
  if (select count(*) from via_group_members where group_id = g.id) >= 12 then raise exception 'This group is full'; end if;
  insert into via_group_members (group_id, user_id) values (g.id, auth.uid());
  return g.id;
end $$;

create or replace function public.leave_via_group(p_group uuid)
returns void language plpgsql security definer set search_path = public as $$
declare g via_groups; v_next uuid; a record;
begin
  select * into g from via_groups where id = p_group;
  if g is null or not is_via_group_member(p_group) then raise exception 'You are not in this group'; end if;
  delete from via_group_members where group_id = p_group and user_id = auth.uid();
  if not exists (select 1 from via_group_members where group_id = p_group) then
    delete from via_groups where id = p_group;   -- last one out: the group and its applications go
    return;
  end if;
  if g.lead_id = auth.uid() then                -- the longest-standing member takes over
    select user_id into v_next from via_group_members where group_id = p_group order by joined_at limit 1;
    update via_groups set lead_id = v_next where id = p_group;
    update via_applications set applicant_id = v_next where group_id = p_group;
  end if;
  for a in select id from via_applications where group_id = p_group and status = 'accepted' loop
    perform via_sync_chat(a.id);                -- they leave the group chat too
  end loop;
end $$;

create or replace function public.remove_via_group_member(p_group uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare a record;
begin
  if not exists (select 1 from via_groups where id = p_group and lead_id = auth.uid()) then raise exception 'Only the group lead can remove people'; end if;
  if p_user = auth.uid() then raise exception 'Use Leave group instead'; end if;
  delete from via_group_members where group_id = p_group and user_id = p_user;
  for a in select id from via_applications where group_id = p_group and status = 'accepted' loop perform via_sync_chat(a.id); end loop;
end $$;

create or replace function public.new_via_group_code(p_group uuid)
returns text language plpgsql security definer set search_path = public as $$
declare c text := new_join_code();
begin
  update via_groups set join_code = c where id = p_group and lead_id = auth.uid();
  if not found then raise exception 'Only the group lead can make a new code'; end if;
  return c;
end $$;

-- Open roles at checked centres. No room, no address: just the area.
create or replace function public.open_via_roles()
returns table (id uuid, centre text, area text, title text, what text, subjects text[], levels text[], day text,
               start_time time, end_time time, starts_on date, mode text, places int, filled int, min_age int)
language sql stable security definer set search_path = public as $$
  select r.id, o.name, coalesce(o.area, ''), r.title, r.what, r.subjects, r.levels, r.day, r.start_time, r.end_time,
         r.starts_on, r.mode, r.places,
         (select count(*)::int from via_applications a, lateral via_application_people(a.id) p where a.role_id = r.id and a.status = 'accepted'),
         r.min_age
    from via_roles r join organisations o on o.id = r.org_id
   where r.status = 'open' and o.status = 'verified'
   order by r.starts_on, r.title;
$$;
grant execute on function public.open_via_roles() to anon, authenticated;

create or replace function public.apply_via_role(p_role uuid, p_group uuid default null, p_note text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare r via_roles; v_id uuid; v_young text;
begin
  select x.* into r from via_roles x join organisations o on o.id = x.org_id where x.id = p_role and x.status = 'open' and o.status = 'verified';
  if r is null then raise exception 'This role is no longer open'; end if;
  if not exists (select 1 from volunteer_profiles where id = auth.uid()) then raise exception 'Fill in your volunteer profile first'; end if;
  if p_group is not null then
    if not exists (select 1 from via_groups where id = p_group and lead_id = auth.uid()) then raise exception 'Only the group lead can apply for the group'; end if;
    if (select count(*) from via_group_members where group_id = p_group) < 2 then raise exception 'A group needs at least 2 people to apply together'; end if;
    select string_agg(v.first_name, ', ') into v_young from via_group_members m join volunteer_profiles v on v.id = m.user_id
     where m.group_id = p_group and volunteer_age(v.birth_year) < r.min_age;
  else
    select first_name into v_young from volunteer_profiles where id = auth.uid() and volunteer_age(birth_year) < r.min_age;
  end if;
  if v_young is not null then raise exception 'This role is for volunteers aged % and up (%)', r.min_age, v_young; end if;
  insert into via_applications (role_id, group_id, applicant_id, note)
  values (p_role, p_group, auth.uid(), left(coalesce(trim(p_note), ''), 300)) returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'You have already applied for this role';
end $$;

create or replace function public.withdraw_via_application(p_app uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update via_applications set status = 'withdrawn', decided_at = now()
   where id = p_app and applicant_id = auth.uid() and status in ('waiting', 'accepted');
  if not found then raise exception 'Only the person who applied can withdraw'; end if;
end $$;

-- Everything the volunteer page needs, in one call. The room shows only once accepted.
create or replace function public.my_via()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'profile', (select to_jsonb(v) - 'id' from volunteer_profiles v where v.id = auth.uid()),
    'groups', coalesce((select jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'code', g.join_code, 'lead', g.lead_id = auth.uid(), 'locked', via_group_locked(g.id),
        'members', (select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'name', coalesce(v.first_name, 'New member'),
                       'level', coalesce(v.level, ''), 'lead', m.user_id = g.lead_id, 'me', m.user_id = auth.uid()) order by m.joined_at)
                      from via_group_members m left join volunteer_profiles v on v.id = m.user_id where m.group_id = g.id)
      ) order by g.created_at) from via_groups g where is_via_group_member(g.id)), '[]'),
    'applications', coalesce((select jsonb_agg(jsonb_build_object(
        'id', a.id, 'role_id', a.role_id, 'status', a.status, 'group', g.name, 'group_id', a.group_id, 'mine', a.applicant_id = auth.uid(),
        'role', r.title, 'centre', o.name, 'area', o.area, 'day', r.day, 'start', r.start_time, 'end', r.end_time,
        'starts_on', r.starts_on, 'mode', r.mode, 'created_at', a.created_at,
        'room', case when a.status = 'accepted' then r.room end,
        'address', case when a.status = 'accepted' then o.address end
      ) order by a.created_at desc)
      from via_applications a join via_roles r on r.id = a.role_id join organisations o on o.id = r.org_id
      left join via_groups g on g.id = a.group_id
     where a.status <> 'withdrawn' and (a.applicant_id = auth.uid() or (a.group_id is not null and is_via_group_member(a.group_id)))), '[]')
  );
$$;

-- ---------------------------------------------------------------------
-- Centre functions
-- ---------------------------------------------------------------------
create or replace function public.centre_applications(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not is_org_member(p_org) then raise exception 'Not a member of this centre'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', a.id, 'role_id', a.role_id, 'role', r.title, 'places', r.places, 'status', a.status, 'note', a.note,
      'kind', case when a.group_id is null then 'one' else 'group' end, 'group', g.name,
      'lead', (select first_name from volunteer_profiles where id = a.applicant_id),
      'people', (select jsonb_agg(jsonb_build_object('name', p.first_name, 'level', p.level, 'subjects', p.subjects, 'minor', p.minor))
                   from via_application_people(a.id) p),
      'created_at', a.created_at, 'decided_at', a.decided_at
    ) order by a.created_at desc)
    from via_applications a join via_roles r on r.id = a.role_id left join via_groups g on g.id = a.group_id
   where r.org_id = p_org and a.status <> 'withdrawn'), '[]');
end $$;

create or replace function public.decide_via_application(p_app uuid, p_accept boolean, p_consent_held boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare a via_applications; v_org uuid;
begin
  select x.* into a from via_applications x where x.id = p_app;
  select org_id into v_org from via_roles where id = a.role_id;
  if a is null or not is_org_member(v_org) then raise exception 'Not a member of this centre'; end if;
  if a.status = 'withdrawn' then raise exception 'The student withdrew this application'; end if;
  if p_accept and exists (select 1 from via_application_people(p_app) p where p.minor) and not coalesce(p_consent_held, false) then
    raise exception 'Confirm you hold a parent-signed consent form for each volunteer under 18';
  end if;
  update via_applications
     set status = case when p_accept then 'accepted' else 'declined' end,
         consent_confirmed_at = case when p_accept and p_consent_held then now() else consent_confirmed_at end,
         decided_by = auth.uid(), decided_at = now()
   where id = p_app;
  if p_accept then perform via_sync_chat(p_app); end if;
end $$;

-- Closing a role makes its chats read-only after 30 days (if chat is installed)
create or replace function public.via_role_closed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'closed' and old.status <> 'closed' then perform via_close_chats(new.id); end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists via_role_closed on public.via_roles;
create trigger via_role_closed before update on public.via_roles for each row execute function public.via_role_closed();

-- Our team sets up a centre and its staff (until founding centres get their setup link)
create or replace function public.admin_add_centre_staff(p_org uuid, p_email text, p_name text, p_role text default 'staff')
returns void language plpgsql security definer set search_path = public, auth as $$
declare v_user uuid;
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then raise exception 'No account with that email. Ask them to sign up first.'; end if;
  insert into org_members (org_id, user_id, role, display_name) values (p_org, v_user, p_role, trim(p_name))
  on conflict (org_id, user_id) do update set role = excluded.role, display_name = excluded.display_name;
  for v_user in select a.id from via_applications a join via_roles r on r.id = a.role_id where r.org_id = p_org and a.status = 'accepted' loop
    perform via_sync_chat(v_user);   -- new staff join the centre's group chats
  end loop;
end $$;

revoke all on function public.admin_add_centre_staff(uuid, text, text, text) from public, anon;
revoke all on function public.new_join_code() from public, anon, authenticated;
grant execute on function public.save_volunteer_profile(text, text, int, text[]), public.create_via_group(text), public.join_via_group(text),
  public.leave_via_group(uuid), public.remove_via_group_member(uuid, uuid), public.new_via_group_code(uuid),
  public.apply_via_role(uuid, uuid, text), public.withdraw_via_application(uuid), public.my_via(),
  public.centre_applications(uuid), public.decide_via_application(uuid, boolean, boolean) to authenticated;
