
-- 1. Age band: tutors must be 13 or older. under_18 follows the band.
alter table public.tutor_profiles
  add column if not exists age_band text check (age_band in ('13-17', '18+')),
  add column if not exists guardian_consent_at timestamptz,
  add column if not exists guardian_consent_name text not null default '';
update public.tutor_profiles set age_band = case when under_18 then '13-17' else '18+' end where submitted_at is not null and age_band is null;

-- 5. What parents may see: under-18 tutors show their first name only.
alter table public.tutor_profiles
  add column if not exists display_name text generated always as
    (case when under_18 then split_part(btrim(full_name), ' ', 1) else btrim(full_name) end) stored;

-- 2. Guardian consent requests: the guardian opens a private link and agrees.
create table if not exists public.guardian_requests (
  token uuid primary key default gen_random_uuid(),
  tutor_id uuid not null references public.tutor_profiles(id) on delete cascade,
  guardian_name text not null,
  guardian_contact text not null,
  created_at timestamptz not null default now(),
  agreed_at timestamptz,
  agreed_name text
);
alter table public.guardian_requests enable row level security;
create policy "tutor reads own guardian requests" on public.guardian_requests
  for select to authenticated using (tutor_id = (select auth.uid()));
create policy "admin reads guardian requests" on public.guardian_requests
  for select to authenticated using ((select public.is_admin()));

create or replace function public.tutor_profile_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if public.is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    new.status := 'draft'; new.review_note := ''; new.reviewed_at := null; new.submitted_at := null;
    new.guardian_consent := false; new.guardian_consent_at := null; new.guardian_consent_name := '';
    new.under_18 := coalesce(new.age_band = '13-17', false);
    return new;
  end if;
  -- consent can only be set by give_guardian_consent(); new guardian details need a new consent
  if coalesce(current_setting('app.guardian_consent', true), '') <> 'on' then
    if new.guardian_name is distinct from old.guardian_name or new.guardian_contact is distinct from old.guardian_contact
       or new.age_band is distinct from old.age_band then
      new.guardian_consent := false; new.guardian_consent_at := null; new.guardian_consent_name := '';
      delete from public.guardian_requests where tutor_id = new.id and agreed_at is null;
    else
      new.guardian_consent := old.guardian_consent; new.guardian_consent_at := old.guardian_consent_at;
      new.guardian_consent_name := old.guardian_consent_name;
    end if;
  end if;
  new.under_18 := coalesce(new.age_band = '13-17', old.under_18);
  if new.status is distinct from old.status then
    if not (new.status = 'pending' and old.status in ('draft', 'rejected')) then
      raise exception 'only a reviewer can change the check status';
    end if;
    if new.age_band is null then raise exception 'tell us your age before sending for checking'; end if;
    if new.age_band = '13-17' and not new.guardian_consent then
      raise exception 'your parent or guardian has to agree before you send for checking';
    end if;
    new.submitted_at := now();
  end if;
  new.review_note := old.review_note;
  new.reviewed_at := old.reviewed_at;
  return new;
end $$;

-- tutor asks for consent: saves guardian details and returns a fresh private link token
create or replace function public.request_guardian_consent(p_name text, p_contact text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare tok uuid;
begin
  if btrim(coalesce(p_name, '')) = '' or btrim(coalesce(p_contact, '')) = '' then
    raise exception 'add your parent or guardian''s name and their phone or email';
  end if;
  if not exists (select 1 from public.tutor_profiles where id = auth.uid() and age_band = '13-17') then
    raise exception 'only tutors aged 13 to 17 need a guardian''s consent';
  end if;
  update public.tutor_profiles set guardian_name = btrim(p_name), guardian_contact = btrim(p_contact) where id = auth.uid();
  delete from public.guardian_requests where tutor_id = auth.uid() and agreed_at is null;
  insert into public.guardian_requests (tutor_id, guardian_name, guardian_contact)
    values (auth.uid(), btrim(p_name), btrim(p_contact)) returning token into tok;
  return tok;
end $$;

-- what the guardian's page shows (no login needed; the token is the secret)
create or replace function public.guardian_request_info(p_token uuid)
returns table (tutor_first_name text, guardian_name text, agreed_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select split_part(btrim(t.full_name), ' ', 1), r.guardian_name, r.agreed_at
    from public.guardian_requests r join public.tutor_profiles t on t.id = r.tutor_id
   where r.token = p_token;
$$;

create or replace function public.give_guardian_consent(p_token uuid, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.guardian_requests;
begin
  select * into r from public.guardian_requests where token = p_token for update;
  if not found then raise exception 'this link has expired or was replaced'; end if;
  if r.agreed_at is not null then return; end if;
  if btrim(coalesce(p_name, '')) = '' then raise exception 'type your full name to agree'; end if;
  update public.guardian_requests set agreed_at = now(), agreed_name = left(btrim(p_name), 120) where token = p_token;
  perform set_config('app.guardian_consent', 'on', true);
  update public.tutor_profiles
     set guardian_consent = true, guardian_consent_at = now(), guardian_consent_name = left(btrim(p_name), 120)
   where id = r.tutor_id and guardian_name = r.guardian_name and guardian_contact = r.guardian_contact;
  perform set_config('app.guardian_consent', '', true);
end $$;

revoke all on function public.request_guardian_consent(text, text) from public, anon;
grant execute on function public.request_guardian_consent(text, text) to authenticated;
grant execute on function public.guardian_request_info(uuid) to anon, authenticated;
grant execute on function public.give_guardian_consent(uuid, text) to anon, authenticated;

-- 5 (cont). Parents read only the public columns; tutors and admins read full rows through functions.
revoke select on public.tutor_profiles from anon, authenticated;
grant select (id, display_name, school, about, subjects, stages, rate, status, updated_at) on public.tutor_profiles to authenticated;

create or replace function public.my_tutor_profile()
returns setof public.tutor_profiles language sql stable security definer set search_path = '' as $$
  select * from public.tutor_profiles where id = auth.uid();
$$;
create or replace function public.admin_tutor_profiles()
returns setof public.tutor_profiles language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'only reviewers can do this'; end if;
  return query select * from public.tutor_profiles order by submitted_at asc nulls last;
end $$;
revoke all on function public.my_tutor_profile() from public, anon;
revoke all on function public.admin_tutor_profiles() from public, anon;
grant execute on function public.my_tutor_profile() to authenticated;
grant execute on function public.admin_tutor_profiles() to authenticated;

-- 3. Admins delete report cards once a tutor is approved.
create policy "admin removes report cards" on storage.objects
  for delete to authenticated using (bucket_id = 'report-cards' and (select public.is_admin()));
