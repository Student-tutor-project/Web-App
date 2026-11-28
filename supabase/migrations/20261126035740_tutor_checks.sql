-- Tutor checks: a person approves each tutor's results before parents can see them.

-- who can review tutors (add a row per admin account)
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.admins enable row level security;
create policy "admins read own row" on public.admins for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- review status and guardian consent on the profile
alter table public.tutor_profiles
  add column status text not null default 'draft' check (status in ('draft', 'pending', 'approved', 'rejected')),
  add column review_note text not null default '' check (char_length(review_note) <= 500),
  add column submitted_at timestamptz,
  add column reviewed_at timestamptz,
  add column under_18 boolean not null default false,
  add column guardian_name text not null default '' check (char_length(guardian_name) <= 80),
  add column guardian_contact text not null default '' check (char_length(guardian_contact) <= 120),
  add column guardian_consent boolean not null default false;

-- tutors may only move their own profile between draft and pending; only the review function approves or rejects
create or replace function public.tutor_profile_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    new.status := 'draft'; new.review_note := ''; new.reviewed_at := null; new.submitted_at := null;
    return new;
  end if;
  if new.status is distinct from old.status then
    if not (new.status = 'pending' and old.status in ('draft', 'rejected')) then
      raise exception 'only a reviewer can change the check status';
    end if;
    new.submitted_at := now();
  end if;
  new.review_note := old.review_note;
  new.reviewed_at := old.reviewed_at;
  return new;
end $$;
create trigger tutor_profile_guard before insert or update on public.tutor_profiles
  for each row execute function public.tutor_profile_guard();
revoke execute on function public.tutor_profile_guard() from public, anon, authenticated;

-- parents only see approved tutors and their hours
drop policy "signed-in read tutor profiles" on public.tutor_profiles;
create policy "read approved, own or as admin" on public.tutor_profiles for select to authenticated
  using (status = 'approved' or id = (select auth.uid()) or (select public.is_admin()));
drop policy "signed-in read slots" on public.slots;
create policy "read slots of approved tutors, own or as admin" on public.slots for select to authenticated
  using (tutor_id = (select auth.uid()) or (select public.is_admin())
         or exists (select 1 from public.tutor_profiles t where t.id = slots.tutor_id and t.status = 'approved'));

-- book_slot: only approved tutors can be booked
create or replace function public.book_slot(p_slot uuid, p_child text, p_subject text, p_level text, p_note text default '')
returns public.bookings
language plpgsql security definer set search_path = '' as $$
declare s public.slots; b public.bookings;
begin
  if auth.uid() is null then raise exception 'log in to book'; end if;
  if public.my_role() = 'tutor' then raise exception 'tutor accounts cannot book lessons'; end if;
  select * into s from public.slots where id = p_slot for update;
  if not found or s.booked or s.starts_at <= now()
     or not exists (select 1 from public.tutor_profiles where id = s.tutor_id and status = 'approved') then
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

-- the reviewer's decision
create or replace function public.review_tutor(p_tutor uuid, p_status text, p_note text default '')
returns public.tutor_profiles
language plpgsql security definer set search_path = '' as $$
declare t public.tutor_profiles;
begin
  if not public.is_admin() then raise exception 'only reviewers can do this'; end if;
  if p_status not in ('approved', 'rejected', 'pending') then raise exception 'unknown decision'; end if;
  update public.tutor_profiles
     set status = p_status, review_note = left(coalesce(p_note, ''), 500), reviewed_at = now()
   where id = p_tutor returning * into t;
  if not found then raise exception 'tutor not found'; end if;
  return t;
end $$;
revoke execute on function public.review_tutor(uuid, text, text) from public, anon;
grant execute on function public.review_tutor(uuid, text, text) to authenticated;

-- report cards: a private bucket, one folder per tutor
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('report-cards', 'report-cards', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic']);

create policy "tutor uploads own report cards" on storage.objects for insert to authenticated
  with check (bucket_id = 'report-cards' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.my_role()) = 'tutor');
create policy "tutor or admin reads report cards" on storage.objects for select to authenticated
  using (bucket_id = 'report-cards' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin())));
create policy "tutor removes own report cards" on storage.objects for delete to authenticated
  using (bucket_id = 'report-cards' and (storage.foldername(name))[1] = (select auth.uid())::text);
