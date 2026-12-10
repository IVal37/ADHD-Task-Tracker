-- The daily nudge. No new table: profiles already holds the time, push_subscriptions the devices.

-- Takes everyone who is due and marks them nudged in the same statement, so two runs that overlap
-- cannot both send. Due: their local time is less than 15 minutes past nudge_at, they have not been
-- nudged for that day, they are not resting, and a device is subscribed.
-- Days turn over at day_start_hour, as in the app.
create function public.claim_nudges(p_now timestamptz default now())
returns table (user_id uuid, endpoint text, p256dh text, auth text)
language sql security definer set search_path = '' as $$
  with zones as materialized (select name from pg_catalog.pg_timezone_names),
  -- A zone Postgres doesn't know would stop the whole query, so those rows are left out first.
  wanted as materialized (
    select p.id, p.nudge_at, p.day_start_hour, p_now at time zone p.timezone as local_now
    from public.profiles p
    where p.nudge_at is not null
      and p.timezone in (select name from zones)
      and exists (select 1 from public.push_subscriptions s where s.user_id = p.id)
  ),
  timed as (
    select w.*, (w.local_now::time - w.nudge_at)
      + case when w.local_now::time < w.nudge_at then interval '24 hours' else interval '0' end as late
    from wanted w
  ),
  due as (
    -- The day belongs to the nudge time itself, not to the moment this runs.
    select t.id, (t.local_now - t.late - make_interval(hours => t.day_start_hour))::date as day
    from timed t
    where t.late < interval '15 minutes'
  ),
  claimed as (
    update public.profiles p set last_nudged_on = d.day
    from due d
    where p.id = d.id and p.last_nudged_on is distinct from d.day and p.rest_on is distinct from d.day
    returning p.id
  )
  select s.user_id, s.endpoint, s.p256dh, s.auth
  from public.push_subscriptions s join claimed c on c.id = s.user_id
$$;

revoke execute on function public.claim_nudges(timestamptz) from public, anon, authenticated;
grant  execute on function public.claim_nudges(timestamptz) to service_role;

-- What cron runs. The address and the shared secret live in Vault, because this repo is public.
-- Until both are there, it does nothing.
create function public.call_send_nudges() returns void
language plpgsql set search_path = '' as $$
begin
  perform net.http_post(
    url := u.decrypted_secret || '/functions/v1/send-nudges',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-nudge-secret', s.decrypted_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  )
  from vault.decrypted_secrets u, vault.decrypted_secrets s
  where u.name = 'project_url' and s.name = 'nudge_secret';
end $$;

revoke execute on function public.call_send_nudges() from public, anon, authenticated;

-- The test database has neither extension, so the schedule is skipped there.
do $$
begin
  if (select count(*) from pg_available_extensions where name in ('pg_cron', 'pg_net')) = 2 then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    perform cron.schedule('send-nudges', '*/5 * * * *', 'select public.call_send_nudges()');
  end if;
end $$;
