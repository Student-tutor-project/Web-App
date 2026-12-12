-- Remove parent matchmaking and paid tutoring. Student Tutor is now volunteering only.
--
-- NOT RUN. Run this by hand in the Supabase SQL editor, and only AFTER the website change that
-- removes book.html is live on Vercel (otherwise the old booking page breaks).
--
-- THIS DELETES DATA and cannot be undone: every booking, slot, tutor profile, tutor grade,
-- report-card check and guardian request. If you might want any of it back, export it first
-- (Table editor > the table > Export, or `pg_dump`). A quick look at what is about to go:
--
--   select (select count(*) from public.bookings)       as bookings,
--          (select count(*) from public.slots)          as slots,
--          (select count(*) from public.tutor_profiles) as tutor_profiles;
--
-- KEPT: organisations, org_members, via_* tables, volunteer_profiles, chat_* tables (volunteer
-- chats), admins, is_admin(). Nothing the volunteering side uses is touched.

begin;

-- 1. Daily jobs that only served paid tutoring. Ignored if pg_cron is off or the job never existed.
do $$
begin
  perform cron.unschedule('report-card-cleanup');
exception when others then
  raise notice 'report-card-cleanup job not found or pg_cron is off: %', sqlerrm;
end $$;

-- 2. Lesson chats were tied to bookings. Remove the old lesson conversations (volunteer chats are
--    a different track and stay).
do $$
begin
  delete from public.chat_conversations where track = 'lesson';
exception when undefined_table or undefined_column then
  raise notice 'chat tables not set up: skipping lesson chat clean-up';
end $$;

-- 3. Functions and triggers for booking, tutor checks, public tutor browse and guardian links.
--    Dropped by name so every overload goes, and so a name that was never created is fine.
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'book_slot', 'cancel_booking', 'notify_booking_emails', 'sync_meeting_link', 'slots_no_overlap',
      'public_tutors', 'public_open_slots', 'admin_tutor_profiles', 'my_tutor_profile', 'review_tutor',
      'tutor_profile_guard', 'tutor_photo_guard', 'guard_tutor_results', 'require_results_to_submit',
      'result_meets_bar',
      'guardian_request_info', 'confirm_guardian', 'guard_guardian_check', 'guardian_chat_view',
      'chat_on_booking', 'chat_sync_lesson'
    )
  loop
    execute format('drop function if exists %s cascade', r.sig);
  end loop;
end $$;

-- 4. Tables. cascade also removes their policies, triggers and foreign keys.
drop table if exists public.chat_guardian_views cascade;
drop table if exists public.guardian_checks cascade;
drop table if exists public.guardian_requests cascade;
drop table if exists public.report_card_checks cascade;
drop table if exists public.report_card_fingerprints cascade;
drop table if exists public.report_card_deletions cascade;
drop table if exists public.tutor_results cascade;
drop table if exists public.bookings cascade;
drop table if exists public.slots cascade;
drop table if exists public.tutor_private cascade;
drop table if exists public.tutor_profiles cascade;

commit;

-- ---------------------------------------------------------------------------------------------
-- Not done by SQL. Do these in the Supabase / Vercel dashboards after running the above:
--   * Storage: delete the buckets report-cards and profile-photos (they hold uploaded report
--     cards, which may carry NRIC numbers, and tutor photos).
--   * Edge Functions: delete booking-emails and report-cards (they are gone from the repo).
--   * Vault: delete the secrets booking_emails_url, booking_emails_secret, report_cards_url and
--     report_cards_secret. Function secrets REPORT_CARDS_SECRET, BOOKING_EMAILS_SECRET and
--     ANTHROPIC_API_KEY can go too (the last one only if nothing else uses it).
--   * Stripe: if you made a Stripe account or Vercel payment functions for paid lessons, they are unused.
-- ---------------------------------------------------------------------------------------------
