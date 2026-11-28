-- Tutor verification: a checked grade per subject, the AI check record, and report card deletion.
--
-- Additive only: new tables, functions and triggers. Existing tables (tutor_profiles, admins) and
-- functions (is_admin, review_tutor) are not changed. Run once in the SQL editor, or `supabase db push`.
-- Before scheduling the clean-up job at the bottom, store two Vault secrets (see supabase/VERIFICATION.md).

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- ---------------------------------------------------------------------------------------------
-- The grade bar. Paid tutors need an O-Level A2 or its equivalent in every subject they teach.
-- DEFAULTS (not yet confirmed by the owner): A-Level A, school report 70% or more, IP school A band,
-- PSLE AL1 to AL3, IB 6 or 7, IGCSE A* or A. The same table lives in website/src/grades.js and
-- supabase/functions/report-cards/checks.ts; change all three together.
-- ---------------------------------------------------------------------------------------------
create or replace function public.result_meets_bar(p_exam text, p_grade text)
returns boolean
language sql
immutable
as $$
  select case p_exam
    when 'o_level' then upper(p_grade) in ('A1', 'A2')
    when 'a_level' then upper(p_grade) = 'A'
    when 'school'  then p_grade ~ '^\d{1,3}$' and p_grade::int between 70 and 100
    when 'ip'      then upper(p_grade) in ('A+', 'A')
    when 'psle'    then upper(p_grade) in ('AL1', 'AL2', 'AL3')
    when 'ib'      then p_grade in ('6', '7')
    when 'igcse'   then upper(p_grade) in ('A*', 'A')
    else false
  end;
$$;

create table if not exists public.tutor_results (
  id          uuid primary key default gen_random_uuid(),
  tutor_id    uuid not null references public.tutor_profiles (id) on delete cascade,
  subject     text not null,
  exam        text not null check (exam in ('o_level', 'a_level', 'school', 'ip', 'psle', 'ib', 'igcse')),
  grade       text not null,
  year        int check (year between 2000 and 2100),
  -- how the grade was proven: opencerts = SEAB digital file checked by code, teacher = confirmed by
  -- a teacher, manual = a person on our team read the report card. null = not checked yet.
  verified_by_route text check (verified_by_route in ('opencerts', 'teacher', 'manual')),
  verified_at timestamptz,
  verified_by uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (tutor_id, subject),
  constraint tutor_results_meets_bar check (public.result_meets_bar(exam, grade))
);

-- Tutors can never mark their own grade as checked, and changing a grade clears its check.
create or replace function public.guard_tutor_results()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  trusted boolean := coalesce(auth.role(), '') = 'service_role' or public.is_admin();
begin
  new.updated_at := now();
  if trusted then return new; end if;
  if tg_op = 'INSERT'
     or new.exam is distinct from old.exam or new.grade is distinct from old.grade
     or new.subject is distinct from old.subject or new.year is distinct from old.year then
    new.verified_by_route := null; new.verified_at := null; new.verified_by := null;
  else
    new.verified_by_route := old.verified_by_route; new.verified_at := old.verified_at; new.verified_by := old.verified_by;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_tutor_results on public.tutor_results;
create trigger guard_tutor_results
  before insert or update on public.tutor_results
  for each row execute function public.guard_tutor_results();

alter table public.tutor_results enable row level security;

drop policy if exists "results: read own, admin, or approved tutors" on public.tutor_results;
create policy "results: read own, admin, or approved tutors" on public.tutor_results
  for select using (
    tutor_id = auth.uid() or public.is_admin()
    or exists (select 1 from public.tutor_profiles p where p.id = tutor_id and p.status = 'approved')
  );

-- A tutor edits results only while their profile is a draft or was turned down.
drop policy if exists "results: tutor writes own while editable" on public.tutor_results;
create policy "results: tutor writes own while editable" on public.tutor_results
  for all using (
    tutor_id = auth.uid()
    and exists (select 1 from public.tutor_profiles p where p.id = tutor_id and p.status in ('draft', 'rejected'))
  ) with check (
    tutor_id = auth.uid()
    and exists (select 1 from public.tutor_profiles p where p.id = tutor_id and p.status in ('draft', 'rejected'))
  );

drop policy if exists "results: admin writes" on public.tutor_results;
create policy "results: admin writes" on public.tutor_results
  for all using (public.is_admin()) with check (public.is_admin());

-- Sending for checking needs a result for every subject taught.
create or replace function public.require_results_to_submit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  missing text;
begin
  if new.status = 'pending' and old.status is distinct from 'pending' then
    select string_agg(s, ', ') into missing
    from unnest(new.subjects) s
    where not exists (select 1 from public.tutor_results r where r.tutor_id = new.id and r.subject = s);
    if missing is not null then
      raise exception 'Add your result for each subject you teach: %', missing using errcode = 'check_violation';
    end if;
  end if;
  -- Approval by a person on our team checks the grades that weren't proven another way.
  if new.status = 'approved' and old.status is distinct from 'approved' then
    update public.tutor_results
       set verified_by_route = 'manual', verified_at = now(), verified_by = auth.uid()
     where tutor_id = new.id and verified_by_route is null;
  end if;
  -- Taking approval away undoes those manual checks; SEAB-verified grades stay verified.
  if old.status = 'approved' and new.status is distinct from 'approved' then
    update public.tutor_results
       set verified_by_route = null, verified_at = null, verified_by = null
     where tutor_id = new.id and verified_by_route = 'manual';
  end if;
  return new;
end;
$$;

drop trigger if exists require_results_to_submit on public.tutor_profiles;
create trigger require_results_to_submit
  before update of status on public.tutor_profiles
  for each row execute function public.require_results_to_submit();

-- ---------------------------------------------------------------------------------------------
-- The AI check: one row per uploaded file, for the admin page only. Deleted with the file.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.report_card_checks (
  tutor_id   uuid not null references public.tutor_profiles (id) on delete cascade,
  file_name  text not null,
  risk       text not null check (risk in ('low', 'medium', 'high', 'unknown')),
  reasons    jsonb not null default '[]'::jsonb,   -- plain sentences for the admin
  read_out   jsonb,                                 -- what the AI read off the card
  has_nric   boolean not null default false,
  checked_at timestamptz not null default now(),
  primary key (tutor_id, file_name)
);
alter table public.report_card_checks enable row level security;
drop policy if exists "checks: admin reads" on public.report_card_checks;
create policy "checks: admin reads" on public.report_card_checks for select using (public.is_admin());

-- A fingerprint (SHA-256) of every file, so one report card can't be reused by a second account.
-- Holds no content; kept 1 year.
create table if not exists public.report_card_fingerprints (
  sha256     text primary key,
  tutor_id   uuid not null,
  first_seen timestamptz not null default now()
);
alter table public.report_card_fingerprints enable row level security;   -- server only

-- Proof that files were deleted: file name and date only.
create table if not exists public.report_card_deletions (
  id         bigint generated always as identity primary key,
  tutor_id   uuid not null,
  file_name  text not null,
  reason     text not null check (reason in ('approved', 'over_30_days', 'account_gone', 'tutor_removed')),
  deleted_at timestamptz not null default now()
);
alter table public.report_card_deletions enable row level security;
drop policy if exists "deletions: admin reads" on public.report_card_deletions;
create policy "deletions: admin reads" on public.report_card_deletions for select using (public.is_admin());

-- ---------------------------------------------------------------------------------------------
-- Daily clean-up at 03:15 UTC (11:15 Singapore): the report-cards function deletes every file of
-- an approved tutor, every file older than 30 days, and files of deleted accounts.
-- Needs Vault secrets report_cards_url and report_cards_secret.
-- ---------------------------------------------------------------------------------------------
select cron.schedule(
  'report-card-cleanup',
  '15 3 * * *',
  $job$
    select net.http_post(
      url     := (select decrypted_secret from vault.decrypted_secrets where name = 'report_cards_url'),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'report_cards_secret')),
      body    := '{"action":"cleanup"}'::jsonb,
      timeout_milliseconds := 60000
    );
  $job$
);
