-- Beta counts: how many times an install did each thing on a day. No account, no titles, no answers.
-- Clients can't read or write it. Only the count Edge Function adds to it, through add_count.
-- Delete its rows when the beta ends.
create table public.beta_counts (
  install_id uuid    not null,
  day        date    not null,
  event      text    not null check (event in ('opened', 'added', 'checked_in', 'started', 'done', 'avoided')),
  n          integer not null check (n > 0),
  primary key (install_id, day, event)
);

alter table public.beta_counts enable row level security;
-- No client policy: only the server touches it (CLAUDE.md rule 7).
revoke all on public.beta_counts from anon, authenticated;
grant all on public.beta_counts to service_role;

-- Adds n to the day's count. A phone sends what it saved up offline, so a day up to 30 days
-- back is fine, and up to 2 ahead for time zones. Returns false for anything else.
create function public.add_count(p_install uuid, p_day date, p_event text, p_n integer) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_n not between 1 and 500 or p_day not between current_date - 30 and current_date + 2 then
    return false;
  end if;
  insert into public.beta_counts as c (install_id, day, event, n) values (p_install, p_day, p_event, p_n)
  on conflict (install_id, day, event) do update set n = c.n + excluded.n;
  return true;
end $$;

revoke execute on function public.add_count(uuid, date, text, integer) from public, anon, authenticated;
grant  execute on function public.add_count(uuid, date, text, integer) to service_role;
