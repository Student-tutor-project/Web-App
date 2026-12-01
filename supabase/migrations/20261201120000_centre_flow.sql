-- =====================================================================
-- Founding-centre access, step 3: the code is the key, and the team's yes or no is emailed.
--
-- NOT RUN YET. Run it once in the Supabase SQL editor, after 20261201000000_centre_access.sql.
-- Safe to run twice.
--
-- How it works now:
--   1. An admin makes a code for a centre (admin_create_centre_code). It is tied to a name, not an
--      email: anyone holding the code can sign up with ANY email, once.
--   2. The centre types the code on centre.html. check_centre_code tells them it is valid before
--      they make an account; claim_centre_invite uses it up when they set the centre up.
--   3. The admin says yes or no (admin_decide_centre). The centre's staff are emailed the answer
--      by the centre-emails Edge Function (same Resend setup as the booking emails).
--
-- Email setup (once, needs the same RESEND_* function secrets as booking emails):
--   select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/centre-emails', 'centre_emails_url');
--   select vault.create_secret('<long random string>', 'centre_emails_secret');
--   and set the same random string as the function secret CENTRE_EMAILS_SECRET, then
--   supabase functions deploy centre-emails
-- Until that is done the decision still saves; only the email is skipped (with a warning in the logs).
-- =====================================================================

alter table public.organisations add column if not exists looking_for   text not null default '' check (length(looking_for) <= 400);
alter table public.organisations add column if not exists decision_note text not null default '' check (length(decision_note) <= 300);
alter table public.centre_invites add column if not exists label text not null default '' check (length(label) <= 120);

alter table public.organisations drop constraint if exists organisations_status_check;
alter table public.organisations add constraint organisations_status_check
  check (status in ('pending', 'verified', 'declined', 'suspended'));

-- ---------------------------------------------------------------------
-- Codes
-- ---------------------------------------------------------------------
-- A code is for a centre, not an email address.
create or replace function public.admin_create_centre_code(p_label text, p_days int default 14)
returns text language plpgsql volatile security definer set search_path = public as $$
declare chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text := ''; i int;
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  for i in 1..8 loop c := c || substr(chars, 1 + floor(random() * length(chars))::int, 1); end loop;
  insert into centre_invites (code_hash, email, label, created_by, expires_at)
  values (centre_code_hash(c), null, left(trim(coalesce(p_label, '')), 120), auth.uid(),
          now() + make_interval(days => greatest(1, least(coalesce(p_days, 14), 60))));
  return 'CTR-' || c;
end $$;

-- Lets a centre see its code works before it makes an account. Says yes or no, nothing else.
create or replace function public.check_centre_code(p_code text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from centre_invites
                  where code_hash = centre_code_hash(p_code) and used_at is null and expires_at > now());
$$;

create or replace function public.admin_centre_invites()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', i.id, 'label', i.label, 'email', i.email, 'created_at', i.created_at, 'expires_at', i.expires_at, 'used_at', i.used_at,
      'centre', (select o.name from organisations o where o.id = i.org_id),
      'state', case when i.used_at is not null then 'used' when i.expires_at < now() then 'expired' else 'waiting' end)
      order by i.created_at desc)
    from centre_invites i), '[]');
end $$;

-- ---------------------------------------------------------------------
-- The team's decision
-- ---------------------------------------------------------------------
create or replace function public.admin_decide_centre(p_org uuid, p_decision text, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  if p_decision not in ('verified', 'declined') then raise exception 'Say yes or no'; end if;
  update organisations set status = p_decision,
         decision_note = left(trim(coalesce(p_note, '')), 300),
         verified_at = case when p_decision = 'verified' then now() else verified_at end
   where id = p_org;
  if not found then raise exception 'No such centre'; end if;
end $$;

-- Email the centre when its status becomes verified or declined
create or replace function public.notify_centre_decision()
returns trigger language plpgsql security definer set search_path = public, extensions, vault, auth as $$
declare v_url text; v_secret text; v_to text;
begin
  if new.status is not distinct from old.status or new.status not in ('verified', 'declined') then return null; end if;
  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'centre_emails_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'centre_emails_secret';
  if v_url is null or v_secret is null then
    raise warning 'centre emails: Vault secrets centre_emails_url / centre_emails_secret are missing, no email sent';
    return null;
  end if;
  select u.email into v_to from org_members m join auth.users u on u.id = m.user_id
   where m.org_id = new.id order by m.created_at limit 1;
  if v_to is null then return null; end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', v_secret),
    body := jsonb_build_object('to', v_to, 'centre', new.name, 'decision', new.status, 'note', new.decision_note),
    timeout_milliseconds := 10000);
  return null;
end $$;
revoke all on function public.notify_centre_decision() from public, anon, authenticated;

drop trigger if exists centre_decision_email on public.organisations;
create trigger centre_decision_email after update of status on public.organisations
  for each row execute function public.notify_centre_decision();

-- ---------------------------------------------------------------------
-- Bio: what the centre is looking for (the agenda), next to "who we help"
-- ---------------------------------------------------------------------
drop function if exists public.save_centre_extras(text);
create or replace function public.save_centre_extras(p_serves text, p_looking text)
returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid := my_org();
begin
  if v_org is null then raise exception 'Not a member of any centre'; end if;
  update organisations set serves = left(trim(coalesce(p_serves, '')), 120),
                           looking_for = left(trim(coalesce(p_looking, '')), 400)
   where id = v_org;
end $$;

create or replace function public.admin_centres()
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', o.id, 'name', o.name, 'kind', o.kind, 'area', coalesce(o.area, ''), 'address', coalesce(o.address, ''),
      'registration', coalesce(o.registration, ''), 'contact', o.contact, 'phone', o.phone, 'description', o.description,
      'serves', o.serves, 'looking_for', o.looking_for, 'cover_url', o.cover_url, 'decision_note', o.decision_note,
      'status', o.status, 'created_at', o.created_at, 'verified_at', o.verified_at,
      'roles', (select count(*) from via_roles r where r.org_id = o.id),
      'email', (select u.email from org_members m join auth.users u on u.id = m.user_id
                 where m.org_id = o.id order by m.created_at limit 1)) order by o.created_at desc)
    from organisations o), '[]');
end $$;

-- the dashboard payload gains looking_for and the team's note
create or replace function public.centre_dashboard()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_org uuid := my_org();
begin
  if v_org is null then raise exception 'Not a member of any centre'; end if;
  return jsonb_build_object(
    'org', (select jsonb_build_object('id', o.id, 'name', o.name, 'kind', o.kind, 'address', o.address, 'area', o.area,
              'registration', o.registration, 'description', o.description, 'contact', o.contact, 'phone', o.phone,
              'status', o.status, 'verified_at', o.verified_at,
              'serves', o.serves, 'cover_url', o.cover_url, 'looking_for', o.looking_for, 'decision_note', o.decision_note)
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

-- open roles carry what the centre is looking for
drop function if exists public.open_via_roles();
create function public.open_via_roles()
returns table (id uuid, centre text, area text, title text, what text, subjects text[], levels text[], day text,
               start_time time, end_time time, starts_on date, mode text, places int, filled int, min_age int,
               photo text, about text, centre_cover text, serves text, looking_for text)
language sql stable security definer set search_path = public as $$
  select r.id, o.name, coalesce(o.area, ''), r.title, r.what, r.subjects, r.levels, r.day, r.start_time, r.end_time,
         r.starts_on, r.mode, r.places,
         (select count(*)::int from via_applications a, lateral via_application_people(a.id) p where a.role_id = r.id and a.status = 'accepted'),
         r.min_age, r.image_url, o.description, o.cover_url, o.serves, o.looking_for
    from via_roles r join organisations o on o.id = r.org_id
   where r.status = 'open' and o.status = 'verified'
   order by r.starts_on, r.title;
$$;

-- ---------------------------------------------------------------------
-- Who can call what
-- ---------------------------------------------------------------------
revoke all on function public.admin_create_centre_code(text, int), public.admin_decide_centre(uuid, text, text),
  public.admin_centre_invites(), public.admin_centres(), public.centre_dashboard(), public.save_centre_extras(text, text) from public, anon;
grant execute on function public.admin_create_centre_code(text, int), public.admin_decide_centre(uuid, text, text),
  public.admin_centre_invites(), public.admin_centres(), public.centre_dashboard(), public.save_centre_extras(text, text) to authenticated;
grant execute on function public.check_centre_code(text) to anon, authenticated;
grant execute on function public.open_via_roles() to anon, authenticated;
