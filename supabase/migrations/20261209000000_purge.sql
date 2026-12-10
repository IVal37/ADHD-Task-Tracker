-- Deletes are soft. Once a week, tasks deleted more than 30 days ago are removed for good.
-- A phone that has not pulled for 30 days replaces its copy instead, so none of them come back.
create function public.purge_deleted_tasks() returns void
language sql security definer set search_path = '' as $$
  delete from public.tasks where deleted_at < now() - interval '30 days';
$$;

revoke execute on function public.purge_deleted_tasks() from public, anon, authenticated;
grant  execute on function public.purge_deleted_tasks() to service_role;

-- pg_cron is part of Supabase. The test database has no such extension, so it is skipped there.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('purge-deleted-tasks', '17 3 * * 0', 'select public.purge_deleted_tasks()');
  end if;
end $$;
