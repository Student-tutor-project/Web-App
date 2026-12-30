-- The few pieces of the live database the reminders touch, plus stand-ins for Vault, pg_cron and pg_net.
do $$ declare r text; begin foreach r in array array['anon','authenticated','service_role'] loop
  if not exists (select 1 from pg_roles where rolname = r) then execute 'create role ' || r; end if; end loop; end $$;
create schema auth; create schema vault; create schema cron; create schema net;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create table vault.secrets (name text primary key, secret text);
create view vault.decrypted_secrets as select name, secret as decrypted_secret from vault.secrets;
create function vault.create_secret(s text, n text) returns void language sql as 'insert into vault.secrets values (n, s)';
create table cron.job (jobname text primary key, schedule text, command text);
create function cron.schedule(n text, s text, c text) returns void language sql as
  'insert into cron.job values (n, s, c) on conflict (jobname) do update set schedule = s, command = c';
create table net.calls (url text, headers jsonb);
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 2000)
  returns void language sql as 'insert into net.calls values (url, headers)';

create table organisations (id uuid primary key default gen_random_uuid(), name text, address text, status text default 'verified');
create table via_roles (id uuid primary key default gen_random_uuid(), org_id uuid references organisations, title text,
  start_time time, end_time time, starts_on date, dates date[] not null default '{}', mode text default 'centre',
  room text not null default '', location text not null default '', status text default 'open');
create table volunteer_profiles (id uuid primary key references auth.users, first_name text, level text, subjects text[], birth_year int default 2009);
create table via_group_members (group_id uuid, user_id uuid);
create table via_applications (id uuid primary key default gen_random_uuid(), role_id uuid references via_roles, group_id uuid, applicant_id uuid, status text);
create table via_absences (role_id uuid, user_id uuid, date date);
create function via_role_dates(r via_roles) returns date[] language sql stable as
  'select case when cardinality(r.dates) > 0 then r.dates else array[r.starts_on] end';
create function via_application_people(p_app uuid) returns table (user_id uuid, first_name text) language sql stable as $$
  select v.id, v.first_name from via_applications a join volunteer_profiles v on v.id in (
    select m.user_id from via_group_members m where a.group_id is not null and m.group_id = a.group_id
    union select a.applicant_id where a.group_id is null) where a.id = p_app $$;
