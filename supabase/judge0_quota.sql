-- Reserve a slot before contacting RapidAPI, including for concurrent requests.
create table if not exists public.judge0_usage (
  usage_day date not null,
  student_id uuid not null,
  runs integer not null,
  primary key (usage_day, student_id)
);
alter table public.judge0_usage enable row level security;
revoke all on public.judge0_usage from public, anon, authenticated;

create or replace function public.reserve_judge0_run(student uuid, daily_limit integer)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Taipei')::date;
begin
  perform pg_catalog.pg_advisory_xact_lock(81263543);
  if (select coalesce(sum(runs), 0) from public.judge0_usage where usage_day = today) >= daily_limit then
    return false;
  end if;
  insert into public.judge0_usage (usage_day, student_id, runs)
  values (today, student, 1)
  on conflict (usage_day, student_id) do update set runs = public.judge0_usage.runs + 1;
  return true;
end;
$$;
revoke all on function public.reserve_judge0_run(uuid, integer) from public, anon, authenticated;
grant execute on function public.reserve_judge0_run(uuid, integer) to service_role;
