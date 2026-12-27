-- Student accounts on the website (2026-12-27). Applied to the live project on 2026-12-27.
-- Additive: one new read-only function. It also stops signed-out visitors calling the student and
-- centre actions (they already failed with "Log in first" or similar; now they can't be called at all).
-- No table, row or column is changed. Safe to run twice.

-- Role cards for the Volunteer page, with every date. Shows open roles from checked organisations that
-- still have a date to come, plus any role the signed-in student has applied to.
-- "where" is the public location typed on the post form. The private room and address stay in my_via().
create or replace function public.via_role_cards()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'org', o.name, 'title', r.title, 'what', r.what, 'subjects', r.subjects, 'levels', r.levels,
      'dates', d.dates, 'weeks', r.weeks, 'start', to_char(r.start_time, 'HH24:MI'), 'end', to_char(r.end_time, 'HH24:MI'),
      'where', r.location, 'min_age', r.min_age, 'places', r.places, 'open', r.status = 'open' and o.status = 'verified',
      'filled', (select count(*)::int from via_applications a, lateral via_application_people(a.id) p
                  where a.role_id = r.id and a.status = 'accepted')
    ) order by r.starts_on, r.title), '[]')
  from via_roles r
  join organisations o on o.id = r.org_id
  cross join lateral (select case when cardinality(r.dates) > 0 then r.dates else array[r.starts_on] end as dates) d
  where (r.status = 'open' and o.status = 'verified'
         and (cardinality(r.dates) = 0 or r.dates[cardinality(r.dates)] >= (now() at time zone 'Asia/Singapore')::date))
     or exists (select 1 from via_applications a where a.role_id = r.id and a.status in ('waiting', 'accepted')
                 and (a.applicant_id = auth.uid() or (a.group_id is not null and is_via_group_member(a.group_id))));
$$;
revoke all on function public.via_role_cards() from public;
grant execute on function public.via_role_cards() to anon, authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'apply_via_role(uuid,uuid,text)', 'withdraw_via_application(uuid)', 'save_volunteer_profile(text,text,int,text[])',
    'create_via_group(text)', 'join_via_group(text)', 'leave_via_group(uuid)', 'remove_via_group_member(uuid,uuid)',
    'new_via_group_code(uuid)', 'my_via()', 'centre_applications(uuid)', 'decide_via_application(uuid,boolean,boolean)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
