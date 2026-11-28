-- Let signed-out visitors look at checked tutors and their free hours before making an account.
--
-- This adds two read-only functions and changes no table, policy or grant, so nothing else a
-- signed-out visitor can reach changes. They return only what a parent already sees after logging
-- in: no contacts, no video call links, no guardian details, no bookings.
--
-- Run once in the Supabase dashboard: SQL Editor > New query > paste > Run.
-- Undo:  drop function public.public_tutors(); drop function public.public_open_slots(timestamptz);

-- Both return a JSON list, so they work whatever the exact column types are.
create or replace function public.public_tutors()
returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
    'id', t.id, 'display_name', t.display_name, 'school', t.school, 'about', t.about,
    'subjects', t.subjects, 'stages', t.stages, 'rate', t.rate, 'status', t.status
  ) order by t.display_name), '[]'::json)
  from public.tutor_profiles t
  where t.status = 'approved';
$$;

create or replace function public.public_open_slots(p_until timestamptz)
returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
    'id', s.id, 'tutor_id', s.tutor_id, 'starts_at', s.starts_at, 'minutes', s.minutes, 'booked', s.booked
  ) order by s.starts_at), '[]'::json)
  from public.slots s
  join public.tutor_profiles t on t.id = s.tutor_id and t.status = 'approved'
  where not s.booked
    and s.starts_at > now()
    and s.starts_at < least(p_until, now() + interval '35 days');   -- never past the booking window
$$;

revoke all on function public.public_tutors() from public;
revoke all on function public.public_open_slots(timestamptz) from public;
grant execute on function public.public_tutors() to anon, authenticated;
grant execute on function public.public_open_slots(timestamptz) to anon, authenticated;
