-- Show each tutor's checked grades on the tutor cards parents browse, signed in or not.
--
-- Changes one function: public_tutors() now also returns, per tutor, the results our checks
-- have verified (subject, exam, grade, and how it was checked). Unchecked results, years,
-- report cards and who checked them stay private. No table, policy or grant changes.
--
-- Needs 20261128120000_tutor_verification.sql and 20261128130000_public_tutor_browse.sql first.
-- Run once in the Supabase dashboard: SQL Editor > New query > paste > Run.
-- Undo: re-run 20261128130000_public_tutor_browse.sql.

create or replace function public.public_tutors()
returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
    'id', t.id, 'display_name', t.display_name, 'school', t.school, 'about', t.about,
    'subjects', t.subjects, 'stages', t.stages, 'rate', t.rate, 'status', t.status,
    'results', coalesce((
      select json_agg(json_build_object('subject', r.subject, 'exam', r.exam, 'grade', r.grade, 'route', r.verified_by_route) order by r.subject)
      from public.tutor_results r
      where r.tutor_id = t.id and r.verified_by_route is not null
    ), '[]'::json)
  ) order by t.display_name), '[]'::json)
  from public.tutor_profiles t
  where t.status = 'approved';
$$;

revoke all on function public.public_tutors() from public;
grant execute on function public.public_tutors() to anon, authenticated;
