-- Back to method 1: each tutor pastes one reusable Google Meet or Zoom link; parents see it once they book.
alter table public.bookings drop column if exists room_name;
alter table public.bookings add column if not exists meeting_link text not null default '';

create table if not exists public.tutor_private (
  id uuid primary key references auth.users (id) on delete cascade,
  meeting_link text not null default '' check (meeting_link = '' or meeting_link ~ '^https://')
);
alter table public.tutor_private enable row level security;
drop policy if exists "tutor reads own link" on public.tutor_private;
drop policy if exists "tutor inserts own link" on public.tutor_private;
drop policy if exists "tutor updates own link" on public.tutor_private;
create policy "tutor reads own link" on public.tutor_private for select to authenticated using (id = (select auth.uid()));
create policy "tutor inserts own link" on public.tutor_private for insert to authenticated
  with check (id = (select auth.uid()) and (select public.my_role()) = 'tutor');
create policy "tutor updates own link" on public.tutor_private for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create or replace function public.book_slot(p_slot uuid, p_child text, p_subject text, p_level text, p_note text default '')
returns public.bookings
language plpgsql security definer set search_path = '' as $$
declare s public.slots; b public.bookings;
begin
  if auth.uid() is null then raise exception 'log in to book'; end if;
  if public.my_role() = 'tutor' then raise exception 'tutor accounts cannot book lessons'; end if;
  select * into s from public.slots where id = p_slot for update;
  if not found or s.booked or s.starts_at <= now() then
    raise exception 'that time has just been taken' using errcode = 'P0001';
  end if;
  update public.slots set booked = true where id = s.id;
  insert into public.bookings (slot_id, tutor_id, parent_id, parent_name, child_name, subject, level, note, meeting_link, starts_at, minutes)
  values (s.id, s.tutor_id, auth.uid(), coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', ''),
          trim(p_child), p_subject, p_level, left(coalesce(p_note, ''), 280),
          coalesce((select meeting_link from public.tutor_private where id = s.tutor_id), ''), s.starts_at, s.minutes)
  returning * into b;
  return b;
end $$;
revoke execute on function public.book_slot(uuid, text, text, text, text) from public, anon;
grant execute on function public.book_slot(uuid, text, text, text, text) to authenticated;

-- a tutor's new link reaches lessons already booked
create or replace function public.sync_meeting_link() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.bookings set meeting_link = new.meeting_link where tutor_id = new.id and starts_at > now() - interval '2 hours';
  return new;
end $$;
drop trigger if exists tutor_private_sync on public.tutor_private;
create trigger tutor_private_sync after insert or update of meeting_link on public.tutor_private
  for each row execute function public.sync_meeting_link();
revoke execute on function public.sync_meeting_link() from public, anon, authenticated;

-- remove the video-call test lesson made for the Daily trial
delete from public.slots where id in (select slot_id from public.bookings where note = 'Test lesson for the video call');
