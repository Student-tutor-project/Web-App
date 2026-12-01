-- =====================================================================
-- Founding-centre access, step 2: centre bio extras and the admin's centre desk.
--
-- NOT RUN YET. Run it once in the Supabase SQL editor, after 20261130120000_centre_dashboard.sql.
-- Safe to run twice.
--
-- Adds:
--   * centre bio extras: a cover photo and a line on which children the centre serves
--     (shown to volunteers on role cards, next to the "About your centre" text)
--   * admin_centres(): every centre with its status, owner email and role count
--   * admin_centre_invites(): every access code made so far (used, waiting, expired), no code text
--   * admin_revoke_centre_invite(): cancel a code that has not been used
-- Making a code and checking a centre use the functions from the previous migration, now from
-- the Centres tab of admin.html.
-- =====================================================================

alter table public.organisations add column if not exists serves    text not null default '' check (length(serves) <= 120);
alter table public.organisations add column if not exists cover_url text not null default '' check (length(cover_url) <= 500);

create or replace function public.centre_dashboard()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_org uuid := my_org();
begin
  if v_org is null then raise exception 'Not a member of any centre'; end if;
  return jsonb_build_object(
    'org', (select jsonb_build_object('id', o.id, 'name', o.name, 'kind', o.kind, 'address', o.address, 'area', o.area,
              'registration', o.registration, 'description', o.description, 'contact', o.contact, 'phone', o.phone,
              'status', o.status, 'verified_at', o.verified_at,
              'serves', o.serves, 'cover_url', o.cover_url)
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

create or replace function public.save_centre_extras(p_serves text)
returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid := my_org();
begin
  if v_org is null then raise exception 'Not a member of any centre'; end if;
  update organisations set serves = left(trim(coalesce(p_serves, '')), 120) where id = v_org;
end $$;

-- only a picture this centre uploaded to its own folder in centre-media, or '' to remove it
create or replace function public.set_centre_cover(p_url text)
returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid := my_org(); v_url text := trim(coalesce(p_url, ''));
begin
  if v_org is null then raise exception 'Not a member of any centre'; end if;
  if v_url <> '' and v_url not like '%/storage/v1/object/public/centre-media/' || v_org::text || '/%' then
    raise exception 'Upload the photo here first';
  end if;
  update organisations set cover_url = v_url where id = v_org;
end $$;

-- Open roles now also carry the centre's cover photo and who it serves
drop function if exists public.open_via_roles();
create function public.open_via_roles()
returns table (id uuid, centre text, area text, title text, what text, subjects text[], levels text[], day text,
               start_time time, end_time time, starts_on date, mode text, places int, filled int, min_age int,
               photo text, about text, centre_cover text, serves text)
language sql stable security definer set search_path = public as $$
  select r.id, o.name, coalesce(o.area, ''), r.title, r.what, r.subjects, r.levels, r.day, r.start_time, r.end_time,
         r.starts_on, r.mode, r.places,
         (select count(*)::int from via_applications a, lateral via_application_people(a.id) p where a.role_id = r.id and a.status = 'accepted'),
         r.min_age, r.image_url, o.description, o.cover_url, o.serves
    from via_roles r join organisations o on o.id = r.org_id
   where r.status = 'open' and o.status = 'verified'
   order by r.starts_on, r.title;
$$;

-- ---------------------------------------------------------------------
-- Admin: the centre desk
-- ---------------------------------------------------------------------
create or replace function public.admin_centres()
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', o.id, 'name', o.name, 'kind', o.kind, 'area', coalesce(o.area, ''), 'address', coalesce(o.address, ''),
      'registration', coalesce(o.registration, ''), 'contact', o.contact, 'phone', o.phone, 'description', o.description,
      'status', o.status, 'created_at', o.created_at, 'verified_at', o.verified_at,
      'roles', (select count(*) from via_roles r where r.org_id = o.id),
      'email', (select u.email from org_members m join auth.users u on u.id = m.user_id
                 where m.org_id = o.id order by m.created_at limit 1)) order by o.created_at desc)
    from organisations o), '[]');
end $$;

create or replace function public.admin_centre_invites()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', i.id, 'email', i.email, 'created_at', i.created_at, 'expires_at', i.expires_at, 'used_at', i.used_at,
      'centre', (select o.name from organisations o where o.id = i.org_id),
      'state', case when i.used_at is not null then 'used' when i.expires_at < now() then 'expired' else 'waiting' end)
      order by i.created_at desc)
    from centre_invites i), '[]');
end $$;

create or replace function public.admin_revoke_centre_invite(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  update centre_invites set expires_at = now() where id = p_id and used_at is null;
end $$;

revoke all on function public.centre_dashboard(), public.save_centre_extras(text), public.set_centre_cover(text),
  public.admin_centres(), public.admin_centre_invites(), public.admin_revoke_centre_invite(uuid) from public, anon;
grant execute on function public.centre_dashboard(), public.save_centre_extras(text), public.set_centre_cover(text),
  public.admin_centres(), public.admin_centre_invites(), public.admin_revoke_centre_invite(uuid) to authenticated;
grant execute on function public.open_via_roles() to anon, authenticated;
