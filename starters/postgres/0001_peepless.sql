-- peepless's counter table for any Postgres (Neon, RDS, your own), for postgresStore.
-- Migration 0001. Safe to re-run. Supabase users run starters/supabase/schema.sql instead:
-- it makes the same table, so postgresStore works there too over a direct connection.
--
-- One row per UTC day, project and counter, holding a number and nothing else.

create schema if not exists peepless;

create table if not exists peepless.counts (
  day date not null,
  project text not null check (project ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  counter text not null check (counter ~ '^[A-Za-z0-9_:/*.\[\]-]{1,120}$'),
  count bigint not null default 0 check (count >= 0),
  primary key (day, project, counter)
);

-- The last 30 days at a glance:
--   select counter, sum(count) from peepless.counts
--   where day > current_date - 30 group by counter order by 2 desc;
