create function pg_temp.eq(what text, got anyelement, want anyelement) returns void language plpgsql as $$
begin if got is distinct from want then raise exception 'FAIL %: got %, want %', what, got, want; end if; raise notice 'ok  %', what; end $$;
create function pg_temp.person(n text) returns uuid language plpgsql as $$ declare i uuid; begin
  insert into auth.users (email) values (lower(n) || '@example.com') returning id into i;
  insert into volunteer_profiles (id, first_name) values (i, n); return i; end $$;
-- a role whose session starts this long from now, Singapore time
create function pg_temp.role(o uuid, t text, away interval, st text default 'open') returns uuid language plpgsql as $$
declare i uuid; s timestamp := (now() + away) at time zone 'Asia/Singapore'; begin
  insert into via_roles (org_id, title, start_time, end_time, starts_on, dates, location, status)
  values (o, t, s::time, '24:00', s::date, array[s::date, s::date + 7], 'Bedok CC', st) returning id into i; return i; end $$;
create function pg_temp.apply(r uuid, u uuid, st text, g uuid default null) returns void language sql as
  'insert into via_applications (role_id, applicant_id, group_id, status) values (r, u, g, st)';
create function pg_temp.due() returns text language sql as
  $$ select coalesce(string_agg(r.title || ':' || v.first_name, ' ' order by r.title, v.first_name), '') from via_reminders_due() d
     join via_roles r on r.id = d.role_id join volunteer_profiles v on v.id = d.user_id $$;

do $$
declare o uuid; bad uuid; ann uuid := pg_temp.person('Ann'); ben uuid := pg_temp.person('Ben'); cat uuid := pg_temp.person('Cat');
  soon uuid; r uuid; g uuid := gen_random_uuid(); s text; j jsonb; x jsonb;
begin
  insert into organisations (name) values ('Bedok CC') returning id into o;
  insert into organisations (name, status) values ('Paused', 'suspended') returning id into bad;
  soon := pg_temp.role(o, 'soon', interval '23 hours 58 minutes');
  perform pg_temp.apply(soon, ann, 'accepted');
  perform pg_temp.apply(soon, ben, 'waiting');
  perform pg_temp.apply(soon, cat, 'withdrawn');
  perform pg_temp.apply(pg_temp.role(o, 'early', interval '24 hours 10 minutes'), ann, 'accepted');
  perform pg_temp.apply(pg_temp.role(o, 'started', interval '-5 minutes'), ann, 'accepted');
  perform pg_temp.apply(pg_temp.role(o, 'closed', interval '20 hours', 'closed'), ann, 'accepted');
  perform pg_temp.apply(pg_temp.role(bad, 'paused', interval '20 hours'), ann, 'accepted');
  perform pg_temp.eq('only accepted, within 24 hours, open, verified', pg_temp.due(), 'soon:Ann');

  r := pg_temp.role(o, 'group', interval '20 hours');
  insert into via_group_members values (g, ben), (g, cat);
  perform pg_temp.apply(r, ben, 'accepted', g);
  perform pg_temp.eq('everyone in an accepted group', pg_temp.due(), 'group:Ben group:Cat soon:Ann');
  insert into via_absences values (r, cat, (select starts_on from via_roles where id = r));
  perform pg_temp.eq('not someone who said they can''t come', pg_temp.due(), 'group:Ben soon:Ann');

  perform run_via_reminders();
  select secret into s from vault.secrets where name = 'via_reminders_secret';
  perform pg_temp.eq('timer calls the function with the secret', (select headers ->> 'x-webhook-secret' from net.calls), s);
  begin perform claim_via_reminders('wrong'); raise exception 'FAIL wrong secret accepted';
  exception when others then if sqlerrm <> 'Not allowed' then raise; end if; end;
  begin perform claim_via_reminders(null); raise exception 'FAIL missing secret accepted';
  exception when others then if sqlerrm <> 'Not allowed' then raise; end if; end;

  j := claim_via_reminders(s);
  perform pg_temp.eq('claims both', jsonb_array_length(j), 2);
  x := jsonb_path_query_first(j, '$[*] ? (@.title == "soon")');
  perform pg_temp.eq('uses the sign-up email', x ->> 'to', 'ann@example.com');
  raise notice '    %', x;
  perform pg_temp.eq('a second call gets nothing', jsonb_array_length(claim_via_reminders(s)), 0);
  perform finish_via_reminder(s, soon, ann, (x ->> 'starts_at')::timestamptz);
  perform finish_via_reminder(s, r, ben, (jsonb_path_query_first(j, '$[*] ? (@.title == "group")') ->> 'starts_at')::timestamptz, 'Resend 429');
  update via_reminders set claimed_at = now() - interval '31 minutes';
  perform pg_temp.eq('only the failed one is retried', pg_temp.due(), 'group:Ben');
  perform pg_temp.eq('retry claims it', jsonb_array_length(claim_via_reminders(s)), 1);
  perform pg_temp.eq('retry is counted', (select tries from via_reminders where role_id = r), 2);
  update via_reminders set sent_at = now();
  delete from net.calls; perform run_via_reminders();
  perform pg_temp.eq('nothing due, nothing called', (select count(*)::int from net.calls), 0);
  update via_roles set start_time = start_time - interval '1 minute' where id = soon;
  perform pg_temp.eq('a moved session gets a new reminder', pg_temp.due(), 'soon:Ann');
  perform pg_temp.eq('students can''t call it', has_function_privilege('authenticated', 'claim_via_reminders(text)', 'execute')
    or has_function_privilege('anon', 'run_via_reminders()', 'execute') or has_table_privilege('authenticated', 'via_reminders', 'select'), false);
  perform pg_temp.eq('one timer after running twice', (select count(*)::int from cron.job), 1);
end $$;
