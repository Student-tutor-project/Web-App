-- In-app chat for both tracks.
--
-- Rules (agreed by the design council, 2026-11-28):
--   * Every chat hangs off something the platform created. There are no open DMs.
--       lesson         parent and tutor, opened automatically by their first booking
--       via_group      a community centre's staff and an accepted volunteer group
--       via_volunteer  a centre's staff and one volunteer who applied alone
--     Students never message each other privately, and nobody can start a chat with a stranger.
--   * Only database functions add people to a chat. Roles are never read from user_metadata.
--   * Messages are sent only through chat_send(), which checks membership, open status, a rate
--     limit and the contact filter. Blocked attempts are kept for the team and three in a day open
--     a report automatically.
--   * No attachments, no edits, no deletes by users (evidence is kept). The team can hide a message
--     or freeze a chat.
--   * Lesson chats turn read-only 14 days after the pair's last lesson and reopen on a new booking.
--   * A guardian of an under-18 tutor can read that tutor's chats through their consent link.
--   * Chats are deleted 12 months after they close; reviewed reports 24 months after review.
--
-- Needs: public.bookings, public.tutor_profiles (display_name, under_18), public.guardian_requests,
-- public.is_admin(). Run in the Supabase SQL editor, or with `supabase db push`.

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------
create table if not exists public.chat_conversations (
  id            uuid primary key default gen_random_uuid(),
  track         text not null check (track in ('lesson', 'via_group', 'via_volunteer')),
  context_key   text not null,                 -- lesson: '<parent_id>:<tutor_id>'; VIA: the group or application id
  org_id        uuid,                          -- the community centre, for VIA chats
  title         text not null default '',
  status        text not null default 'open' check (status in ('open', 'frozen')),
  frozen_reason text,
  closes_at     timestamptz,                   -- read-only after this; null = no end yet
  created_at    timestamptz not null default now(),
  unique (track, context_key)
);

create table if not exists public.chat_members (
  conversation_id uuid not null references public.chat_conversations (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  role            text not null check (role in ('parent', 'tutor', 'staff', 'volunteer')),
  display_name    text not null default '',
  is_minor        boolean not null default false,
  last_read_at    timestamptz not null default 'epoch',
  left_at         timestamptz,                 -- removed from the chat: can still read what was said while a member
  joined_at       timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index if not exists chat_members_user on public.chat_members (user_id);

create table if not exists public.chat_messages (
  id              bigint generated always as identity primary key,
  conversation_id uuid not null references public.chat_conversations (id) on delete cascade,
  sender_id       uuid references auth.users (id) on delete set null,
  body            text not null check (char_length(body) between 1 and 2000),
  created_at      timestamptz not null default now(),
  hidden_at       timestamptz,                 -- hidden by the team; members stop seeing it, the team still can
  hidden_reason   text
);
create index if not exists chat_messages_conv on public.chat_messages (conversation_id, created_at);

-- Attempts the contact filter stopped. Team-only.
create table if not exists public.chat_blocked (
  id              bigint generated always as identity primary key,
  conversation_id uuid not null references public.chat_conversations (id) on delete cascade,
  sender_id       uuid references auth.users (id) on delete set null,
  body            text not null,
  reason          text not null,
  created_at      timestamptz not null default now()
);
create index if not exists chat_blocked_sender on public.chat_blocked (sender_id, created_at);

create table if not exists public.chat_reports (
  id              bigint generated always as identity primary key,
  conversation_id uuid not null references public.chat_conversations (id) on delete cascade,
  message_id      bigint references public.chat_messages (id) on delete set null,
  reporter_id     uuid references auth.users (id) on delete set null,   -- null = opened automatically
  reason          text not null check (reason in ('contact', 'unsafe', 'rude', 'spam', 'other', 'auto_contact')),
  details         text check (char_length(details) <= 1000),
  status          text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  outcome         text,
  reviewed_by     uuid references auth.users (id) on delete set null,
  reviewed_at     timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists chat_reports_status on public.chat_reports (status, created_at);

-- Every time a guardian opens the read-only view.
create table if not exists public.chat_guardian_views (
  id         bigint generated always as identity primary key,
  tutor_id   uuid not null,
  viewed_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------------------------
-- Row level security: members read their own chats, the team reads everything, nobody writes
-- directly. All writes go through the functions below.
-- ---------------------------------------------------------------------------------------------
alter table public.chat_conversations  enable row level security;
alter table public.chat_members        enable row level security;
alter table public.chat_messages       enable row level security;
alter table public.chat_blocked        enable row level security;
alter table public.chat_reports        enable row level security;
alter table public.chat_guardian_views enable row level security;

create or replace function public.chat_is_member(p_conv uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from chat_members m where m.conversation_id = p_conv and m.user_id = auth.uid());
$$;
revoke all on function public.chat_is_member(uuid) from public, anon;
grant execute on function public.chat_is_member(uuid) to authenticated;

drop policy if exists chat_conv_read on public.chat_conversations;
create policy chat_conv_read on public.chat_conversations for select to authenticated
  using (public.chat_is_member(id) or public.is_admin());

drop policy if exists chat_members_read on public.chat_members;
create policy chat_members_read on public.chat_members for select to authenticated
  using (public.chat_is_member(conversation_id) or public.is_admin());

-- a member who has left keeps what was said up to the moment they left
drop policy if exists chat_messages_read on public.chat_messages;
create policy chat_messages_read on public.chat_messages for select to authenticated
  using (
    public.is_admin()
    or (hidden_at is null and exists (
      select 1 from public.chat_members m
      where m.conversation_id = chat_messages.conversation_id and m.user_id = auth.uid()
        and (m.left_at is null or chat_messages.created_at <= m.left_at)))
  );

drop policy if exists chat_blocked_admin on public.chat_blocked;
create policy chat_blocked_admin on public.chat_blocked for select to authenticated using (public.is_admin());

-- reporters see their own reports (so the page can say "you reported this"); the team sees all
drop policy if exists chat_reports_read on public.chat_reports;
create policy chat_reports_read on public.chat_reports for select to authenticated
  using (reporter_id = auth.uid() or public.is_admin());

drop policy if exists chat_guardian_views_admin on public.chat_guardian_views;
create policy chat_guardian_views_admin on public.chat_guardian_views for select to authenticated using (public.is_admin());

revoke insert, update, delete on public.chat_conversations, public.chat_members, public.chat_messages,
  public.chat_blocked, public.chat_reports, public.chat_guardian_views from anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- The contact filter. src/chat/contact-filter.js mirrors it so the page can warn first;
-- this one decides. Returns null when the text is fine, or what it found.
-- ---------------------------------------------------------------------------------------------
create or replace function public.chat_contact_reason(p_body text)
returns text language plpgsql immutable set search_path = public as $$
declare
  t   text := lower(normalize(coalesce(p_body, ''), NFKC));
  run text;
  d   text;
begin
  t := regexp_replace(t, '[​-‏⁠﻿]', '', 'g');
  -- spelled-out digits count as digits
  t := regexp_replace(t, '\mzero\M|\moh\M', '0', 'g');
  t := regexp_replace(t, '\mone\M', '1', 'g');    t := regexp_replace(t, '\mtwo\M', '2', 'g');
  t := regexp_replace(t, '\mthree\M', '3', 'g');  t := regexp_replace(t, '\mfour\M', '4', 'g');
  t := regexp_replace(t, '\mfive\M', '5', 'g');   t := regexp_replace(t, '\msix\M', '6', 'g');
  t := regexp_replace(t, '\mseven\M', '7', 'g');  t := regexp_replace(t, '\meight\M', '8', 'g');
  t := regexp_replace(t, '\mnine\M', '9', 'g');

  -- 8+ digits once separators are removed (Singapore numbers are 8 digits); a written date passes
  for run in select (regexp_matches(t, '\+?\d[\d\s().\-/]{6,}\d', 'g'))[1] loop
    d := regexp_replace(run, '\D', '', 'g');
    if length(d) >= 8 and d !~ '^(19|20)\d{6}$' then return 'phone'; end if;
  end loop;

  if t ~ '(https?://|www\.)\S+|\m[a-z0-9-]+\.(com|sg|net|org|io|me|ly|gg|app|link|co)\M' then return 'link'; end if;
  if t ~ '[a-z0-9._%+-]+\s*(@|\(at\)|\[at\]|\mat\M)\s*[a-z0-9-]+\s*(\.|\(dot\)|\[dot\]|\mdot\M)\s*[a-z]{2,}' then return 'email'; end if;
  if t ~ '\m(whats\s*app|whatsapp|watsapp|wassap|wsap|telegram|tele\s*gram|tele|insta|instagram|snap\s*chat|discord|tik\s*tok|wechat|line\s*id|signal\s*app|facebook|messenger|wa\.me|t\.me|ig|tg)\M' then return 'app'; end if;
  if t ~ '(^|\s)@[a-z0-9_.]{3,}' then return 'handle'; end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- What a signed-in user can do
-- ---------------------------------------------------------------------------------------------

-- The chats list: one row per chat with the other people's names, unread count and last message.
create or replace function public.chat_my_conversations()
returns table (id uuid, track text, title text, people text, my_role text, is_open boolean, frozen boolean,
               closes_at timestamptz, unread integer, last_body text, last_at timestamptz, has_minor boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.track,
         c.title,
         (select string_agg(o.display_name, ', ' order by o.role, o.display_name)
            from chat_members o where o.conversation_id = c.id and o.user_id <> auth.uid() and o.left_at is null),
         me.role,
         (c.status = 'open' and (c.closes_at is null or c.closes_at > now()) and me.left_at is null),
         c.status = 'frozen',
         c.closes_at,
         (select count(*)::int from chat_messages x
            where x.conversation_id = c.id and x.hidden_at is null and x.created_at > me.last_read_at
              and x.sender_id is distinct from auth.uid()),
         l.body, l.created_at,
         exists (select 1 from chat_members k where k.conversation_id = c.id and k.is_minor)
  from chat_members me
  join chat_conversations c on c.id = me.conversation_id
  left join lateral (select x.body, x.created_at from chat_messages x
                     where x.conversation_id = c.id and x.hidden_at is null
                       and (me.left_at is null or x.created_at <= me.left_at)
                     order by x.created_at desc limit 1) l on true
  where me.user_id = auth.uid()
  order by coalesce(l.created_at, c.created_at) desc;
$$;

-- Send a message. Returns {ok:true,id} or {ok:false,reason}; never raises for a blocked message,
-- so the blocked attempt is saved.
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

create or replace function public.chat_mark_read(p_conv uuid)
returns void language sql security definer set search_path = public as $$
  update chat_members set last_read_at = now() where conversation_id = p_conv and user_id = auth.uid();
$$;

-- Report one message, or a whole chat when p_message is null.
create or replace function public.chat_report(p_conv uuid, p_message bigint, p_reason text, p_details text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  if not chat_is_member(p_conv) then raise exception 'You can only report chats you are in.'; end if;
  if p_message is not null and not exists (select 1 from chat_messages where id = p_message and conversation_id = p_conv) then
    raise exception 'That message is not in this chat.';
  end if;
  if p_reason not in ('contact', 'unsafe', 'rude', 'spam', 'other') then raise exception 'Choose a reason.'; end if;
  if (select count(*) from chat_reports where reporter_id = auth.uid() and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'You have sent a lot of reports. Our team will read them; try again in an hour.';
  end if;
  insert into chat_reports (conversation_id, message_id, reporter_id, reason, details)
  values (p_conv, p_message, auth.uid(), p_reason, nullif(left(btrim(coalesce(p_details, '')), 1000), ''))
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Lesson chats follow bookings. One chat per parent and tutor pair, opened on the first booking,
-- read-only 14 days after their last lesson, reopened by a new booking.
-- ---------------------------------------------------------------------------------------------
create or replace function public.chat_sync_lesson(p_parent uuid, p_tutor uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_key   text := p_parent || ':' || p_tutor;
  v_conv  uuid;
  v_last  timestamptz;
  v_any   boolean;
  v_tutor tutor_profiles;
  v_pname text;
begin
  select max(b.starts_at + make_interval(mins => coalesce(b.minutes, 60))), count(*) > 0
    into v_last, v_any
    from bookings b
   where b.parent_id = p_parent and b.tutor_id = p_tutor
     and coalesce(to_jsonb(b) ->> 'status', 'booked') not in ('cancelled', 'canceled');

  select id into v_conv from chat_conversations where track = 'lesson' and context_key = v_key;
  if v_conv is null and not v_any then return; end if;        -- never booked: no chat

  select * into v_tutor from tutor_profiles where id = p_tutor;
  select coalesce(nullif(b.parent_name, ''), 'Parent') into v_pname
    from bookings b where b.parent_id = p_parent order by b.starts_at desc limit 1;

  if v_conv is null then
    insert into chat_conversations (track, context_key, title)
    values ('lesson', v_key, 'Lessons with ' || coalesce(v_tutor.display_name, 'your tutor'))
    returning id into v_conv;
  end if;

  update chat_conversations
     set closes_at = case when v_any then v_last + interval '14 days' else now() end
   where id = v_conv;

  insert into chat_members (conversation_id, user_id, role, display_name, is_minor)
  values (v_conv, p_parent, 'parent', coalesce(v_pname, 'Parent'), false),
         (v_conv, p_tutor, 'tutor', coalesce(v_tutor.display_name, 'Tutor'), coalesce((to_jsonb(v_tutor) ->> 'under_18')::boolean, false))
  on conflict (conversation_id, user_id) do update   -- keep the names when the last booking goes
     set display_name = case when v_any then excluded.display_name else chat_members.display_name end,
         is_minor = excluded.is_minor;
end;
$$;
revoke all on function public.chat_sync_lesson(uuid, uuid) from public, anon, authenticated;

create or replace function public.chat_on_booking()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- a chat problem must never stop a booking, so failures only warn
  begin
    if tg_op in ('INSERT', 'UPDATE') then perform chat_sync_lesson(new.parent_id, new.tutor_id); end if;
    if tg_op = 'DELETE' or (tg_op = 'UPDATE' and (old.parent_id is distinct from new.parent_id or old.tutor_id is distinct from new.tutor_id)) then
      perform chat_sync_lesson(old.parent_id, old.tutor_id);
    end if;
  exception when others then
    raise warning 'chat_on_booking: %', sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function public.chat_on_booking() from public, anon, authenticated;

drop trigger if exists chat_on_booking on public.bookings;
create trigger chat_on_booking after insert or update or delete on public.bookings
  for each row execute function public.chat_on_booking();

-- chats for bookings made before this migration
do $$
declare r record;
begin
  for r in select distinct parent_id, tutor_id from public.bookings where parent_id is not null and tutor_id is not null loop
    perform public.chat_sync_lesson(r.parent_id, r.tutor_id);
  end loop;
end $$;

-- ---------------------------------------------------------------------------------------------
-- VIA chats. The community centre work calls these from its own security-definer functions
-- (accepting a group or a solo volunteer, ending a role). They are not callable from the browser.
--   p_track      'via_group' or 'via_volunteer'
--   p_context    the group id or application id, as text
--   p_staff      every staff member of the centre (all of them, so no adult is alone with a student)
--   p_volunteers the accepted volunteers who have joined
-- Calling it again updates the members: anyone no longer listed is marked as left.
-- ---------------------------------------------------------------------------------------------
create or replace function public.chat_open_via(p_track text, p_context text, p_org uuid, p_title text,
                                                p_staff jsonb, p_volunteers jsonb, p_closes_at timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
-- p_staff / p_volunteers: [{"user_id": "...", "name": "...", "minor": true}, ...]
declare v_conv uuid;
begin
  if p_track not in ('via_group', 'via_volunteer') then raise exception 'Unknown VIA chat type %', p_track; end if;
  if jsonb_array_length(coalesce(p_staff, '[]')) = 0 then raise exception 'A VIA chat needs at least one centre staff member.'; end if;

  insert into chat_conversations (track, context_key, org_id, title, closes_at)
  values (p_track, p_context, p_org, p_title, p_closes_at)
  on conflict (track, context_key) do update set title = excluded.title, org_id = excluded.org_id, closes_at = excluded.closes_at
  returning id into v_conv;

  insert into chat_members (conversation_id, user_id, role, display_name, is_minor)
  select v_conv, (e ->> 'user_id')::uuid, r.role, coalesce(e ->> 'name', ''), coalesce((e ->> 'minor')::boolean, r.role = 'volunteer')
    from (select e, 'staff'::text as role from jsonb_array_elements(p_staff) e
          union all select e, 'volunteer' from jsonb_array_elements(coalesce(p_volunteers, '[]')) e) r(e, role)
  on conflict (conversation_id, user_id) do update
     set role = excluded.role, display_name = excluded.display_name, is_minor = excluded.is_minor, left_at = null;

  update chat_members m set left_at = now()
   where m.conversation_id = v_conv and m.left_at is null
     and m.user_id not in (select (e ->> 'user_id')::uuid from jsonb_array_elements(p_staff) e
                           union select (e ->> 'user_id')::uuid from jsonb_array_elements(coalesce(p_volunteers, '[]')) e);
  return v_conv;
end;
$$;
revoke all on function public.chat_open_via(text, text, uuid, text, jsonb, jsonb, timestamptz) from public, anon, authenticated;

-- When a role ends, its chats stay readable for 30 days, then turn read-only.
create or replace function public.chat_close_via(p_track text, p_context text, p_ended_at timestamptz default now())
returns void language sql security definer set search_path = public as $$
  update chat_conversations set closes_at = p_ended_at + interval '30 days' where track = p_track and context_key = p_context;
$$;
revoke all on function public.chat_close_via(text, text, timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Guardians of under-18 tutors: read-only, through the consent link they already have.
-- Only the newest agreed request for a tutor works, so asking a guardian again retires old links.
-- ---------------------------------------------------------------------------------------------
create or replace function public.guardian_chat_view(p_token uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_tutor uuid;
  v_name  text;
begin
  select g.tutor_id into v_tutor from guardian_requests g
   where g.token = p_token and g.agreed_at is not null
     and g.created_at = (select max(created_at) from guardian_requests where tutor_id = g.tutor_id);
  if v_tutor is null then return null; end if;

  insert into chat_guardian_views (tutor_id) values (v_tutor);
  select split_part(coalesce(display_name, ''), ' ', 1) into v_name from tutor_profiles where id = v_tutor;

  return jsonb_build_object('tutor', v_name, 'chats', coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', c.id, 'track', c.track, 'title', c.title, 'closes_at', c.closes_at, 'frozen', c.status = 'frozen',
             'people', (select jsonb_agg(jsonb_build_object('name', m.display_name, 'role', m.role)) from chat_members m where m.conversation_id = c.id),
             'messages', coalesce((select jsonb_agg(jsonb_build_object('from', coalesce(s.display_name, 'Someone'), 'role', s.role, 'body', x.body, 'at', x.created_at) order by x.created_at)
                            from chat_messages x left join chat_members s on s.conversation_id = x.conversation_id and s.user_id = x.sender_id
                           where x.conversation_id = c.id and x.hidden_at is null), '[]'::jsonb))
           order by c.created_at desc)
      from chat_conversations c
     where exists (select 1 from chat_members me where me.conversation_id = c.id and me.user_id = v_tutor)), '[]'::jsonb));
end;
$$;
revoke all on function public.guardian_chat_view(uuid) from public;
grant execute on function public.guardian_chat_view(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- The team (is_admin)
-- ---------------------------------------------------------------------------------------------
create or replace function public.admin_chat_reports(p_status text default 'open')
returns table (id bigint, conversation_id uuid, message_id bigint, reason text, details text, status text, outcome text,
               created_at timestamptz, reviewed_at timestamptz, reporter text, message_body text, message_from text,
               track text, title text, people text, has_minor boolean, blocked_count integer, frozen boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Only the Student Tutor team can see reports.'; end if;
  return query
  select r.id, r.conversation_id, r.message_id, r.reason, r.details, r.status, r.outcome, r.created_at, r.reviewed_at,
         coalesce((select m.display_name from chat_members m where m.conversation_id = r.conversation_id and m.user_id = r.reporter_id),
                  case when r.reporter_id is null then 'Automatic' else 'A member' end),
         x.body,
         (select m.display_name from chat_members m where m.conversation_id = r.conversation_id and m.user_id = x.sender_id),
         c.track, c.title,
         (select string_agg(m.display_name || ' (' || m.role || case when m.is_minor then ', under 18' else '' end || ')', ', ')
            from chat_members m where m.conversation_id = c.id),
         exists (select 1 from chat_members m where m.conversation_id = c.id and m.is_minor),
         (select count(*)::int from chat_blocked b where b.conversation_id = c.id),
         c.status = 'frozen'
    from chat_reports r
    join chat_conversations c on c.id = r.conversation_id
    left join chat_messages x on x.id = r.message_id
   where p_status = 'all' or r.status = p_status
   order by r.created_at desc;
end;
$$;

-- The whole chat for review: every message (hidden ones too) and every blocked attempt, in order.
create or replace function public.admin_chat_thread(p_conv uuid)
returns table (kind text, id bigint, sender text, role text, body text, note text, at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Only the Student Tutor team can read chats.'; end if;
  return query
  select * from (
    select 'message'::text, x.id, m.display_name, m.role, x.body,
           case when x.hidden_at is not null then 'Hidden: ' || coalesce(x.hidden_reason, '') end, x.created_at
      from chat_messages x left join chat_members m on m.conversation_id = x.conversation_id and m.user_id = x.sender_id
     where x.conversation_id = p_conv
    union all
    select 'blocked', b.id, m.display_name, m.role, b.body, 'Stopped by the filter: ' || b.reason, b.created_at
      from chat_blocked b left join chat_members m on m.conversation_id = b.conversation_id and m.user_id = b.sender_id
     where b.conversation_id = p_conv
  ) t order by 7;
end;
$$;

create or replace function public.admin_chat_review(p_report bigint, p_status text, p_outcome text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Only the Student Tutor team can review reports.'; end if;
  if p_status not in ('actioned', 'dismissed', 'open') then raise exception 'Unknown status %', p_status; end if;
  update chat_reports set status = p_status, outcome = nullif(btrim(coalesce(p_outcome, '')), ''),
         reviewed_by = case when p_status = 'open' then null else auth.uid() end,
         reviewed_at = case when p_status = 'open' then null else now() end
   where id = p_report;
end;
$$;

create or replace function public.admin_chat_freeze(p_conv uuid, p_frozen boolean, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Only the Student Tutor team can freeze chats.'; end if;
  update chat_conversations set status = case when p_frozen then 'frozen' else 'open' end,
         frozen_reason = case when p_frozen then nullif(btrim(coalesce(p_reason, '')), '') end
   where id = p_conv;
end;
$$;

create or replace function public.admin_chat_hide(p_message bigint, p_hidden boolean, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Only the Student Tutor team can hide messages.'; end if;
  update chat_messages set hidden_at = case when p_hidden then now() end,
         hidden_reason = case when p_hidden then nullif(btrim(coalesce(p_reason, '')), '') end
   where id = p_message;
end;
$$;

revoke all on function public.chat_my_conversations(), public.chat_send(uuid, text), public.chat_mark_read(uuid),
  public.chat_report(uuid, bigint, text, text), public.admin_chat_reports(text), public.admin_chat_thread(uuid),
  public.admin_chat_review(bigint, text, text), public.admin_chat_freeze(uuid, boolean, text),
  public.admin_chat_hide(bigint, boolean, text) from public, anon;
grant execute on function public.chat_my_conversations(), public.chat_send(uuid, text), public.chat_mark_read(uuid),
  public.chat_report(uuid, bigint, text, text), public.admin_chat_reports(text), public.admin_chat_thread(uuid),
  public.admin_chat_review(bigint, text, text), public.admin_chat_freeze(uuid, boolean, text),
  public.admin_chat_hide(bigint, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Retention (PDPA: keep only as long as needed). Chats go 12 months after they close, unless a
-- report on them is still open; reviewed reports go 24 months after review.
-- ---------------------------------------------------------------------------------------------
create or replace function public.chat_purge()
returns void language sql security definer set search_path = public as $$
  delete from chat_reports where status <> 'open' and reviewed_at < now() - interval '24 months';
  delete from chat_conversations c
   where c.closes_at < now() - interval '12 months'
     and not exists (select 1 from chat_reports r where r.conversation_id = c.id and (r.status = 'open' or r.reviewed_at > now() - interval '24 months'));
  delete from chat_guardian_views where viewed_at < now() - interval '12 months';
$$;
revoke all on function public.chat_purge() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('chat-purge', '30 3 * * *', 'select public.chat_purge()');
  else
    raise notice 'pg_cron is off: enable it (Database > Extensions) and run  select cron.schedule(''chat-purge'', ''30 3 * * *'', ''select public.chat_purge()'');';
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------
-- Live updates. Realtime postgres_changes applies the select policy above to every subscriber,
-- so people only receive messages from chats they are in.
-- ---------------------------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'chat_messages') then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
end $$;

-- VIA chats for applications a centre accepted before this migration ran (the VIA groups
-- migration calls chat_open_via only once it exists). Skipped when the VIA tables aren't there yet.
do $$
begin
  if to_regprocedure('public.via_sync_chat(uuid)') is not null and to_regclass('public.via_applications') is not null then
    execute 'select public.via_sync_chat(id) from public.via_applications where status = ''accepted''';
  end if;
end $$;
