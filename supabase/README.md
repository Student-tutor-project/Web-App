# Supabase

Migrations live in `migrations/`; the one Edge Function, `centre-emails`, emails a community
centre's staff when the team says yes or no to it (trigger in
`migrations/20261201120000_centre_flow.sql`). Project `jyznsezzathcxoutpglt`.

Paid tutoring and parent bookings were removed (see `migrations/20261206000000_remove_parent_matchmaking.sql`,
which you run by hand and which is not applied automatically).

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
