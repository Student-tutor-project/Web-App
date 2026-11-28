-- Lessons now run in private Daily rooms made by the lesson-join function, not on links tutors paste.
drop trigger if exists tutor_private_sync on public.tutor_private;
drop function if exists public.sync_meeting_link();
drop table if exists public.tutor_private;
alter table public.bookings drop column if exists meeting_link;
alter table public.bookings add column room_name text;   -- set by the lesson-join function the first time someone joins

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
  insert into public.bookings (slot_id, tutor_id, parent_id, parent_name, child_name, subject, level, note, starts_at, minutes)
  values (s.id, s.tutor_id, auth.uid(), coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', ''),
          trim(p_child), p_subject, p_level, left(coalesce(p_note, ''), 280), s.starts_at, s.minutes)
  returning * into b;
  return b;
end $$;
revoke execute on function public.book_slot(uuid, text, text, text, text) from public, anon;
grant execute on function public.book_slot(uuid, text, text, text, text) to authenticated;
