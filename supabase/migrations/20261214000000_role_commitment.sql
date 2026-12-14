-- Long term or short term volunteering.
-- long  = same slot every week for a term or a semester
-- short = one tutoring session
-- Run after 20261213000000_chat_direct_and_groups.sql. Existing roles become long term.

alter table public.via_roles add column if not exists commitment text not null default 'long'
  check (commitment in ('long', 'short'));
alter table public.via_roles add column if not exists commitment_length text not null default ''
  check (commitment_length in ('', 'term', 'semester'));

-- A centre tags one of its own roles. Kept separate from save_via_role so older pages still work.
create or replace function public.set_via_role_commitment(p_role uuid, p_commitment text, p_length text default '')
returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid := my_org();
begin
  if v_org is null then raise exception 'Not a member of any centre'; end if;
  if p_commitment not in ('long', 'short') then raise exception 'Choose long term or short term'; end if;
  update via_roles set commitment = p_commitment,
         commitment_length = case when p_commitment = 'long' then coalesce(nullif(p_length, ''), 'term') else '' end
   where id = p_role and org_id = v_org;
  if not found then raise exception 'This role belongs to another centre'; end if;
end $$;
revoke all on function public.set_via_role_commitment(uuid, text, text) from public, anon;
grant execute on function public.set_via_role_commitment(uuid, text, text) to authenticated;

-- open roles now say whether they are long or short term (same as 20261201120000, plus two columns)
drop function if exists public.open_via_roles();
create function public.open_via_roles()
returns table (id uuid, centre text, area text, title text, what text, subjects text[], levels text[], day text,
               start_time time, end_time time, starts_on date, mode text, places int, filled int, min_age int,
               photo text, about text, centre_cover text, serves text, looking_for text,
               commitment text, commitment_length text)
language sql stable security definer set search_path = public as $$
  select r.id, o.name, coalesce(o.area, ''), r.title, r.what, r.subjects, r.levels, r.day, r.start_time, r.end_time,
         r.starts_on, r.mode, r.places,
         (select count(*)::int from via_applications a, lateral via_application_people(a.id) p where a.role_id = r.id and a.status = 'accepted'),
         r.min_age, r.image_url, o.description, o.cover_url, o.serves, o.looking_for,
         r.commitment, r.commitment_length
    from via_roles r join organisations o on o.id = r.org_id
   where r.status = 'open' and o.status = 'verified'
   order by r.starts_on, r.title;
$$;
grant execute on function public.open_via_roles() to anon, authenticated;
