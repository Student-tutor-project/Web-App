-- Safer admin access: password alone is no longer enough.
-- 1. is_admin() now needs BOTH a row in public.admins AND a session that passed a TOTP check (JWT aal2).
--    Every admin RPC, RLS policy and the report-cards Edge Function already call is_admin(), so they all inherit this.
-- 2. admin_audit: append-only log of admin actions. Nobody can write to it directly.
-- NOT yet run live. Run in the SQL editor after the earlier migrations. See supabase/ADMIN-AUTH.md.

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2'
     and exists (select 1 from public.admins where user_id = (select auth.uid()))
$$;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- UI helper only: "this account is on the team", before the second step. Grants nothing by itself.
create or replace function public.is_admin_account() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()))
$$;
revoke execute on function public.is_admin_account() from public, anon;
grant execute on function public.is_admin_account() to authenticated;

-- admins can only be added or removed from the SQL editor (service role), never from the app
revoke insert, update, delete on public.admins from anon, authenticated;

create table if not exists public.admin_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid not null,
  action text not null check (char_length(action) between 1 and 60),
  target text check (char_length(target) <= 120),
  meta jsonb not null default '{}'::jsonb
);
alter table public.admin_audit enable row level security;
revoke all on public.admin_audit from anon, authenticated;
grant select on public.admin_audit to authenticated;
create policy "admins read audit log" on public.admin_audit for select to authenticated using ((select public.is_admin()));
-- no insert/update/delete policy: rows only arrive through admin_log() and the triggers below

create or replace function public.admin_log(p_action text, p_target text default null, p_meta jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  insert into public.admin_audit (actor, action, target, meta)
  values (auth.uid(), left(p_action, 60), left(p_target, 120), coalesce(p_meta, '{}'::jsonb));
end $$;
revoke execute on function public.admin_log(text, text, jsonb) from public, anon;
grant execute on function public.admin_log(text, text, jsonb) to authenticated;

-- server-side record of every tutor decision, whatever the client does
create or replace function public.audit_tutor_review() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status and public.is_admin() then
    insert into public.admin_audit (actor, action, target, meta)
    values (auth.uid(), 'tutor_' || new.status, new.id::text, jsonb_build_object('from', old.status));
  end if;
  return new;
end $$;
revoke execute on function public.audit_tutor_review() from public, anon, authenticated;
drop trigger if exists audit_tutor_review on public.tutor_profiles;
create trigger audit_tutor_review after update on public.tutor_profiles
  for each row execute function public.audit_tutor_review();
