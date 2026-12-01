-- =====================================================================
-- Tutor profile page: photos.
--
-- NOT RUN YET. Run it once in the Supabase SQL editor. Safe to run twice.
-- Needs the tutor tables (20261126013854 and 20261126035740) first.
--
--  * A tutor can add up to 4 photos to their profile (profile.html).
--  * Photos live in a public bucket, in a folder named after the tutor. Only the tutor can add or delete there.
--  * The photo list can only hold pictures from the tutor's own folder (no hotlinking other sites).
--  * Photos are off by default. Parents see them only if the tutor switches "show my photos" on,
--    and never for a tutor under 18: for them the function below always returns no photos.
-- =====================================================================

alter table public.tutor_profiles add column if not exists photos text[] not null default '{}';
alter table public.tutor_profiles add column if not exists photo_public boolean not null default false;

-- keep only this tutor's own pictures, at most 4
create or replace function public.tutor_photo_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.photos := coalesce((
    select array_agg(u) from (
      select u from unnest(new.photos) with ordinality as t(u, n)
       where u like '%/storage/v1/object/public/profile-photos/' || new.id::text || '/%' and length(u) <= 400
       order by n limit 4) k), '{}');
  return new;
end $$;
revoke execute on function public.tutor_photo_guard() from public, anon, authenticated;
drop trigger if exists tutor_photo_guard on public.tutor_profiles;
create trigger tutor_photo_guard before insert or update on public.tutor_profiles
  for each row execute function public.tutor_photo_guard();

-- ---------------------------------------------------------------------
-- Storage
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "profile photos: upload to own folder" on storage.objects;
create policy "profile photos: upload to own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "profile photos: delete own folder" on storage.objects;
create policy "profile photos: delete own folder" on storage.objects for delete to authenticated
  using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------
-- What parents can see: photos only when the tutor chose to show them, and never for under-18s
-- ---------------------------------------------------------------------
create or replace function public.public_tutors()
returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
    'id', t.id, 'display_name', t.display_name, 'school', t.school, 'about', t.about,
    'subjects', t.subjects, 'stages', t.stages, 'rate', t.rate, 'status', t.status,
    'photos', case when t.photo_public and not t.under_18 then to_json(t.photos) else '[]'::json end,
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
