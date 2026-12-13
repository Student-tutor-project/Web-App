-- Chat, part 2: logged-in volunteers can message a community centre, message one person, or
-- start a group chat. Builds on 20261128160000_chat.sql (tables, chat_send, reports, RLS).
--
-- NOT RUN YET. Run it by hand in the Supabase SQL editor AFTER 20261128160000_chat.sql,
-- 20261128150000_via_groups.sql and the centre migrations (20261130120000, 20261201000000,
-- 20261201120000). Safe to run twice.
--
-- New kinds of chat (chat_conversations.track):
--   centre  one volunteer and the WHOLE staff team of one centre. This is how a student
--           messages a centre. Every staff member is in it, and new staff are added
--           automatically, so no adult at a centre is ever alone with a student.
--   direct  two people. Only allowed between two under-18s, or between two adults
--           (an adult volunteer and another adult volunteer, or an adult volunteer and one
--           staff member). An adult can never start a one-to-one chat with an under-18.
--   group   started by a volunteer: a name, at least 3 people, volunteers the starter already
--           knows, and optionally one centre (which adds that centre's whole staff team;
--           single staff members can't be added on their own).
--           Members can also share an invite code or link (see "Group invites" below).
--
-- The safeguard, enforced here and not only in the page:
--   * "Under 18" means born in a year that could still make you 17 this year (age this year
--     <= 18). This errs on the safe side: someone who turned 18 in January is treated as under
--     18 until the end of the year.
--   * A birth year can't be changed once saved (only our team can), so nobody can switch age
--     band to reach younger students.
--   * You can only message people you already share something with: the same VIA group,
--     a chat you are both in, or (for centre staff) a volunteer who applied to your centre.
--     Students can message any centre our team has checked.
--   * chat_send re-checks every time: a chat left with exactly one adult and one under-18
--     (and no centre team) can't be used, even if it was fine when it started.
--   * Our team (is_admin) can read every chat, as before. Reports, the contact filter
--     (no phone numbers, links or other apps), the rate limit and freezing all apply.
--
-- Roles are never read from user_metadata: staff = org_members, volunteers = volunteer_profiles.

-- ---------------------------------------------------------------------------------------------
-- Columns and checks
-- ---------------------------------------------------------------------------------------------
alter table public.chat_conversations drop constraint if exists chat_conversations_track_check;
alter table public.chat_conversations add constraint chat_conversations_track_check
  check (track in ('lesson', 'via_group', 'via_volunteer', 'centre', 'direct', 'group'));
alter table public.chat_conversations add column if not exists created_by uuid references auth.users (id) on delete set null;
create index if not exists chat_conversations_org on public.chat_conversations (org_id);
create index if not exists chat_conversations_created_by on public.chat_conversations (created_by, created_at);

-- ---------------------------------------------------------------------------------------------
-- Birth year is fixed once saved (our team can still correct it)
-- ---------------------------------------------------------------------------------------------
create or replace function public.volunteer_birth_year_locked()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.birth_year is distinct from old.birth_year and not coalesce(is_admin(), false) then
    raise exception 'Your birth year can''t be changed once saved. Email our team if it is wrong.';
  end if;
  return new;
end $$;
revoke all on function public.volunteer_birth_year_locked() from public, anon, authenticated;

drop trigger if exists volunteer_birth_year_locked on public.volunteer_profiles;
create trigger volunteer_birth_year_locked before update of birth_year on public.volunteer_profiles
  for each row execute function public.volunteer_birth_year_locked();

-- ---------------------------------------------------------------------------------------------
-- Who someone is, for chat. Not callable from the browser.
-- ---------------------------------------------------------------------------------------------
create or replace function public.chat_is_staff(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from org_members where user_id = p_user);
$$;

-- true = under 18 (or could still be), false = adult, null = neither a volunteer nor staff
create or replace function public.chat_minor(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from org_members where user_id = p_user) then false
    else (select volunteer_age(v.birth_year) <= 18 from volunteer_profiles v where v.id = p_user)
  end;
$$;

create or replace function public.chat_name(p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select nullif(m.display_name, '') from org_members m where m.user_id = p_user order by m.created_at limit 1),
    (select v.first_name from volunteer_profiles v where v.id = p_user),
    'Someone');
$$;

-- people p_me already shares something with (never themselves)
create or replace function public.chat_connected(p_me uuid, p_other uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_me <> p_other and (
    -- same VIA group
    exists (select 1 from via_group_members a join via_group_members b on b.group_id = a.group_id
             where a.user_id = p_me and b.user_id = p_other)
    -- both still in a chat together
    or exists (select 1 from chat_members a join chat_members b on b.conversation_id = a.conversation_id
                where a.user_id = p_me and b.user_id = p_other and a.left_at is null and b.left_at is null)
    -- staff and a volunteer who applied to their centre (either way round)
    or exists (select 1 from via_applications x join via_roles r on r.id = x.role_id
                 join org_members s on s.org_id = r.org_id
                where (s.user_id = p_me and p_other in (select p.user_id from via_application_people(x.id) p))
                   or (s.user_id = p_other and p_me in (select p.user_id from via_application_people(x.id) p)))
  );
$$;

revoke all on function public.chat_is_staff(uuid), public.chat_minor(uuid), public.chat_name(uuid),
  public.chat_connected(uuid, uuid) from public, anon, authenticated;

-- Is this chat allowed to carry messages right now? Checked by chat_send on every message.
create or replace function public.chat_conv_safe(p_conv uuid)
returns boolean language sql stable security definer set search_path = public as $$
  with c as (select track, org_id from chat_conversations where id = p_conv),
       live as (select m.user_id, m.role, chat_minor(m.user_id) as minor
                  from chat_members m where m.conversation_id = p_conv and m.left_at is null)
  select case
    -- older kinds keep their own rules
    when (select track from c) not in ('centre', 'direct', 'group') then true
    -- a centre chat needs its staff team in it
    when (select track from c) = 'centre' then exists (select 1 from live where role = 'staff')
    -- otherwise: never exactly one adult and one under-18
    else not ((select count(*) from live) = 2
              and exists (select 1 from live where minor) and exists (select 1 from live where minor is not true))
         and (select count(*) from live) >= 2
  end;
$$;
revoke all on function public.chat_conv_safe(uuid) from public, anon, authenticated;

-- Put every current staff member of a centre into its open centre/group chats, and mark staff
-- who have left the centre as left. VIA chats are kept up to date by chat_open_via.
create or replace function public.chat_sync_org_staff(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into chat_members (conversation_id, user_id, role, display_name, is_minor)
  select c.id, s.user_id, 'staff', coalesce(nullif(s.display_name, ''), 'Centre staff'), false
    from chat_conversations c join org_members s on s.org_id = c.org_id
   where c.org_id = p_org and c.track in ('centre', 'group')
  on conflict (conversation_id, user_id) do update
     set role = 'staff', display_name = excluded.display_name, is_minor = false, left_at = null;

  update chat_members m set left_at = now()
    from chat_conversations c
   where c.id = m.conversation_id and c.org_id = p_org and c.track in ('centre', 'group')
     and m.role = 'staff' and m.left_at is null
     and not exists (select 1 from org_members s where s.org_id = p_org and s.user_id = m.user_id);
end $$;
revoke all on function public.chat_sync_org_staff(uuid) from public, anon, authenticated;

create or replace function public.chat_on_org_members()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    if tg_op in ('INSERT', 'UPDATE') then perform chat_sync_org_staff(new.org_id); end if;
    if tg_op in ('DELETE', 'UPDATE') and (tg_op = 'DELETE' or old.org_id <> new.org_id) then perform chat_sync_org_staff(old.org_id); end if;
  exception when others then
    raise warning 'chat_on_org_members: %', sqlerrm;    -- never block a staff change
  end;
  return null;
end $$;
revoke all on function public.chat_on_org_members() from public, anon, authenticated;

drop trigger if exists chat_on_org_members on public.org_members;
create trigger chat_on_org_members after insert or update or delete on public.org_members
  for each row execute function public.chat_on_org_members();

-- too many new chats in a day looks like spam
create or replace function public.chat_new_ok()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if (select count(*) from chat_conversations where created_by = auth.uid() and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'You have started a lot of chats today. Try again tomorrow.';
  end if;
end $$;
revoke all on function public.chat_new_ok() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- What the "New chat" box shows: centres I can message, and people I already know.
-- Never shows ages or birth years; only whether a one-to-one chat is allowed.
-- ---------------------------------------------------------------------------------------------
create or replace function public.chat_contacts()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_me    uuid := auth.uid();
  v_minor boolean;
  v_staff boolean;
begin
  if v_me is null then raise exception 'Log in first'; end if;
  v_staff := chat_is_staff(v_me);
  v_minor := chat_minor(v_me);
  if v_minor is null then
    return jsonb_build_object('ready', false);   -- needs a volunteer profile first
  end if;

  return jsonb_build_object(
    'ready', true,
    'staff', v_staff,
    -- students message any centre our team has checked; staff don't message other centres
    'centres', case when v_staff then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('org_id', o.id, 'name', o.name, 'area', coalesce(o.area, '')) order by o.name)
        from organisations o where o.status = 'verified'), '[]'::jsonb) end,
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', p.id,
               'name', chat_name(p.id),
               'kind', case when chat_is_staff(p.id) then 'staff' else 'volunteer' end,
               'centre', (select o.name from org_members s join organisations o on o.id = s.org_id where s.user_id = p.id order by s.created_at limit 1),
               'can_direct', chat_minor(p.id) = v_minor)
             order by chat_name(p.id))
        from (
          select b.user_id as id from via_group_members a join via_group_members b on b.group_id = a.group_id where a.user_id = v_me
          union
          select b.user_id from chat_members a join chat_members b on b.conversation_id = a.conversation_id
           where a.user_id = v_me and a.left_at is null and b.left_at is null
          union
          -- staff: volunteers who applied to my centre
          select p.user_id from org_members s join via_roles r on r.org_id = s.org_id
            join via_applications x on x.role_id = r.id, lateral via_application_people(x.id) p
           where s.user_id = v_me
        ) p
       where p.id <> v_me and chat_minor(p.id) is not null
         -- an under-18 doesn't see individual staff here: they message the centre as a whole
         and not (v_minor and chat_is_staff(p.id))), '[]'::jsonb),
    -- staff: their centre's volunteers, to open a chat with the centre team
    'my_volunteers', case when not v_staff then '[]'::jsonb else coalesce((
      select jsonb_agg(distinct jsonb_build_object('user_id', p.user_id, 'name', p.first_name, 'org_id', r.org_id))
        from org_members s join via_roles r on r.org_id = s.org_id
        join via_applications x on x.role_id = r.id, lateral via_application_people(x.id) p
       where s.user_id = v_me), '[]'::jsonb) end
  );
end $$;

-- ---------------------------------------------------------------------------------------------
-- Message a centre (a student and the whole staff team). A student opens it with any checked
-- centre; staff can open it with a volunteer who applied to their centre.
-- ---------------------------------------------------------------------------------------------
create or replace function public.chat_start_centre(p_org uuid, p_student uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_student uuid;
  v_org     organisations;
  v_key     text;
  v_conv    uuid;
begin
  if auth.uid() is null then raise exception 'Log in first'; end if;
  select * into v_org from organisations where id = p_org;
  if v_org.id is null then raise exception 'That centre wasn''t found.'; end if;

  if p_student is null or p_student = auth.uid() then
    -- a student messaging a centre
    if chat_is_staff(auth.uid()) then raise exception 'Centre staff can''t message other centres here.'; end if;
    if not exists (select 1 from volunteer_profiles where id = auth.uid()) then raise exception 'Fill in your volunteer profile first.'; end if;
    if v_org.status <> 'verified' then raise exception 'That centre isn''t taking messages yet.'; end if;
    v_student := auth.uid();
  else
    -- staff opening a chat with one of their volunteers
    if not is_org_member(p_org) then raise exception 'You can only message volunteers of your own centre.'; end if;
    if not exists (select 1 from via_applications x join via_roles r on r.id = x.role_id, lateral via_application_people(x.id) p
                    where r.org_id = p_org and p.user_id = p_student) then
      raise exception 'You can only message volunteers who applied to your centre.';
    end if;
    v_student := p_student;
  end if;
  if not exists (select 1 from org_members where org_id = p_org) then raise exception 'That centre has no staff yet.'; end if;

  v_key := p_org || ':' || v_student;
  select id into v_conv from chat_conversations where track = 'centre' and context_key = v_key;
  if v_conv is null then
    perform chat_new_ok();
    insert into chat_conversations (track, context_key, org_id, title, created_by)
    values ('centre', v_key, p_org, left(chat_name(v_student) || ' and ' || v_org.name, 120), auth.uid())
    returning id into v_conv;
  end if;

  insert into chat_members (conversation_id, user_id, role, display_name, is_minor)
  values (v_conv, v_student, 'volunteer', chat_name(v_student), coalesce(chat_minor(v_student), true))
  on conflict (conversation_id, user_id) do update set left_at = null, is_minor = excluded.is_minor;
  perform chat_sync_org_staff(p_org);
  return v_conv;
end $$;

-- ---------------------------------------------------------------------------------------------
-- One-to-one: two under-18s, or two adults, who already know each other.
-- ---------------------------------------------------------------------------------------------
create or replace function public.chat_start_direct(p_user uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_me    uuid := auth.uid();
  v_a     boolean;
  v_b     boolean;
  v_key   text;
  v_conv  uuid;
begin
  if v_me is null then raise exception 'Log in first'; end if;
  v_a := chat_minor(v_me);
  v_b := chat_minor(p_user);
  if v_a is null then raise exception 'Fill in your volunteer profile first.'; end if;
  if v_b is null or p_user = v_me then raise exception 'That person can''t be messaged.'; end if;
  if not chat_connected(v_me, p_user) then
    raise exception 'You can only message people you volunteer with or already chat with.';
  end if;
  if v_a <> v_b then
    raise exception 'One-to-one chats between an adult and an under-18 aren''t allowed. Use a group chat, or message the centre.';
  end if;

  v_key := least(v_me::text, p_user::text) || ':' || greatest(v_me::text, p_user::text);
  select id into v_conv from chat_conversations where track = 'direct' and context_key = v_key;
  if v_conv is null then
    perform chat_new_ok();
    insert into chat_conversations (track, context_key, title, created_by)
    values ('direct', v_key, '', v_me) returning id into v_conv;
  end if;

  insert into chat_members (conversation_id, user_id, role, display_name, is_minor)
  values (v_conv, v_me, case when chat_is_staff(v_me) then 'staff' else 'volunteer' end, chat_name(v_me), v_a),
         (v_conv, p_user, case when chat_is_staff(p_user) then 'staff' else 'volunteer' end, chat_name(p_user), v_b)
  on conflict (conversation_id, user_id) do update set left_at = null, is_minor = excluded.is_minor;
  return v_conv;
end $$;

-- ---------------------------------------------------------------------------------------------
-- Group chats, started by a volunteer
-- ---------------------------------------------------------------------------------------------
create or replace function public.chat_add_people(p_conv uuid, p_members uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  foreach v_id in array coalesce(p_members, '{}') loop
    continue when v_id = auth.uid();
    if chat_minor(v_id) is null or chat_is_staff(v_id) then
      raise exception 'Only volunteers can be added one by one. Add a centre to bring in its whole staff team.';
    end if;
    if not chat_connected(auth.uid(), v_id) then
      raise exception 'You can only add people you volunteer with or already chat with.';
    end if;
    insert into chat_members (conversation_id, user_id, role, display_name, is_minor)
    values (p_conv, v_id, 'volunteer', chat_name(v_id), chat_minor(v_id))
    on conflict (conversation_id, user_id) do update set left_at = null, is_minor = excluded.is_minor;
  end loop;
end $$;
revoke all on function public.chat_add_people(uuid, uuid[]) from public, anon, authenticated;

create or replace function public.chat_create_group(p_name text, p_members uuid[], p_org uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_conv uuid;
  v_n    int;
begin
  if auth.uid() is null then raise exception 'Log in first'; end if;
  if chat_is_staff(auth.uid()) or not exists (select 1 from volunteer_profiles where id = auth.uid()) then
    raise exception 'Only volunteers can start group chats.';
  end if;
  if char_length(v_name) not between 2 and 60 then raise exception 'Give the group a name (2 to 60 characters).'; end if;
  if coalesce(array_length(p_members, 1), 0) > 30 then raise exception 'A group can have up to 30 volunteers.'; end if;
  if p_org is not null and not exists (
       select 1 from organisations o where o.id = p_org and o.status = 'verified'
          and exists (select 1 from org_members s where s.org_id = o.id)
          and (exists (select 1 from chat_conversations c join chat_members m on m.conversation_id = c.id
                        where c.org_id = o.id and m.user_id = auth.uid() and m.left_at is null)
               or exists (select 1 from via_applications x join via_roles r on r.id = x.role_id, lateral via_application_people(x.id) p
                           where r.org_id = o.id and p.user_id = auth.uid()))) then
    raise exception 'You can add a centre you have applied to or already message.';
  end if;
  perform chat_new_ok();

  insert into chat_conversations (track, context_key, org_id, title, created_by)
  values ('group', gen_random_uuid()::text, p_org, v_name, auth.uid()) returning id into v_conv;
  insert into chat_members (conversation_id, user_id, role, display_name, is_minor)
  values (v_conv, auth.uid(), 'volunteer', chat_name(auth.uid()), chat_minor(auth.uid()));
  perform chat_add_people(v_conv, p_members);
  if p_org is not null then perform chat_sync_org_staff(p_org); end if;

  select count(*) into v_n from chat_members where conversation_id = v_conv and left_at is null;
  if v_n < 3 then
    raise exception 'A group needs at least 3 people. For two people, start a one-to-one chat instead.';
  end if;
  return v_conv;
end $$;

create or replace function public.chat_group_add(p_conv uuid, p_members uuid[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from chat_conversations c join chat_members m on m.conversation_id = c.id
                  where c.id = p_conv and c.track = 'group' and c.status = 'open'
                    and m.user_id = auth.uid() and m.left_at is null and m.role = 'volunteer') then
    raise exception 'Only volunteers in this group can add people.';
  end if;
  if (select count(*) from chat_members where conversation_id = p_conv and left_at is null and role = 'volunteer')
     + coalesce(array_length(p_members, 1), 0) > 31 then
    raise exception 'A group can have up to 30 volunteers.';
  end if;
  perform chat_add_people(p_conv, p_members);
end $$;

-- leave a group (staff stay while they work at the centre; a centre team can't leave a group
-- one person at a time)
create or replace function public.chat_group_leave(p_conv uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update chat_members m set left_at = now()
    from chat_conversations c
   where c.id = m.conversation_id and c.id = p_conv and c.track = 'group'
     and m.user_id = auth.uid() and m.role = 'volunteer' and m.left_at is null;
  if not found then raise exception 'You''re not in this group.'; end if;
end $$;

-- ---------------------------------------------------------------------------------------------
-- chat_send: same as before, plus the safety re-check for the new kinds of chat
-- ---------------------------------------------------------------------------------------------
create or replace function public.chat_send(p_conv uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_body   text := btrim(coalesce(p_body, ''));
  v_conv   chat_conversations;
  v_reason text;
  v_id     bigint;
  v_tries  int;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'reason', 'signed_out'); end if;
  select * into v_conv from chat_conversations where id = p_conv;
  if not found or not exists (select 1 from chat_members where conversation_id = p_conv and user_id = auth.uid() and left_at is null) then
    return jsonb_build_object('ok', false, 'reason', 'not_member');
  end if;
  if v_conv.status = 'frozen' then return jsonb_build_object('ok', false, 'reason', 'frozen'); end if;
  if v_conv.closes_at is not null and v_conv.closes_at <= now() then return jsonb_build_object('ok', false, 'reason', 'closed'); end if;
  if not chat_conv_safe(p_conv) then return jsonb_build_object('ok', false, 'reason', 'unsafe_pair'); end if;
  if v_body = '' then return jsonb_build_object('ok', false, 'reason', 'empty'); end if;
  if char_length(v_body) > 2000 then return jsonb_build_object('ok', false, 'reason', 'too_long'); end if;
  if (select count(*) from chat_messages where sender_id = auth.uid() and created_at > now() - interval '1 minute') >= 12 then
    return jsonb_build_object('ok', false, 'reason', 'slow_down');
  end if;

  v_reason := chat_contact_reason(v_body);
  if v_reason is not null then
    insert into chat_blocked (conversation_id, sender_id, body, reason) values (p_conv, auth.uid(), v_body, v_reason);
    select count(*) into v_tries from chat_blocked where sender_id = auth.uid() and created_at > now() - interval '24 hours';
    if v_tries >= 3 and not exists (
      select 1 from chat_reports where conversation_id = p_conv and reason = 'auto_contact' and status = 'open') then
      insert into chat_reports (conversation_id, reporter_id, reason, details)
      values (p_conv, null, 'auto_contact', format('%s tried to share contact details %s times in 24 hours.',
              coalesce((select display_name from chat_members where conversation_id = p_conv and user_id = auth.uid()), 'A member'), v_tries));
    end if;
    return jsonb_build_object('ok', false, 'reason', 'contact', 'kind', v_reason);
  end if;

  insert into chat_messages (conversation_id, sender_id, body) values (p_conv, auth.uid(), v_body) returning id into v_id;
  update chat_members set last_read_at = now() where conversation_id = p_conv and user_id = auth.uid();
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- The chats list, as before plus: org_id, whether the chat is paused by the safety rule, and
-- whether I can add people (groups).
-- ---------------------------------------------------------------------------------------------
drop function if exists public.chat_my_conversations();
create function public.chat_my_conversations()
returns table (id uuid, track text, title text, people text, my_role text, is_open boolean, frozen boolean,
               closes_at timestamptz, unread integer, last_body text, last_at timestamptz, has_minor boolean,
               unsafe boolean, org_id uuid)
language sql stable security definer set search_path = public as $$
  select c.id, c.track,
         c.title,
         (select string_agg(o.display_name, ', ' order by o.role, o.display_name)
            from chat_members o where o.conversation_id = c.id and o.user_id <> auth.uid() and o.left_at is null),
         me.role,
         (c.status = 'open' and (c.closes_at is null or c.closes_at > now()) and me.left_at is null and chat_conv_safe(c.id)),
         c.status = 'frozen',
         c.closes_at,
         (select count(*)::int from chat_messages x
            where x.conversation_id = c.id and x.hidden_at is null and x.created_at > me.last_read_at
              and x.sender_id is distinct from auth.uid()),
         l.body, l.created_at,
         exists (select 1 from chat_members k where k.conversation_id = c.id and k.is_minor and k.left_at is null),
         not chat_conv_safe(c.id),
         c.org_id
  from chat_members me
  join chat_conversations c on c.id = me.conversation_id
  left join lateral (select x.body, x.created_at from chat_messages x
                     where x.conversation_id = c.id and x.hidden_at is null
                       and (me.left_at is null or x.created_at <= me.left_at)
                     order by x.created_at desc limit 1) l on true
  where me.user_id = auth.uid()
  order by coalesce(l.created_at, c.created_at) desc;
$$;
revoke all on function public.chat_my_conversations() from public, anon;
grant execute on function public.chat_my_conversations() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Group invites: any volunteer in a group can make an invite code (shown as a link too) and
-- send it outside the app, for example to a class. Someone with the code joins after logging in.
--   * Codes last 7 days, can be replaced (old one stops working) or turned off.
--   * Staff can't join by code: a centre only ever joins a group as its whole staff team.
--   * The under-18 rule: you can only join by code if everyone in the group is in your age band
--     (all under 18, or all adults), or the group includes a centre's staff team. Otherwise a
--     member who already knows you has to add you. So a stranger adult can't use a code to get
--     into a group of under-18s.
--   * 10 wrong codes in an hour and you have to wait, so codes can't be guessed.
-- ---------------------------------------------------------------------------------------------
alter table public.chat_conversations add column if not exists invite_code text;
alter table public.chat_conversations add column if not exists invite_expires_at timestamptz;
create unique index if not exists chat_conversations_invite on public.chat_conversations (invite_code) where invite_code is not null;

create table if not exists public.chat_join_attempts (
  user_id uuid not null references auth.users (id) on delete cascade,
  at      timestamptz not null default now()
);
create index if not exists chat_join_attempts_user on public.chat_join_attempts (user_id, at);
alter table public.chat_join_attempts enable row level security;   -- no policies: functions only
revoke all on public.chat_join_attempts from anon, authenticated;

create or replace function public.chat_group_invite(p_conv uuid, p_new boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_conv chat_conversations; v_code text; c text; i int;
  chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  select * into v_conv from chat_conversations where id = p_conv;
  if v_conv.track is distinct from 'group' or v_conv.status <> 'open' or not exists (
       select 1 from chat_members where conversation_id = p_conv and user_id = auth.uid() and left_at is null and role = 'volunteer') then
    raise exception 'Only volunteers in this group can invite people.';
  end if;
  if not p_new and v_conv.invite_code is not null and v_conv.invite_expires_at > now() then
    return jsonb_build_object('code', v_conv.invite_code, 'expires_at', v_conv.invite_expires_at);
  end if;
  loop
    c := '';
    for i in 1..8 loop c := c || substr(chars, 1 + floor(random() * length(chars))::int, 1); end loop;
    v_code := substr(c, 1, 4) || '-' || substr(c, 5, 4);
    exit when not exists (select 1 from chat_conversations where invite_code = v_code);
  end loop;
  update chat_conversations set invite_code = v_code, invite_expires_at = now() + interval '7 days' where id = p_conv;
  return jsonb_build_object('code', v_code, 'expires_at', now() + interval '7 days');
end $$;

create or replace function public.chat_group_invite_off(p_conv uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from chat_members where conversation_id = p_conv and user_id = auth.uid() and left_at is null and role = 'volunteer') then
    raise exception 'Only volunteers in this group can change its invite.';
  end if;
  update chat_conversations set invite_code = null, invite_expires_at = null where id = p_conv and track = 'group';
end $$;

create or replace function public.chat_join_group(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_code  text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_conv  chat_conversations;
  v_minor boolean;
begin
  if auth.uid() is null then raise exception 'Log in first'; end if;
  if chat_is_staff(auth.uid()) then raise exception 'Centre staff join groups as a whole team, when a volunteer adds the centre.'; end if;
  v_minor := chat_minor(auth.uid());
  if v_minor is null then raise exception 'Fill in your volunteer profile first.'; end if;
  if (select count(*) from chat_join_attempts where user_id = auth.uid() and at > now() - interval '1 hour') >= 10 then
    raise exception 'Too many wrong codes. Wait an hour, then try again.';
  end if;
  if length(v_code) = 8 then v_code := substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4); end if;

  select * into v_conv from chat_conversations
   where invite_code = v_code and track = 'group' and status = 'open' and invite_expires_at > now();
  if v_conv.id is null then
    -- returns null instead of raising, so the failed attempt is kept (a raise would undo it)
    insert into chat_join_attempts (user_id) values (auth.uid());
    return null;
  end if;

  if exists (select 1 from chat_members where conversation_id = v_conv.id and user_id = auth.uid() and left_at is null) then
    return v_conv.id;   -- already in
  end if;
  if (select count(*) from chat_members where conversation_id = v_conv.id and left_at is null and role = 'volunteer') >= 30 then
    raise exception 'This group is full (30 volunteers).';
  end if;
  -- the under-18 rule: a code only works where everyone is in your age band, or a centre team is in the group
  if not exists (select 1 from chat_members where conversation_id = v_conv.id and left_at is null and role = 'staff')
     and exists (select 1 from chat_members m where m.conversation_id = v_conv.id and m.left_at is null
                  and coalesce(chat_minor(m.user_id), false) <> v_minor) then
    raise exception 'This code can''t put adults and under-18s together in a group without a centre''s staff. Ask a member you volunteer with to add you.';
  end if;

  insert into chat_members (conversation_id, user_id, role, display_name, is_minor)
  values (v_conv.id, auth.uid(), 'volunteer', chat_name(auth.uid()), v_minor)
  on conflict (conversation_id, user_id) do update set left_at = null, is_minor = excluded.is_minor, joined_at = now();
  return v_conv.id;
end $$;

revoke all on function public.chat_group_invite(uuid, boolean), public.chat_group_invite_off(uuid), public.chat_join_group(text) from public, anon;
grant execute on function public.chat_group_invite(uuid, boolean), public.chat_group_invite_off(uuid), public.chat_join_group(text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Clean-up: the new kinds of chat never "close", so delete them after 12 months with no message
-- (unless a report is still open or recently reviewed). Older rules unchanged.
-- ---------------------------------------------------------------------------------------------
create or replace function public.chat_purge()
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from chat_reports where status <> 'open' and reviewed_at < now() - interval '24 months';
  delete from chat_conversations c
   where (c.closes_at < now() - interval '12 months'
          or (c.track in ('centre', 'direct', 'group')
              and coalesce((select max(x.created_at) from chat_messages x where x.conversation_id = c.id), c.created_at)
                  < now() - interval '12 months'))
     and not exists (select 1 from chat_reports r where r.conversation_id = c.id and (r.status = 'open' or r.reviewed_at > now() - interval '24 months'));
  delete from chat_join_attempts where at < now() - interval '1 day';
  if to_regclass('public.chat_guardian_views') is not null then   -- gone once parent tutoring is removed
    execute 'delete from public.chat_guardian_views where viewed_at < now() - interval ''12 months''';
  end if;
end $$;
revoke all on function public.chat_purge() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Who can call what: signed-in people only. Every function checks auth.uid() itself as well.
-- ---------------------------------------------------------------------------------------------
revoke all on function public.chat_contacts(), public.chat_start_centre(uuid, uuid), public.chat_start_direct(uuid),
  public.chat_create_group(text, uuid[], uuid), public.chat_group_add(uuid, uuid[]), public.chat_group_leave(uuid),
  public.chat_send(uuid, text) from public, anon;
grant execute on function public.chat_contacts(), public.chat_start_centre(uuid, uuid), public.chat_start_direct(uuid),
  public.chat_create_group(text, uuid[], uuid), public.chat_group_add(uuid, uuid[]), public.chat_group_leave(uuid),
  public.chat_send(uuid, text) to authenticated;
