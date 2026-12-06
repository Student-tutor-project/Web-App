# Admin sign-in (password + authenticator code)

**Threat model.** Old setup: any password login that had a row in `admins` could use `admin.html`. A stolen or
guessed password was enough to approve tutors, see report cards and issue centre access codes.

**Now.** Three gates, all enforced by the database, not the page:
1. A row in `public.admins` (SQL editor only; the app cannot add admins).
2. A session that passed a TOTP check. `is_admin()` returns true only when the JWT is `aal2`. Every admin RPC, RLS
   policy and the `report-cards` Edge Function already call `is_admin()`, so a password-only session is locked out
   of all of them, even if someone calls the API directly.
3. `admin.html` has its own sign-in (no shared form with `book.html`), signs out after 15 idle minutes, and is served
   with `noindex`, `no-store`, `no-referrer` and `X-Frame-Options: DENY` (`website/vercel.json`).

**Audit.** `admin_audit` is append-only (no direct writes). Sign-ins are logged by `admin_log()`; every tutor
approve/reject is logged by a trigger. Read it in the SQL editor: `select * from admin_audit order by at desc;`

## Steps to go live (in order)
1. Supabase SQL editor: run `migrations/20261206120000_admin_mfa_audit.sql` (needs the `admins` table, so run the earlier
   migrations first).
2. Dashboard > Authentication > Multi-Factor: make sure **TOTP** is enabled (enroll + verify).
3. Dashboard > Authentication > Rate Limits: keep the MFA verification limit low (default is fine; do not raise it).
   Also turn on leaked-password protection and a minimum password length of 12.
4. Make your account an admin (replace the email):
   `insert into public.admins (user_id) select id from auth.users where email = 'you@example.com';`
5. Deploy. Open `/admin.html`, sign in, scan the QR code once, enter the code. Do this right after step 4: until an
   account has a verified authenticator, anyone holding its password could enrol their own.
6. Keep a backup: add the same key to a second authenticator app or save the setup key somewhere safe.

## Lost your authenticator?
SQL editor: `delete from auth.mfa_factors where user_id = (select id from auth.users where email = 'you@example.com');`
then sign in again and re-enrol. (Anyone with SQL editor access can do this, so guard the Supabase account with its own MFA.)

## Known limits
- Supabase Auth logs failed password attempts, but they are not copied into `admin_audit`.
- Vercel only applies `vercel.json` if the project's Root Directory is `website`.
- Obscurity is not security: the page is unlisted and noindexed, but the URL is guessable. The gates above are what protect it.
