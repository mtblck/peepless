-- peepless's counter table for Supabase. Run once in the SQL editor (safe to re-run).
--
-- One row per UTC day, project and counter, holding a number and nothing else.
-- The table lives in its own schema that the public API can't reach; your
-- server writes through peepless_add with the service-role (or a secret) key,
-- and you read it with peepless_counts or in the Table Editor.

create schema if not exists peepless;
revoke all on schema peepless from public, anon, authenticated;

create table if not exists peepless.counts (
  day date not null,
  project text not null check (project ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  counter text not null check (counter ~ '^[A-Za-z0-9_:/*.\[\]-]{1,120}$'),
  count bigint not null default 0 check (count >= 0),
  primary key (day, project, counter)
);
alter table peepless.counts enable row level security;
revoke all on peepless.counts from public, anon, authenticated;

-- Adds one to each counter for the day. At most 8 counters per call (a beacon makes 1 to 5).
create or replace function public.peepless_add(p_project text, p_counters text[], p_day date default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into peepless.counts (day, project, counter, count)
  select coalesce(p_day, (now() at time zone 'utc')::date), p_project, c, 1
  from (select distinct unnest(p_counters[1:8]) as c) as counters
  on conflict (day, project, counter) do update set count = peepless.counts.count + 1;
$$;

-- Every count between two days, for a report or your own dashboard.
create or replace function public.peepless_counts(p_since date, p_until date)
returns table (day date, project text, counter text, count bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select c.day, c.project, c.counter, c.count
  from peepless.counts c
  where c.day between p_since and p_until
  order by c.day, c.project, c.counter;
$$;

-- Supabase lets anon and signed-in users call new public functions; these are server-only.
revoke execute on function public.peepless_add(text, text[], date) from public, anon, authenticated;
revoke execute on function public.peepless_counts(date, date) from public, anon, authenticated;
grant execute on function public.peepless_add(text, text[], date) to service_role;
grant execute on function public.peepless_counts(date, date) to service_role;

-- The last 30 days at a glance (run in the SQL editor):
--   select counter, sum(count) from peepless.counts
--   where day > current_date - 30 group by counter order by 2 desc;
