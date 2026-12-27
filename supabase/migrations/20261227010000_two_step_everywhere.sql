-- Two-step log in, enforced by the database for everyone who has it on (2026-12-27). Applied to the live project on 2026-12-27.
-- Before this, only my_org_home() and post_via_role() asked for the code. Someone with just the password
-- could still call the other functions directly. No table, row or column is changed. Safe to run twice.
-- People without two-step log in notice no difference.
--
-- If you later replace one of these functions, use me_2fa() in it instead of auth.uid(), or run this again.

-- The signed-in user, or null until they have entered their code.
create or replace function public.me_2fa()
returns uuid language sql stable security definer set search_path = public as $$
  select case when public.mfa_ok() then auth.uid() end;
$$;
revoke all on function public.me_2fa() from public, anon;
grant execute on function public.me_2fa() to authenticated;

-- Functions: swap auth.uid() for me_2fa(). Log-in, backup-code and admin functions keep their own checks.
do $$
declare f record;
begin
  for f in select p.oid, pg_get_functiondef(p.oid) as def from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.prokind = 'f'
              and has_function_privilege('authenticated', p.oid, 'execute')
              and p.proname !~ '^(mfa_|admin|is_admin|me_2fa|my_role)' and p.prosrc like '%auth.uid()%'
  loop
    execute replace(f.def, 'auth.uid()', 'public.me_2fa()');
  end loop;
end $$;

-- Tables: reading directly needs the code too.
do $$
declare t text;
begin
  foreach t in array array['volunteer_profiles', 'via_applications', 'via_groups', 'via_group_members', 'via_hours', 'via_roles',
    'via_sessions', 'organisations', 'org_members', 'chat_conversations', 'chat_members', 'chat_messages', 'chat_reports']
  loop
    execute format('drop policy if exists "two-step log in done" on public.%I', t);
    execute format('create policy "two-step log in done" on public.%I as restrictive for select to authenticated using (public.mfa_ok())', t);
  end loop;
end $$;
