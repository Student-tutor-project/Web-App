-- Student Tutor booking: tutor profiles, open lesson times (slots) and bookings. All lessons are online.

create or replace function public.my_role() returns text
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() -> 'user_metadata' ->> 'role', '')
$$;

-- what parents see about a tutor
create table public.tutor_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(full_name) between 1 and 80),
  school text not null default '' check (char_length(school) <= 80),
  about text not null default '' check (char_length(about) <= 280),
  subjects text[] not null default '{}',
  stages text[] not null default '{}',
  rate integer not null default 25 check (rate between 10 and 200),
  updated_at timestamptz not null default now()
);

-- the tutor's own video-call link, only shown to a parent once they have booked
create table public.tutor_private (
  id uuid primary key references auth.users (id) on delete cascade,
  meeting_link text not null default '' check (meeting_link = '' or meeting_link ~ '^https://')
);

create table public.slots (
  id uuid primary key default gen_random_uuid(),
  tutor_id uuid not null references public.tutor_profiles (id) on delete cascade,
  starts_at timestamptz not null,
  minutes integer not null default 60 check (minutes in (30, 45, 60, 90)),
  booked boolean not null default false,
  created_at timestamptz not null default now(),
  unique (tutor_id, starts_at)
);
create index slots_open_idx on public.slots (starts_at) where not booked;

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null unique references public.slots (id) on delete cascade,
  tutor_id uuid not null references public.tutor_profiles (id) on delete cascade,
  parent_id uuid not null references auth.users (id) on delete cascade,
  parent_name text not null default '',
  child_name text not null check (char_length(child_name) between 1 and 60),
  subject text not null,
  level text not null,
  note text not null default '' check (char_length(note) <= 280),
  meeting_link text not null default '',
  starts_at timestamptz not null,
  minutes integer not null,
  created_at timestamptz not null default now()
);
create index bookings_parent_idx on public.bookings (parent_id);
create index bookings_tutor_idx on public.bookings (tutor_id);

-- a tutor's slots may not overlap each other
create or replace function public.slots_no_overlap() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.slots s
    where s.tutor_id = new.tutor_id and s.id <> new.id
      and tstzrange(s.starts_at, s.starts_at + make_interval(mins => s.minutes))
       && tstzrange(new.starts_at, new.starts_at + make_interval(mins => new.minutes))
  ) then
    raise exception 'overlaps another of your times' using errcode = '23P01';
  end if;
  return new;
end $$;
create trigger slots_no_overlap before insert or update of starts_at, minutes on public.slots
  for each row execute function public.slots_no_overlap();

alter table public.tutor_profiles enable row level security;
alter table public.tutor_private enable row level security;
alter table public.slots enable row level security;
alter table public.bookings enable row level security;

-- profiles: any signed-in visitor can read; a tutor writes only their own
create policy "signed-in read tutor profiles" on public.tutor_profiles for select to authenticated using (true);
create policy "tutor inserts own profile" on public.tutor_profiles for insert to authenticated
  with check (id = (select auth.uid()) and (select public.my_role()) = 'tutor');
create policy "tutor updates own profile" on public.tutor_profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "tutor reads own link" on public.tutor_private for select to authenticated using (id = (select auth.uid()));
create policy "tutor inserts own link" on public.tutor_private for insert to authenticated
  with check (id = (select auth.uid()) and (select public.my_role()) = 'tutor');
create policy "tutor updates own link" on public.tutor_private for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- slots: signed-in visitors read them; a tutor adds future times and removes unbooked ones
create policy "signed-in read slots" on public.slots for select to authenticated using (true);
create policy "tutor adds own future slots" on public.slots for insert to authenticated
  with check (tutor_id = (select auth.uid()) and starts_at > now() and not booked);
create policy "tutor removes own open slots" on public.slots for delete to authenticated
  using (tutor_id = (select auth.uid()) and not booked);

-- bookings: each side reads its own; writes go through the functions below
create policy "parent or tutor reads own bookings" on public.bookings for select to authenticated
  using (parent_id = (select auth.uid()) or tutor_id = (select auth.uid()));

-- book an open slot in one step, so two parents can never take the same time
create or replace function public.book_slot(p_slot uuid, p_child text, p_subject text, p_level text, p_note text default '')
returns public.bookings
language plpgsql security definer set search_path = '' as $$
declare s public.slots; b public.bookings;
begin
  if auth.uid() is null then raise exception 'log in to book'; end if;
  if public.my_role() = 'tutor' then raise exception 'tutor accounts cannot book lessons'; end if;
  select * into s from public.slots where id = p_slot for update;
  if not found or s.booked or s.starts_at <= now() then
    raise exception 'that time has just been taken' using errcode = 'P0001';
  end if;
  update public.slots set booked = true where id = s.id;
  insert into public.bookings (slot_id, tutor_id, parent_id, parent_name, child_name, subject, level, note, meeting_link, starts_at, minutes)
  values (s.id, s.tutor_id, auth.uid(), coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', ''),
          trim(p_child), p_subject, p_level, left(coalesce(p_note, ''), 280),
          coalesce((select meeting_link from public.tutor_private where id = s.tutor_id), ''), s.starts_at, s.minutes)
  returning * into b;
  return b;
end $$;

-- either side cancels; the time opens up again if it is still in the future
create or replace function public.cancel_booking(p_booking uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare b public.bookings;
begin
  select * into b from public.bookings where id = p_booking and (parent_id = auth.uid() or tutor_id = auth.uid());
  if not found then raise exception 'booking not found'; end if;
  delete from public.bookings where id = b.id;
  update public.slots set booked = false where id = b.slot_id and starts_at > now();
  delete from public.slots where id = b.slot_id and starts_at <= now();
end $$;

-- a tutor's new link reaches lessons already booked
create or replace function public.sync_meeting_link() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.bookings set meeting_link = new.meeting_link where tutor_id = new.id and starts_at > now();
  return new;
end $$;
create trigger tutor_private_sync after insert or update of meeting_link on public.tutor_private
  for each row execute function public.sync_meeting_link();

revoke execute on function public.book_slot(uuid, text, text, text, text) from public, anon;
revoke execute on function public.cancel_booking(uuid) from public, anon;
grant execute on function public.book_slot(uuid, text, text, text, text) to authenticated;
grant execute on function public.cancel_booking(uuid) to authenticated;
revoke execute on function public.sync_meeting_link() from public, anon, authenticated;
revoke execute on function public.slots_no_overlap() from public, anon, authenticated;
