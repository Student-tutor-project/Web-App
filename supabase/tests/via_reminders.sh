#!/bin/sh
# Tests the reminder migration on a throwaway local Postgres, then the Edge Function with a fake network.
# Usage: PGUSER=postgres sh supabase/tests/via_reminders.sh
set -e
cd "$(dirname "$0")/.."
DB=via_reminders_test
dropdb --if-exists $DB; createdb $DB
P="psql -qAt -v ON_ERROR_STOP=1 -d $DB"
$P -f tests/via_reminders_stubs.sql
# pg_cron and pg_net are Supabase extensions; the stubs stand in for them. Applied twice: must be safe to re-run.
grep -v '^create extension' migrations/20261231000000_via_reminders.sql > /tmp/via_reminders_m.sql
$P -f /tmp/via_reminders_m.sql >/dev/null; $P -f /tmp/via_reminders_m.sql >/dev/null
$P -f tests/via_reminders_cases.sql
dropdb $DB
node --test tests/via_reminders.test.mjs
