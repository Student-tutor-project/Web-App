# Supabase

Migrations live in `migrations/`; the Edge Function `centre-emails` emails a community
centre's staff when the team says yes or no to it (trigger in
`migrations/20261201120000_centre_flow.sql`). Project `jyznsezzathcxoutpglt`.

Paid tutoring and parent bookings were removed (see `migrations/20261206000000_remove_parent_matchmaking.sql`,
which you run by hand and which is not applied automatically).

## Reminder emails (24 hours before a VIA session)

`migrations/20261231000000_via_reminders.sql` runs a check every 5 minutes. When an accepted student's
session is 24 hours away (or less, if they were accepted late), it calls the `via-reminders` Edge Function,
which emails the address on their account. It skips students who dropped the role or said they can't make
that session, closed roles and suspended organisations. `via_reminders` records each one, so nobody gets
the same reminder twice; a failed email is tried again every 30 minutes until the session starts.

Setup (once): do steps 1 and 2 below (`CENTRE_EMAILS_SECRET` is not needed for reminders), run
`supabase functions deploy via-reminders`, then apply the migration. It makes its own shared secret.
Without `RESEND_API_KEY` and `EMAIL_FROM` nothing is sent and nothing is marked as sent.
Resend's free plan stops at 100 emails a day.

Check on it: `select starts_at, tries, sent_at, error from via_reminders order by starts_at desc;`
Stop it: `select cron.unschedule('via-reminders');`
Test: `sh supabase/tests/via_reminders.sh` (needs a local Postgres and Node 22+).

## Setup for centre emails (once)

1. **Resend:** sign up, add and verify your domain, create an API key. Until a domain is verified,
   Resend only delivers to your own address.
2. **Function secrets** (Dashboard > Edge Functions > Secrets):
   - `RESEND_API_KEY`, `EMAIL_FROM` (for example `Student Tutor <hello@yourdomain.sg>`), optional `EMAIL_REPLY_TO`
   - `SITE_URL` = the live site
   - `CENTRE_EMAILS_SECRET` = a long random string
3. **Deploy:** `supabase functions deploy centre-emails`.
4. **Vault secrets** (SQL editor): `centre_emails_url` (the function URL) and `centre_emails_secret`
   (the same random string).

Optional: the same Resend account can be Supabase Auth's SMTP sender (Authentication > Emails > SMTP:
host `smtp.resend.com`, port 465, user `resend`, password = the API key).
