-- =====================================================================
-- Centre login and the live centre dashboard.
--
-- NOT RUN YET. Run it once in the Supabase SQL editor (project jyznsezzathcxoutpglt),
-- after 20261128150000_via_groups.sql and 20261128160000_chat.sql. Safe to run twice.
--
-- How a founding centre gets in (no open sign-up):
--   1. After our team has spoken to the centre, an admin makes a single-use access code:
--        select public.admin_create_centre_invite('staff@centre.org.sg');   -- returns e.g. CTR-ABCD2345
--      Passing the email ties the code to that account; pass null to allow any email.
--      Codes expire after 14 days by default (second argument: days).
--   2. The centre opens centre.html, creates an account (Centre staff) with that email,
--      confirms the email, logs in, and types the code with their centre's details.
--   3. claim_centre_invite creates the centre as 'pending' and makes them its owner.
--      They can post roles straight away, but students only see a centre's roles once
--      an admin has checked it (UEN, official email, a call back):
--        select public.admin_set_centre_status('<org id>', 'verified');
--   4. More staff: admin_add_centre_staff (from 20261128150000_via_groups.sql) as before.
--
-- Also here: centre profile fields, a photo per role, VIA hours that students log and
-- centres confirm, and a children head count per session (a number only, no names).
-- Roles never live in user metadata: centre access is org_members only.
-- =====================================================================

-- ---------------------------------------------------------------------
-- New columns
-- ---------------------------------------------------------------------
alter table public.organisations add column if not exists description text not null default '' check (length(description) <= 600);
alter table public.organisations add column if not exists contact     text not null default '' check (length(contact) <= 80);
alter table public.organisations add column if not exists phone       text not null default '' check (length(phone) <= 30);
alter table public.via_roles     add column if not exists image_url   text not null default '' check (length(image_url) <= 500);

-- ---------------------------------------------------------------------
-- Access codes for founding centres (only a hash is stored)
-- ---------------------------------------------------------------------
create table if not exists public.centre_invites (
  id          uuid primary key default gen_random_uuid(),
  code_hash   text not null unique,
  email       text,                              -- if set, only this account can use the code
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  used_at     timestamptz,
  used_by     uuid references auth.users (id) on delete set null,
  org_id      uuid references public.organisations (id) on delete set null
);

create or replace function public.centre_code_hash(p_code text)
returns text language sql immutable set search_path = public, extensions as $$
  -- accepts "CTR-ABCD2345", "ctr abcd 2345" or just "ABCD2345"
  select encode(extensions.digest(regexp_replace(regexp_replace(upper(coalesce(p_code, '')), '[^A-Z0-9]', '', 'g'), '^CTR', ''), 'sha256'), 'hex');
$$;
revoke all on function public.centre_code_hash(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- VIA hours and session head counts
-- ---------------------------------------------------------------------
create table if not exists public.via_hours (
  id          uuid primary key default gen_random_uuid(),
  role_id     uuid not null references public.via_roles (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  date        date not null,
  hours       numeric(3,1) not null check (hours > 0 and hours <= 12),
  status      text not null default 'logged' check (status in ('logged', 'confirmed', 'rejected')),
  decided_by  uuid references auth.users (id) on delete set null,
  decided_at  timestamptz,
  created_at  timestamptz not null default now(),
  unique (role_id, user_id, date)
);
create index if not exists via_hours_user on public.via_hours (user_id);

create table if not exists public.via_sessions (
  role_id         uuid not null references public.via_roles (id) on delete cascade,
  date            date not null,
  children_count  int check (children_count between 0 and 500),   -- how many children came; no names
  primary key (role_id, date)
);

alter table public.centre_invites enable row level security;
alter table public.via_hours      enable row level security;
alter table public.via_sessions   enable row level security;

drop policy if exists "invites: admin read" on public.centre_invites;
create policy "invites: admin read" on public.centre_invites for select using (public.is_admin());

drop policy if exists "hours: own, centre or admin read" on public.via_hours;
create policy "hours: own, centre or admin read" on public.via_hours for select
  using (user_id = auth.uid()
         or public.is_org_member((select r.org_id from public.via_roles r where r.id = role_id))
         or public.is_admin());

drop policy if exists "sessions: centre or admin read" on public.via_sessions;
create policy "sessions: centre or admin read" on public.via_sessions for select
  using (public.is_org_member((select r.org_id from public.via_roles r where r.id = role_id)) or public.is_admin());

revoke insert, update, delete on public.centre_invites, public.via_hours, public.via_sessions from anon, authenticated;

-- the centre this person works for (the first one, if our team ever adds them to two)
create or replace function public.my_org()
returns uuid language sql stable security definer set search_path = public as $$
  select org_id from org_members where user_id = auth.uid() order by created_at limit 1;
$$;

-- ---------------------------------------------------------------------
-- Admin
-- ---------------------------------------------------------------------
create or replace function public.admin_create_centre_invite(p_email text default null, p_days int default 14)
returns text language plpgsql volatile security definer set search_path = public as $$
declare chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text := ''; i int;
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  for i in 1..8 loop c := c || substr(chars, 1 + floor(random() * length(chars))::int, 1); end loop;
  insert into centre_invites (code_hash, email, created_by, expires_at)
  values (centre_code_hash(c), nullif(lower(trim(coalesce(p_email, ''))), ''), auth.uid(), now() + make_interval(days => greatest(1, least(coalesce(p_days, 14), 60))));
  return 'CTR-' || c;
end $$;

create or replace function public.admin_set_centre_status(p_org uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  if p_status not in ('pending', 'verified', 'suspended') then raise exception 'Unknown status'; end if;
  update organisations set status = p_status,
         verified_at = case when p_status = 'verified' then now() else verified_at end
   where id = p_org;
  if not found then raise exception 'No such centre'; end if;
end $$;

-- ---------------------------------------------------------------------
-- Centre sign-in: redeem the access code
-- ---------------------------------------------------------------------
create or replace function public.claim_centre_invite(
  p_code text, p_name text, p_kind text, p_contact text, p_phone text,
  p_address text, p_area text, p_registration text, p_description text)
returns uuid language plpgsql security definer set search_path = public, auth as $$
declare inv centre_invites; v_email text; v_org uuid;
begin
  if auth.uid() is null then raise exception 'Log in first'; end if;
  if my_org() is not null then raise exception 'This account already runs a centre. Open the dashboard instead.'; end if;
  select * into inv from centre_invites where code_hash = centre_code_hash(p_code) for update;
  if inv is null or inv.used_at is not null or inv.expires_at < now() then
    raise exception 'That code is not valid any more. Check it, or ask us for a new one.';
  end if;
  select lower(email) into v_email from auth.users where id = auth.uid();
  if inv.email is not null and inv.email <> v_email then
    raise exception 'This code is for another email address. Log in with the email you gave our team.';
  end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Add your centre''s name'; end if;

  insert into organisations (name, kind, address, area, registration, description, contact, phone, status)
  values (trim(p_name), coalesce(nullif(p_kind, ''), 'community_club'), nullif(trim(coalesce(p_address, '')), ''),
          nullif(trim(coalesce(p_area, '')), ''), nullif(trim(coalesce(p_registration, '')), ''),
          left(trim(coalesce(p_description, '')), 600), left(trim(coalesce(p_contact, '')), 80),
          left(trim(coalesce(p_phone, '')), 30), 'pending')
  returning id into v_org;
  insert into org_members (org_id, user_id, role, display_name)
  values (v_org, auth.uid(), 'owner', coalesce(nullif(split_part(trim(coalesce(p_contact, '')), ',', 1), ''), 'Centre staff'));
  update centre_invites set used_at = now(), used_by = auth.uid(), org_id = v_org where id = inv.id;
  return v_org;
end $$;

-- ---------------------------------------------------------------------
-- The dashboard: everything in one call
-- ---------------------------------------------------------------------
create or replace function public.centre_dashboard()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_org uuid := my_org();
begin
  if v_org is null then raise exception 'Not a member of any centre'; end if;
  return jsonb_build_object(
    'org', (select jsonb_build_object('id', o.id, 'name', o.name, 'kind', o.kind, 'address', o.address, 'area', o.area,
              'registration', o.registration, 'description', o.description, 'contact', o.contact, 'phone', o.phone,
              'status', o.status, 'verified_at', o.verified_at)
              from organisations o where o.id = v_org),
    'roles', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'what', r.what,
              'subjects', r.subjects, 'levels', r.levels, 'day', r.day, 'start', r.start_time, 'end', r.end_time,
              'starts_on', r.starts_on, 'where', r.mode, 'room', r.room, 'places', r.places, 'min_age', r.min_age,
              'status', r.status, 'image_url', r.image_url) order by r.created_at desc)
              from via_roles r where r.org_id = v_org), '[]'),
    'applications', centre_applications(v_org),
    'sessions', coalesce((select jsonb_agg(jsonb_build_object('role_id', k.role_id, 'date', k.date,
              'children', (select s.children_count from via_sessions s where s.role_id = k.role_id and s.date = k.date),
              'entries', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'name', coalesce(v.first_name, 'Volunteer'),
                            'hours', h.hours, 'status', h.status) order by v.first_name)
                            from via_hours h left join volunteer_profiles v on v.id = h.user_id
                           where h.role_id = k.role_id and h.date = k.date), '[]')
            ) order by k.date desc)
            from (select h.role_id, h.date from via_hours h join via_roles r on r.id = h.role_id where r.org_id = v_org
                  union
                  select s.role_id, s.date from via_sessions s join via_roles r on r.id = s.role_id where r.org_id = v_org) k), '[]')
  );
end $$;

create or replace function public.save_centre_profile(
  p_name text, p_kind text, p_address text, p_area text, p_registration text,
  p_description text, p_contact text, p_phone text)
returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid := my_org();
begin
  if v_org is null then raise exception 'Not a member of any centre'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Add your centre''s name'; end if;
  update organisations set
    name = trim(p_name), kind = coalesce(nullif(p_kind, ''), kind),
    address = nullif(trim(coalesce(p_address, '')), ''), area = nullif(trim(coalesce(p_area, '')), ''),
    registration = nullif(trim(coalesce(p_registration, '')), ''),
    description = left(trim(coalesce(p_description, '')), 600),
    contact = left(trim(coalesce(p_contact, '')), 80), phone = left(trim(coalesce(p_phone, '')), 30)
   where id = v_org;
end $$;

create or replace function public.save_via_role(
  p_id uuid, p_title text, p_what text, p_subjects text[], p_levels text[], p_day text,
  p_start time, p_end time, p_starts_on date, p_mode text, p_room text, p_places int,
  p_min_age int, p_status text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_org uuid := my_org(); v_id uuid;
begin
  if v_org is null then raise exception 'Not a member of any centre'; end if;
  if coalesce(p_status, 'open') not in ('draft', 'open', 'closed') then raise exception 'Unknown status'; end if;
  if p_id is null then
    insert into via_roles (org_id, title, what, subjects, levels, day, start_time, end_time, starts_on, mode, room, places, min_age, status)
    values (v_org, trim(p_title), left(trim(coalesce(p_what, '')), 300), coalesce(p_subjects, '{}'), coalesce(p_levels, '{}'),
            p_day, p_start, p_end, p_starts_on, coalesce(p_mode, 'centre'), trim(coalesce(p_room, '')),
            coalesce(p_places, 4), coalesce(p_min_age, 13), coalesce(p_status, 'open'))
    returning id into v_id;
  else
    update via_roles set title = trim(p_title), what = left(trim(coalesce(p_what, '')), 300),
           subjects = coalesce(p_subjects, '{}'), levels = coalesce(p_levels, '{}'), day = p_day,
           start_time = p_start, end_time = p_end, starts_on = p_starts_on, mode = coalesce(p_mode, mode),
           room = trim(coalesce(p_room, '')), places = coalesce(p_places, places), min_age = coalesce(p_min_age, min_age),
           status = coalesce(p_status, status)
     where id = p_id and org_id = v_org
    returning id into v_id;
    if v_id is null then raise exception 'This role belongs to another centre'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.set_via_role_status(p_role uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('draft', 'open', 'closed') then raise exception 'Unknown status'; end if;
  update via_roles set status = p_status where id = p_role and org_id = my_org();
  if not found then raise exception 'This role belongs to another centre'; end if;
end $$;

-- only a picture this centre uploaded to its own folder in centre-media, or '' to remove it
create or replace function public.set_via_role_image(p_role uuid, p_url text)
returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid := my_org(); v_url text := trim(coalesce(p_url, ''));
begin
  if v_url <> '' and v_url not like '%/storage/v1/object/public/centre-media/' || v_org::text || '/%' then
    raise exception 'Upload the photo here first';
  end if;
  update via_roles set image_url = v_url where id = p_role and org_id = v_org;
  if not found then raise exception 'This role belongs to another centre'; end if;
end $$;

-- undo a decision: the application goes back to waiting (and its chat closes if it was accepted)
create or replace function public.centre_reopen_via_application(p_app uuid)
returns void language plpgsql security definer set search_path = public as $$
declare a via_applications;
begin
  select x.* into a from via_applications x join via_roles r on r.id = x.role_id where x.id = p_app and r.org_id = my_org();
  if a is null then raise exception 'Not a member of this centre'; end if;
  if a.status not in ('accepted', 'declined') then raise exception 'Only a decided application can be reopened'; end if;
  if a.status = 'accepted' and to_regprocedure('public.chat_close_via(text,text,timestamptz)') is not null then
    execute 'select public.chat_close_via($1, $2, now())'
      using case when a.group_id is null then 'via_volunteer' else 'via_group' end, a.id::text;
  end if;
  update via_applications set status = 'waiting', decided_by = null, decided_at = null, consent_confirmed_at = null where id = p_app;
end $$;

create or replace function public.centre_set_children(p_role uuid, p_date date, p_children int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from via_roles where id = p_role and org_id = my_org()) then raise exception 'This role belongs to another centre'; end if;
  if p_children is not null and (p_children < 0 or p_children > 500) then raise exception 'Enter a number from 0 to 500'; end if;
  insert into via_sessions (role_id, date, children_count) values (p_role, p_date, p_children)
  on conflict (role_id, date) do update set children_count = excluded.children_count;
end $$;

create or replace function public.centre_decide_hours(p_ids uuid[], p_status text)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_status not in ('confirmed', 'rejected') then raise exception 'Unknown status'; end if;
  update via_hours h set status = p_status, decided_by = auth.uid(), decided_at = now()
    from via_roles r
   where h.id = any (p_ids) and r.id = h.role_id and r.org_id = my_org();
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- Students: log hours for a role a centre accepted them for
-- ---------------------------------------------------------------------
create or replace function public.log_via_hours(p_role uuid, p_date date, p_hours numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_old text;
begin
  if not exists (select 1 from via_applications a where a.role_id = p_role and a.status = 'accepted'
                   and ((a.group_id is null and a.applicant_id = auth.uid())
                        or (a.group_id is not null and exists (select 1 from via_group_members m where m.group_id = a.group_id and m.user_id = auth.uid())))) then
    raise exception 'A centre has to accept you for this role first';
  end if;
  if p_date is null or p_date > (now() at time zone 'Asia/Singapore')::date then raise exception 'Log a session once it has happened'; end if;
  if p_hours is null or p_hours <= 0 or p_hours > 12 then raise exception 'Enter the hours you volunteered, up to 12'; end if;
  select status into v_old from via_hours where role_id = p_role and user_id = auth.uid() and date = p_date;
  if v_old = 'confirmed' then raise exception 'The centre already confirmed this session'; end if;
  insert into via_hours (role_id, user_id, date, hours) values (p_role, auth.uid(), p_date, round(p_hours, 1))
  on conflict (role_id, user_id, date) do update set hours = excluded.hours, status = 'logged', decided_by = null, decided_at = null
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.my_via_hours()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'role_id', h.role_id, 'role', r.title, 'centre', o.name,
           'date', h.date, 'hours', h.hours, 'status', h.status) order by h.date desc), '[]')
    from via_hours h join via_roles r on r.id = h.role_id join organisations o on o.id = r.org_id
   where h.user_id = auth.uid();
$$;

-- Open roles now carry the role photo and the centre's own description
drop function if exists public.open_via_roles();
create function public.open_via_roles()
returns table (id uuid, centre text, area text, title text, what text, subjects text[], levels text[], day text,
               start_time time, end_time time, starts_on date, mode text, places int, filled int, min_age int,
               photo text, about text)
language sql stable security definer set search_path = public as $$
  select r.id, o.name, coalesce(o.area, ''), r.title, r.what, r.subjects, r.levels, r.day, r.start_time, r.end_time,
         r.starts_on, r.mode, r.places,
         (select count(*)::int from via_applications a, lateral via_application_people(a.id) p where a.role_id = r.id and a.status = 'accepted'),
         r.min_age, r.image_url, o.description
    from via_roles r join organisations o on o.id = r.org_id
   where r.status = 'open' and o.status = 'verified'
   order by r.starts_on, r.title;
$$;

-- ---------------------------------------------------------------------
-- Role photos: a public bucket; centre staff upload only into their centre's folder
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('centre-media', 'centre-media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "centre media: staff upload to own folder" on storage.objects;
create policy "centre media: staff upload to own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'centre-media'
              and (storage.foldername(name))[1] in (select org_id::text from public.org_members where user_id = auth.uid()));

drop policy if exists "centre media: staff delete own folder" on storage.objects;
create policy "centre media: staff delete own folder" on storage.objects for delete to authenticated
  using (bucket_id = 'centre-media'
         and (storage.foldername(name))[1] in (select org_id::text from public.org_members where user_id = auth.uid()));

-- ---------------------------------------------------------------------
-- Who can call what
-- ---------------------------------------------------------------------
revoke all on function public.my_org(), public.admin_create_centre_invite(text, int), public.admin_set_centre_status(uuid, text),
  public.claim_centre_invite(text, text, text, text, text, text, text, text, text), public.centre_dashboard(),
  public.save_centre_profile(text, text, text, text, text, text, text, text),
  public.save_via_role(uuid, text, text, text[], text[], text, time, time, date, text, text, int, int, text),
  public.set_via_role_status(uuid, text), public.set_via_role_image(uuid, text), public.centre_reopen_via_application(uuid),
  public.centre_set_children(uuid, date, int), public.centre_decide_hours(uuid[], text),
  public.log_via_hours(uuid, date, numeric), public.my_via_hours() from public, anon;

grant execute on function public.admin_create_centre_invite(text, int), public.admin_set_centre_status(uuid, text),
  public.claim_centre_invite(text, text, text, text, text, text, text, text, text), public.centre_dashboard(),
  public.save_centre_profile(text, text, text, text, text, text, text, text),
  public.save_via_role(uuid, text, text, text[], text[], text, time, time, date, text, text, int, int, text),
  public.set_via_role_status(uuid, text), public.set_via_role_image(uuid, text), public.centre_reopen_via_application(uuid),
  public.centre_set_children(uuid, date, int), public.centre_decide_hours(uuid[], text),
  public.log_via_hours(uuid, date, numeric), public.my_via_hours() to authenticated;
grant execute on function public.open_via_roles() to anon, authenticated;
