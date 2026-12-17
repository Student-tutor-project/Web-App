-- Admins must use 2FA, and there can be at most 3 of them.
--
-- 1. is_admin() now also needs the session to have passed 2FA (Supabase calls this "aal2").
--    Every admin rule and admin function already goes through is_admin(), so a password
--    alone no longer unlocks anything admin, even with the page's code changed.
-- 2. admin_account_status() tells the signed-in person only about themselves: are they on the
--    admin list, and have they done 2FA this session. account.html uses it to decide whether
--    to ask for the 6-digit code and whether to show "For admins".
-- 3. The admins list is capped at 3 accounts. Rows can only be added from the SQL editor
--    (there is no insert policy), never from the website.
--
-- Run in the Supabase SQL editor, or with `supabase db push`.

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
     and coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create or replace function public.admin_account_status()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'listed', exists (select 1 from public.admins where user_id = auth.uid()),
    'aal', coalesce(auth.jwt() ->> 'aal', 'aal1')
  )
$$;
revoke execute on function public.admin_account_status() from public, anon;
grant execute on function public.admin_account_status() to authenticated;

create or replace function public.admins_cap()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.admins) >= 3 then
    raise exception 'There can be at most 3 admins. Remove one first.';
  end if;
  return new;
end $$;
drop trigger if exists admins_cap on public.admins;
create trigger admins_cap before insert on public.admins for each row execute function public.admins_cap();
