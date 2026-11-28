-- a parent keeps seeing the name of a tutor they already booked, even if that tutor is later unapproved
drop policy "read approved, own or as admin" on public.tutor_profiles;
create policy "read approved, own, booked or as admin" on public.tutor_profiles for select to authenticated
  using (status = 'approved' or id = (select auth.uid()) or (select public.is_admin())
         or exists (select 1 from public.bookings b where b.tutor_id = tutor_profiles.id and b.parent_id = (select auth.uid())));
