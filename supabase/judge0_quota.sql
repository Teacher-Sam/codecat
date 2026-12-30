-- Shared across all Edge Function instances. Expired leases recover from crashes.
create table if not exists public.compiler_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null,
  finished_at timestamptz
);
create index if not exists compiler_runs_started on public.compiler_runs (started_at);
alter table public.compiler_runs enable row level security;
revoke all on public.compiler_runs from public, anon, authenticated;

create or replace function public.compiler_slot(release_id uuid default null)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  current_time_utc timestamptz;
  slot_id uuid;
begin
  if release_id is not null then
    update public.compiler_runs set finished_at = clock_timestamp() where id = release_id;
    return 'released';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(81263543);
  current_time_utc := clock_timestamp();
  if (select count(*) from public.compiler_runs
      where started_at > current_time_utc - interval '60 seconds') >= 60
     or (select count(*) from public.compiler_runs
      where started_at > current_time_utc - interval '35 seconds' and finished_at is null) >= 4 then
    return 'busy';
  end if;
  delete from public.compiler_runs where started_at < current_time_utc - interval '2 minutes';
  insert into public.compiler_runs (started_at) values (current_time_utc) returning id into slot_id;
  return slot_id::text;
end;
$$;
revoke all on function public.compiler_slot(uuid) from public, anon, authenticated;
grant execute on function public.compiler_slot(uuid) to service_role;
