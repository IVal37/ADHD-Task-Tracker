-- supabase/migrations/20261206000000_init.sql
-- Every table needs BOTH a grant and an RLS policy. New Supabase projects no
-- longer expose public tables to the API unless you grant access explicitly.
-- Mood and energy check-ins are deliberately absent: they never leave the device.

create table public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  timezone        text not null default 'America/Los_Angeles',
  day_start_hour  smallint not null default 4 check (day_start_hour between 0 and 12),
  nudge_at        time,                       -- null = no daily nudge
  rest_on         date,                       -- rest day: no nudge on this local day
  last_nudged_on  date,                       -- written only by send-nudges
  updated_at      timestamptz not null default now()
);

-- A repeat is the rule ("every Thursday"). It is never ticked off itself.
create table public.repeats (
  id             uuid primary key,            -- generated on the client
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title          text not null check (char_length(title) between 1 and 300),
  freq           text not null check (freq in ('daily', 'weekly', 'monthly', 'interval')),
  weekdays       smallint[] not null default '{}',  -- daily: allowed days, empty = all. weekly: exactly one. 0 = Sunday
  month_day      smallint check (month_day between 1 and 31),
  interval_days  smallint check (interval_days between 2 and 365),
  starts_on      date not null,
  paused         boolean not null default false,
  effort         smallint check (effort between 1 and 3),
  minutes        smallint check (minutes between 1 and 480),
  hands_on       boolean,
  important      boolean not null default false,
  first_step     text check (char_length(first_step) <= 300),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  unique (id, user_id),
  check (weekdays <@ array[0,1,2,3,4,5,6]::smallint[]),
  check (freq <> 'weekly'   or cardinality(weekdays) = 1),
  check (freq <> 'monthly'  or month_day is not null),
  check (freq <> 'interval' or interval_days is not null)
);

-- A task is one thing on the list: a one-time item, or one occurrence of a repeat.
create table public.tasks (
  id            uuid primary key,             -- client UUID; for repeats, uuidv5(period_start, repeat_id)
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  repeat_id     uuid,
  period_start  date,
  expires_on    date,                         -- last day this occurrence stays on the list
  title         text not null check (char_length(title) between 1 and 300),
  first_step    text check (char_length(first_step) <= 300),
  status        text not null default 'open' check (status in ('open', 'done', 'lapsed', 'dropped')),
  due_on        date,
  hidden_until  date,                         -- "Not today"
  effort        smallint check (effort between 1 and 3),
  minutes       smallint check (minutes between 1 and 480),
  hands_on      boolean,
  important     boolean not null default false,
  skips         smallint not null default 0,
  done_at       timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  foreign key (repeat_id, user_id) references public.repeats (id, user_id) on delete cascade,
  unique (repeat_id, period_start),
  check ((repeat_id is null) = (period_start is null)),
  check ((repeat_id is null) = (expires_on is null))
);

create table public.push_subscriptions (
  endpoint    text primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  p256dh      text not null,
  auth        text not null,
  created_at  timestamptz not null default now()
);

-- Server-written only. The client can read its own row and nothing else.
create table public.subscriptions (
  user_id             uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id  text unique,
  plan                text not null default 'free' check (plan in ('free', 'plus')),
  status              text,
  current_period_end  timestamptz,
  last_event_at       timestamptz,            -- ignore webhook events older than this
  updated_at          timestamptz not null default now()
);

-- Monthly counters for features that cost money per use.
create table public.usage (
  user_id  uuid not null references auth.users (id) on delete cascade,
  month    date not null,
  feature  text not null check (feature in ('voice', 'steps', 'dump')),
  used     integer not null default 0,
  primary key (user_id, month, feature)
);

-- Personal tokens for Siri / Android shortcut capture. Only the hash is stored.
create table public.capture_tokens (
  token_hash  text primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now()
);

create index tasks_sync   on public.tasks   (user_id, updated_at);
create index repeats_sync on public.repeats (user_id, updated_at);
create index push_user    on public.push_subscriptions (user_id);
create index token_user   on public.capture_tokens (user_id);

-- The server clock decides updated_at, so sync never trusts a phone's clock.
create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger touch before insert or update on public.profiles      for each row execute function public.touch_updated_at();
create trigger touch before insert or update on public.repeats       for each row execute function public.touch_updated_at();
create trigger touch before insert or update on public.tasks         for each row execute function public.touch_updated_at();
create trigger touch before insert or update on public.subscriptions for each row execute function public.touch_updated_at();

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id);
  insert into public.subscriptions (user_id) values (new.id);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Atomic "take one if under the cap". Returns false when the cap is reached.
create function public.take_usage(p_user uuid, p_feature text, p_cap integer) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_cap < 1 then return false; end if;
  insert into public.usage as u (user_id, month, feature, used)
  values (p_user, date_trunc('month', now())::date, p_feature, 1)
  on conflict (user_id, month, feature)
  do update set used = u.used + 1 where u.used < p_cap;
  return found;
end $$;

revoke execute on function public.take_usage(uuid, text, integer) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
grant  execute on function public.take_usage(uuid, text, integer) to service_role;

-- Row level security
alter table public.profiles           enable row level security;
alter table public.repeats            enable row level security;
alter table public.tasks              enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.subscriptions      enable row level security;
alter table public.usage              enable row level security;
alter table public.capture_tokens     enable row level security;

create policy own_read   on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy own_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy own_rows on public.repeats for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_rows on public.tasks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_rows on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy own_read on public.subscriptions for select to authenticated using (user_id = (select auth.uid()));
create policy own_read on public.usage         for select to authenticated using (user_id = (select auth.uid()));
-- capture_tokens: no client policy. Only Edge Functions touch it.

-- Grants. "anon" gets nothing: signed-out use is local to the device.
revoke all on all tables in schema public from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (timezone, day_start_hour, nudge_at, rest_on) on public.profiles to authenticated;
grant select, insert, update on public.repeats, public.tasks to authenticated;  -- deletes are soft
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant select on public.subscriptions, public.usage to authenticated;
grant all on all tables in schema public to service_role;
