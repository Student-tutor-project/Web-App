# Tutor verification

Paid tutors give a grade for every subject they teach, and it must reach the bar: an O-Level A2 or
the same standard in another exam (`result_meets_bar` in the migration; the defaults for other exams
are listed there and in `website/src/grades.js`). Each grade is proven one of three ways:

| Route | How | Badge |
| --- | --- | --- |
| SEAB digital results | The tutor uploads the `.opencert` file from MySkillsFuture. The function checks its signature with `@govtechsg/opencerts-verify`, checks SEAB is the issuer and the name matches, and stores only the grades. The file is never stored. | Verified by SEAB |
| Teacher confirms | Not built yet: needs the email provider and domain from the booking-emails work. | Confirmed by school |
| Report card | The tutor uploads it. The function flags editing tools, re-saved PDFs, AI image labels, reuse by another account, and asks Claude to read it. A person on our team decides. | Grades checked |

The AI check never approves or rejects. Its risk level and reasons show on `admin.html` only.

## Deletion

- Approving a tutor deletes their files at once (`purge`, from the admin page).
- Every day at 03:15 UTC the `cleanup` job deletes approved tutors' files, every file older than
  30 days, and files of deleted accounts. Each deletion is logged in `report_card_deletions`.
- The AI's notes (`report_card_checks`) are deleted with the file. File fingerprints (SHA-256 only)
  are kept a year to catch the same card on two accounts.

## Setup (once)

1. **Run the migration** `migrations/20261128120000_tutor_verification.sql` in the SQL editor (it
   needs `pg_cron` and `pg_net`, both available on Supabase).
2. **Function secrets** (Dashboard > Edge Functions > Secrets):
   - `REPORT_CARDS_SECRET` = a long random string
   - `ANTHROPIC_API_KEY` = a Claude API key. Without it the AI reading is skipped and the admin page says so.
   - optional `PROVIDER_API_KEY` (Infura) for the OpenCerts check; without it a shared, rate-limited key is used.
3. **Deploy:** `supabase functions deploy report-cards`
4. **Vault secrets** for the daily job (SQL editor):
   ```sql
   select vault.create_secret('https://jyznsezzathcxoutpglt.supabase.co/functions/v1/report-cards', 'report_cards_url');
   select vault.create_secret('<same string as REPORT_CARDS_SECRET>', 'report_cards_secret');
   ```
5. **Storage:** the `report-cards` bucket stays private, as it is now.

## Tests

```bash
node --experimental-strip-types --test supabase/functions/report-cards/checks.test.ts
# or: deno test supabase/functions/report-cards/checks.test.ts
```

Not tested yet against a real SEAB `.opencert` file: SEAB's field names aren't public, so the reader
looks for any list of `{name, grade}`. Test with one real file before relying on it.

## Guardian check (under-18 tutors)

The student shares the consent link themselves, so a student could agree in their parent's name.
`migrations/20261128140000_guardian_check.sql` stops approval of any 13 to 17 tutor until someone
on our team has contacted the guardian on the contact the student gave and ticked "The guardian
confirmed they agreed" on `admin.html` (stored in `guardian_checks`). A new contact or age band
clears it. Run that migration in the SQL editor; until then the admin page works as before.
Later, once the email provider is live, send the link straight to the guardian instead.
