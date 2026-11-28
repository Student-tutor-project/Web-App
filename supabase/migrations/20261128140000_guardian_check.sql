-- Guardian check: a person on our team confirms with the parent or guardian themselves.
--
-- Why: the consent link is shared by the student, so a student could open it and agree in their
-- parent's name. Until the link can be sent straight to the guardian (needs the email provider),
-- no under-18 tutor can be approved until our team has phoned or messaged the guardian on the
-- contact the student gave and the guardian confirmed. Additive only; run once.

create table if not exists public.guardian_checks (
  tutor_id     uuid primary key references public.tutor_profiles (id) on delete cascade,
  contact      text not null,           -- the contact our team reached, as it was at the time
  method       text not null check (method in ('phone', 'whatsapp', 'email', 'in_person')),
  confirmed_at timestamptz not null default now(),
  confirmed_by uuid not null default auth.uid()
);
alter table public.guardian_checks enable row level security;
drop policy if exists "guardian checks: admin" on public.guardian_checks;
create policy "guardian checks: admin" on public.guardian_checks
  for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "guardian checks: tutor reads own" on public.guardian_checks;
create policy "guardian checks: tutor reads own" on public.guardian_checks
  for select using (tutor_id = auth.uid());

create or replace function public.confirm_guardian(p_tutor uuid, p_method text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_contact text;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select guardian_contact into v_contact from public.tutor_profiles where id = p_tutor;
  if v_contact is null then raise exception 'This tutor has not given a guardian contact'; end if;
  insert into public.guardian_checks (tutor_id, contact, method)
  values (p_tutor, v_contact, p_method)
  on conflict (tutor_id) do update set contact = excluded.contact, method = excluded.method,
    confirmed_at = now(), confirmed_by = auth.uid();
end;
$$;
revoke all on function public.confirm_guardian(uuid, text) from public, anon;
grant execute on function public.confirm_guardian(uuid, text) to authenticated;

create or replace function public.guard_guardian_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- a new guardian contact or age band needs a new check
  if new.guardian_contact is distinct from old.guardian_contact or new.age_band is distinct from old.age_band then
    delete from public.guardian_checks where tutor_id = new.id;
  end if;
  if new.status = 'approved' and old.status is distinct from 'approved' and new.age_band = '13-17'
     and not exists (select 1 from public.guardian_checks g where g.tutor_id = new.id and g.contact = new.guardian_contact) then
    raise exception 'Confirm with the guardian first: contact them on the number or email the tutor gave, then tick Guardian confirmed'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_guardian_check on public.tutor_profiles;
create trigger guard_guardian_check
  before update on public.tutor_profiles
  for each row execute function public.guard_guardian_check();
